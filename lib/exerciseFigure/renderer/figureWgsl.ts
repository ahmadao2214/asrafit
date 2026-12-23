/**
 * The earlier exercise figure, as WGSL: Chalk-Rub Pastel · The Wedge. The app draws the one in
 * `chalk/`; this stays for reference tests and tooling (docs/exercise-figure/README.md).
 *
 * The character is the signed-distance figure (round cones and ellipsoids on the recorded
 * joints, smooth unions per body part, limb blends near each attachment, garments a few
 * millimetres proud of the skin, everything clipped at the floor), in the Wedge silhouette
 * the rig packs. The packed block (rig) carries every per-frame value; the colours arrive in a
 * uniform (Palette), so a sport, scheme or kit change never recompiles a shader.
 *
 * Passes:
 *   1  march    sphere-trace each object per pixel -> object id, material id, depth, light
 *   2  marks    contour (object, depth and material changes) as one-pixel marks
 *   3  cover    anti-aliased stroke coverage from the distance to the nearest mark
 *   3b dist_h   horizontal distance to the silhouette (bounded 1D scan)
 *   3c dist_v   Euclidean distance to the silhouette (bounded 1D scan over 3b)
 *   4  compose  chalk / dry-erase fills, peel shadow, powdery rim, wobbling inner line, ground
 */

import {
  BARBELL_AXIS,
  BARBELL_CENTRE,
  BARBELL_PARTS,
  BARBELL_PLATE_FROM,
  CHAIN_REACH,
  DOWEL_HALF_LEN,
  DOWEL_RADIUS,
  DUMBBELL_CENTRE,
  DUMBBELL_PARTS,
  KETTLEBELL_BELL_Z,
  KETTLEBELL_HANDLE_FROM,
  MEDBALL_CENTRE,
  MEDBALL_RADIUS,
  N_CHAIN,
  N_FCONE,
  N_PRIM,
  TRAPBAR_HALF_GRIP_X,
  TRAPBAR_HALF_LEN_Y,
  TRAPBAR_PLATE_FROM,
  TRAPBAR_PLATE_R,
  TRAPBAR_PLATE_TO,
  TRAPBAR_SLEEVE_TO,
  WEDGE_RIG,
} from '../rig/constants'

/** A WGSL float literal (always with a decimal point). */
const fl = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`)
const vec3 = (v: readonly number[]) => `vec3f(${v.map(fl).join(', ')})`
const cyl = (p: { r: number; from: number; to: number; bevel: number }) =>
  `sd_cyl(rt.x, rt.y, ${fl(p.r)}, ${fl(p.from)}, ${fl(p.to)}, ${fl(p.bevel)})`
/** One barbell part as (radius, from, to, bevel). */
const part4 = (p: { r: number; from: number; to: number; bevel: number }) =>
  `vec4f(${fl(p.r)}, ${fl(p.from)}, ${fl(p.to)}, ${fl(p.bevel)})`

const COMMON = /* wgsl */ `
// Array sizes come from the rig's block layout (rig/constants.ts).
struct Prim { p0: vec4f, p1: vec4f, m0: vec4f, m1: vec4f, m2: vec4f, info: vec4f, lo: vec4f, hi: vec4f }
struct Ell { c: vec4f, r: vec4f, m0: vec4f, m1: vec4f, m2: vec4f }
struct FCone { a: vec4f, b: vec4f, info: vec4f }
struct Frame {
  cam_right: vec4f, cam_dir: vec4f, cam_up: vec4f, counts: vec4f,
  attach: array<vec4f, 4>,
  hand: array<vec4f, 2>,
  waist_p: vec4f, waist_n: vec4f,
  neck: vec4f, rc0: vec4f, rc1: vec4f, rc2: vec4f,
  armhole: array<vec4f, 2>,
  hem: array<vec4f, 4>,
  sole: array<vec4f, 4>,
  collar: array<vec4f, 4>,
  head_c: vec4f, head0: vec4f, head1: vec4f, head2: vec4f,
  prop: array<vec4f, 4>,
  reserved: array<vec4f, 2>,
  prims: array<Prim, ${N_PRIM}>,
  chain: array<Ell, ${N_CHAIN}>,
  fcones: array<FCone, ${N_FCONE}>,
  prop2: array<vec4f, 4>,
  env: array<vec4f, 4>,
  env_dims: vec4f,
  prop_meta: vec4f,
}
struct Params {
  grid: vec4f,     // grid width, grid height, supersample, scale (output width / 720)
  prop_n: vec4f,   // prop grid nx, ny, nz, voxel (m)
  prop_o: vec4f,   // prop grid ijk0, 1 when a prop grid is bound
  stroke: vec4f,   // inner stroke px (grid), outer contour px (grid), depth jump (m), max step (m)
  tune: vec4f,     // min step (m), max iterations, 0, 0
}

@vertex
fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(p[i], 0.0, 1.0);
}
`

export const MARCH_WGSL = /* wgsl */ `${COMMON}
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<uniform> U: Params;
@group(0) @binding(2) var prop_tex: texture_3d<f32>;
@group(0) @binding(3) var prop_smp: sampler;

const EPS = 0.0004;
const CAM_BACK = 4.0;
const CHAIN_NEAR = 0.06;
const CHAIN_REACH = ${fl(CHAIN_REACH)};                        // rig/constants.ts
const CHAIN_CLEAR = 0.07;                         // reach 0.30 less the widest Wedge trunk radius (0.2244), rounded down
const REG_SKIN = 0; const REG_TOP = 1; const REG_SHORTS = 2; const REG_SHOE = 3; const REG_SOLE = 4;
const REG_SOCK = 5;
const HS = ${fl(WEDGE_RIG.head)};                                // Wedge head size against the r5 head
const SLEEVE_R = 0.095;                           // a short sleeve reaches this far from the armhole centre
const SOCK = 0.22;                                // the share of the lower calf a low sock covers
const GN = 0.0015;                                // tetrahedron step for the surface normal (m)

/// The light, from the upper left and in front, in world space (camera basis).
fn light_w() -> vec3f {
  return normalize(-0.4575 * F.cam_right.xyz + 0.5592 * F.cam_up.xyz + 0.6913 * F.cam_dir.xyz);
}

/// dot(normal, light) from a 4-tap tetrahedron gradient (k * field(p + k * h) summed). A
/// vanishing gradient faces the camera instead of dividing by zero.
fn lit_from(grad: vec3f) -> f32 {
  let gl = length(grad);
  let n = select(F.cam_dir.xyz, grad / gl, gl > 1e-6);
  return dot(n, light_w());
}
const TET0 = vec3f(1.0, -1.0, -1.0); const TET1 = vec3f(-1.0, -1.0, 1.0);
const TET2 = vec3f(-1.0, 1.0, -1.0); const TET3 = vec3f(1.0, 1.0, 1.0);

fn smin(a: f32, b: f32, k: f32) -> f32 {
  let kk = max(k, 1e-6);
  let h = max(kk - abs(a - b), 0.0) / kk;
  return min(a, b) - h * h * kk * 0.25;
}

fn sd_roundcone(p: vec3f, a: vec3f, b: vec3f, r1: f32, r2: f32) -> f32 {
  let ba = b - a;
  let l2 = dot(ba, ba);
  let rr = r1 - r2;
  let a2 = l2 - rr * rr;
  let il2 = 1.0 / l2;
  let pa = p - a;
  let y = dot(pa, ba);
  let z = y - l2;
  let xv = pa * l2 - ba * y;
  let x2 = dot(xv, xv);
  let y2 = y * y * l2;
  let z2 = z * z * l2;
  var sg = 1.0;
  if (rr < 0.0) { sg = -1.0; }
  let k = sg * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) { return sqrt(x2 + z2) * il2 - r2; }
  if (sign(y) * a2 * y2 < k) { return sqrt(x2 + y2) * il2 - r1; }
  return (sqrt(max(x2 * a2 * il2, 0.0)) + y * rr) * il2 - r1;
}

fn sd_ell(p: vec3f, c: vec3f, r: vec3f, m0: vec3f, m1: vec3f, m2: vec3f) -> f32 {
  let v = p - c;
  let q = vec3f(dot(v, m0), dot(v, m1), dot(v, m2));
  let k0 = length(q / r);
  let k1 = length(q / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-9);
}

const PROP_KETTLEBELL = 1; const PROP_BARBELL = 2;
const PROP_DUMBBELL = 3; const PROP_MEDBALL = 4; const PROP_TRAPBAR = 5; const PROP_DOWEL = 6;
const ENV_BENCH = 1; const ENV_BOX = 2; const ENV_HIGHBAR = 3; const ENV_LOWBAR = 4; const ENV_DIPBARS = 5;
const ENV_INCLINE_BENCH = 6; const ENV_FOAM_ROLLER = 7; const ENV_STABILITY_BALL = 8; const ENV_WALL = 9;
const BAR_C = ${vec3(BARBELL_CENTRE)};
const BAR_AX = ${vec3(BARBELL_AXIS)};
const DB_C = ${vec3(DUMBBELL_CENTRE)};
const MB_C = ${vec3(MEDBALL_CENTRE)};

/// Primary prop kind: 0 none. Kettlebell needs a bound 3D distance grid; all others are analytic.
fn prop_kind() -> i32 {
  let k = i32(F.counts.w + 0.5);
  if (k == PROP_KETTLEBELL && U.prop_o.w > 0.5) { return k; }
  if (k >= PROP_BARBELL && k <= PROP_DOWEL) { return k; }
  return 0;
}

fn prop2_kind() -> i32 {
  let k = i32(F.prop_meta.x + 0.5);
  if (k == PROP_KETTLEBELL && U.prop_o.w > 0.5) { return k; }
  if (k >= PROP_BARBELL && k <= PROP_DOWEL) { return k; }
  return 0;
}

fn env_kind() -> i32 {
  let k = i32(F.prop_meta.y + 0.5);
  if (k >= ENV_BENCH && k <= ENV_WALL) { return k; }
  return 0;
}

/// A cylinder of radius R from t0 to t1 along its axis, edges rounded by bev (build script).
fn sd_cyl(r: f32, t: f32, R: f32, t0: f32, t1: f32, bev: f32) -> f32 {
  let dr = r - (R - bev);
  let dt = abs(t - (t0 + t1) * 0.5) - ((t1 - t0) * 0.5 - bev);
  return length(max(vec2f(dr, dt), vec2f(0.0))) + min(max(dr, dt), 0.0) - bev;
}

fn sd_box(p: vec3f, b: vec3f, r: f32) -> f32 {
  let q = abs(p) - (b - vec3f(r));
  return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

fn sd_cap_x(p: vec3f, a: f32, b: f32, r: f32) -> f32 {
  return length(vec3f(p.x - clamp(p.x, a, b), p.y, p.z)) - r;
}
fn sd_cap_y(p: vec3f, a: f32, b: f32, r: f32) -> f32 {
  return length(vec3f(p.x, p.y - clamp(p.y, a, b), p.z)) - r;
}
fn sd_cap_z(p: vec3f, a: f32, b: f32, r: f32) -> f32 {
  return length(vec3f(p.x, p.y, p.z - clamp(p.z, a, b))) - r;
}

/// (distance from the bar's line, distance along it from the middle), prop coordinates.
fn bar_rt(q: vec3f) -> vec2f {
  let v = q - BAR_C;
  let t = dot(v, BAR_AX);
  return vec2f(length(v - t * BAR_AX), abs(t));
}

fn barbell_sdf(q: vec3f) -> f32 {
  let rt = bar_rt(q);
  return min(min(${cyl(BARBELL_PARTS.shaft)}, ${cyl(BARBELL_PARTS.sleeve)}), ${cyl(BARBELL_PARTS.plate)});
}

fn dumbbell_sdf(q: vec3f) -> f32 {
  let v = q - DB_C;
  let r = length(v.yz);
  let t = abs(v.x);
  return min(
    sd_cyl(r, t, ${fl(DUMBBELL_PARTS.handle.r)}, ${fl(DUMBBELL_PARTS.handle.from)}, ${fl(DUMBBELL_PARTS.handle.to)}, ${fl(DUMBBELL_PARTS.handle.bevel)}),
    sd_cyl(r, t, ${fl(DUMBBELL_PARTS.head.r)}, ${fl(DUMBBELL_PARTS.head.from)}, ${fl(DUMBBELL_PARTS.head.to)}, ${fl(DUMBBELL_PARTS.head.bevel)})
  );
}

fn medball_sdf(q: vec3f) -> f32 {
  return length(q - MB_C) - ${fl(MEDBALL_RADIUS)};
}

fn trapbar_sdf(q: vec3f) -> f32 {
  let d_hand = sd_cap_y(vec3f(abs(q.x) - ${fl(TRAPBAR_HALF_GRIP_X)}, q.y, q.z), ${fl(-TRAPBAR_HALF_LEN_Y)}, ${fl(TRAPBAR_HALF_LEN_Y)}, 0.016);
  let d_rail = sd_cap_x(vec3f(q.x, abs(q.y) - ${fl(TRAPBAR_HALF_LEN_Y)}, q.z), ${fl(-TRAPBAR_HALF_GRIP_X)}, ${fl(TRAPBAR_HALF_GRIP_X)}, 0.016);
  let r = length(q.yz);
  let t = abs(q.x);
  let d_slv = sd_cyl(r, t, 0.024, ${fl(TRAPBAR_HALF_GRIP_X)}, ${fl(TRAPBAR_SLEEVE_TO)}, 0.004);
  let d_plt = sd_cyl(r, t, ${fl(TRAPBAR_PLATE_R)}, ${fl(TRAPBAR_PLATE_FROM)}, ${fl(TRAPBAR_PLATE_TO)}, 0.008);
  return min(min(d_hand, d_rail), min(d_slv, d_plt));
}

fn dowel_sdf(q: vec3f) -> f32 {
  return sd_cyl(length(q.yz), q.x, ${fl(DOWEL_RADIUS)}, ${fl(-DOWEL_HALF_LEN)}, ${fl(DOWEL_HALF_LEN)}, 0.003);
}

fn prop_sdf_local(k: i32, q: vec3f) -> f32 {
  if (k == PROP_BARBELL) { return barbell_sdf(q); }
  if (k == PROP_DUMBBELL) { return dumbbell_sdf(q); }
  if (k == PROP_MEDBALL) { return medball_sdf(q); }
  if (k == PROP_TRAPBAR) { return trapbar_sdf(q); }
  if (k == PROP_DOWEL) { return dowel_sdf(q); }
  let g = q / U.prop_n.w - U.prop_o.xyz;
  if (any(g < vec3f(0.0)) || any(g >= U.prop_n.xyz - vec3f(1.0))) { return 0.014; }
  let v = textureSampleLevel(prop_tex, prop_smp, (g + vec3f(0.5)) / U.prop_n.xyz, 0.0).r;
  return (v * 255.0 - 128.0) / 127.0 * 0.014;
}

fn prop_sdf(p: vec3f) -> f32 {
  let k = prop_kind();
  let q = vec3f(dot(F.prop[0].xyz, p) + F.prop[0].w, dot(F.prop[1].xyz, p) + F.prop[1].w, dot(F.prop[2].xyz, p) + F.prop[2].w);
  if (k == PROP_BARBELL) { return barbell_sdf(q); }
  if (k == PROP_KETTLEBELL) {
    let g = q / U.prop_n.w - U.prop_o.xyz;
    if (any(g < vec3f(0.0)) || any(g >= U.prop_n.xyz - vec3f(1.0))) { return 0.014; }
    let v = textureSampleLevel(prop_tex, prop_smp, (g + vec3f(0.5)) / U.prop_n.xyz, 0.0).r;
    return (v * 255.0 - 128.0) / 127.0 * 0.014;
  }
  return 1.0;
}

fn has_grip_cut() -> bool {
  let k = prop_kind();
  return k == PROP_KETTLEBELL || k == PROP_BARBELL;
}

fn grip_cut_sdf(p: vec3f) -> f32 {
  return prop_sdf(p);
}

fn ring_bow(x: vec3f, p: vec3f, n: vec3f, amount: f32) -> f32 {
  let v = x - p;
  var rad = v - dot(v, n) * n;
  rad = rad / (length(rad) + 1e-9);
  let cam = F.cam_right.xyz;
  var cr = cam - dot(cam, n) * n;
  if (length(cr) < 0.2) { cr = cross(n, cam); }
  cr = cr / (length(cr) + 1e-12);
  let d = dot(rad, cr);
  return amount * (1.0 - d * d);
}

fn f_waist(x: vec3f) -> f32 { return dot(x - F.waist_p.xyz, F.waist_n.xyz) + ring_bow(x, F.waist_p.xyz, F.waist_n.xyz, 0.012); }

fn f_neck(x: vec3f) -> f32 {
  let v = x - F.neck.xyz;
  let q = vec3f(dot(v, F.rc0.xyz), dot(v, F.rc1.xyz), dot(v, F.rc2.xyz));
  var t = clamp((q.y + 0.04) / 0.08, 0.0, 1.0);
  t = t * t * (3.0 - 2.0 * t);
  let a = (1.0 - t) * 0.068 + t * 0.088;
  let u = (q.x / a) * (q.x / a);
  let h = (1.0 - t) * (-0.005 + 0.020 * u) + t * (-0.074 + 0.080 * u);
  return max(h - q.z, abs(q.x) - a);
}

/// Height of x above side s's sole, bent at the toe crease: the sole plane (point, up) behind it,
/// and that plane turned back by the toe bend (the up row's w) about the crease line through the
/// point ahead of it. The foot's forward axis is the collar normal (up + 0.18 forward) less its
/// up part. A shoe point must be above both planes, so the height is the lower of the two.
fn sole_h(x: vec3f, s: i32) -> f32 {
  let p = F.sole[s * 2].xyz;
  let n = F.sole[s * 2 + 1].xyz;
  let h = dot(x - p, n);
  let th = F.sole[s * 2 + 1].w;
  if (th <= 0.0) { return h; }
  let c = F.collar[s * 2 + 1].xyz;
  let f = normalize(c - n * dot(c, n));
  return min(h, dot(x - p, n * cos(th) - f * sin(th)));
}

fn f_hem(x: vec3f, s: i32) -> f32 {
  let p = F.hem[s * 2].xyz;
  let n = F.hem[s * 2 + 1].xyz;
  return dot(x - p, n) - ring_bow(x, p, n, 0.016);
}

/// Material of a surface point, from the nearest primitive (its tag, and for a calf the cone
/// itself, \`owner\`) and the clothing fields: short sleeves on the upper arms, low socks.
fn classify(x: vec3f, tag: i32, owner: i32) -> i32 {
  if (tag >= 15) {                                  // upper arm: sleeve near the armhole, else skin
    if (length(x - F.armhole[tag - 15].xyz) < SLEEVE_R) { return REG_TOP; }
    return REG_SKIN;
  }
  if (tag >= 7) {                                   // calf, shoe, sole, tongue (left is odd)
    let s = (tag + 1) % 2;
    var r = REG_SKIN;
    if (tag >= 9 || dot(x - F.collar[s * 2].xyz, F.collar[s * 2 + 1].xyz) < 0.0) { r = REG_SHOE; }
    if (sole_h(x, s) - 0.024 < 0.0) { r = REG_SOLE; }
    if (r == REG_SKIN && owner >= 0) {              // the lower calf cone (narrowing to the ankle): sock
      let a = F.prims[owner].p0;
      let b = F.prims[owner].p1;
      if (b.w < a.w) {
        let ab = b.xyz - a.xyz;
        if (dot(x - a.xyz, ab) / dot(ab, ab) > 1.0 - SOCK) { r = REG_SOCK; }
      }
    }
    return r;
  }
  if (tag >= 5) {                                   // thigh
    if (f_hem(x, tag - 5) > 0.0) { return REG_SKIN; }
    return REG_SHORTS;
  }
  if (tag == 1) {                                   // pelvis
    if (f_waist(x) < 0.0) { return REG_SHORTS; }
    return REG_TOP;
  }
  if (tag >= 2) {                                   // chest, neck, shoulder (the sleeve covers the armholes)
    if (f_waist(x) < 0.0) { return REG_SHORTS; }
    if (f_neck(x) < 0.0) { return REG_SKIN; }
    return REG_TOP;
  }
  return REG_SKIN;
}

/// The trunk: a hard union of the ellipsoids along the spine. \`cmask\` marks the ones this
/// ray can come near (see trace_body), keeping per-pixel state in a single u32 register.
fn chain_dist(p: vec3f, cmask: u32) -> f32 {
  var d = 1.0;
  var cm = cmask;
  while (cm != 0u) {
    let e = i32(countTrailingZeros(cm));
    cm &= cm - 1u;
    if (all(abs(p - F.chain[e].c.xyz) < vec3f(CHAIN_REACH))) {
      d = min(d, sd_ell(p, F.chain[e].c.xyz, F.chain[e].r.xyz, F.chain[e].m0.xyz, F.chain[e].m1.xyz, F.chain[e].m2.xyz));
    }
  }
  return d;
}

/// The cross-trainer (part kind 3): a side profile extruded across the foot, as a rounded box
/// whose top, bottom and width follow the shoe from toe (fraction 0) to heel (1). Toe spring,
/// instep, collar scoop, heel counter and a waisted midfoot. The toes bend back about the
/// crease line through the ball (p0) by the TOE_FLEX angle (cos, sin in m2.xy), blended over a
/// short span so the upper creases instead of kinking. Slots: p0 ball sole point, rear; p1
/// forward, front; m0 up, height; m1 across, half width.
fn trainer_dist(i: i32, p: vec3f) -> f32 {
  let shoe = F.prims[i];
  let v = p - shoe.p0.xyz;
  let straight = vec2f(dot(v, shoe.p1.xyz), dot(v, shoe.m0.xyz));
  let bent = vec2f(dot(straight, shoe.m2.xy), dot(straight, vec2f(-shoe.m2.y, shoe.m2.x)));
  let bend_axis = (straight.x + bent.x) * 0.5;
  let flex_span = 0.018 + 0.065 * smoothstep(0.002, 0.078, min(straight.y, bent.y));
  let local = mix(straight, bent, smoothstep(-flex_span, flex_span, bend_axis));
  let shoe_length = shoe.p0.w + shoe.p1.w;
  let from_toe = shoe.p1.w - local.x;
  let fraction = clamp(from_toe / shoe_length, 0.0, 1.0);
  let instep = 0.56 + 0.45 * smoothstep(0.12, 0.65, fraction);
  let scoop = 0.26 * smoothstep(0.61, 0.72, fraction);
  let heel = 0.18 * smoothstep(0.78, 0.88, fraction);
  let tip = 0.14 * (1.0 - smoothstep(0.0, 0.11, fraction));
  let top = shoe.m0.w * (instep - scoop + heel - tip);
  let bottom = 0.019 * (1.0 - smoothstep(0.0, 0.13, fraction));
  let width = shoe.m1.w * (0.75 + 0.25 * smoothstep(0.0, 0.19, fraction)
    - 0.23 * smoothstep(0.32, 0.64, fraction) + 0.10 * smoothstep(0.66, 0.86, fraction));
  let radius = min(0.021, 0.46 * (top - bottom));
  let heel_inset = 0.008 + 0.026 * smoothstep(0.018, 0.12, local.y);
  let sides = vec3f(max(-from_toe, from_toe - shoe_length + heel_inset),
    abs(dot(v, shoe.m1.xyz)) - width, max(bottom - local.y, local.y - top)) + vec3f(radius);
  return length(sides - min(sides, vec3f(0.0))) + min(max(sides.x, max(sides.y, sides.z)), 0.0) - radius;
}

fn prim_dist(i: i32, p: vec3f, cmask: u32) -> f32 {
  let kind = i32(F.prims[i].info.x);
  var d = 1.0;
  if (kind == 0) {
    d = sd_roundcone(p, F.prims[i].p0.xyz, F.prims[i].p1.xyz, F.prims[i].p0.w, F.prims[i].p1.w);
  } else if (kind == 1) {
    d = sd_ell(p, F.prims[i].p0.xyz, F.prims[i].p1.xyz, F.prims[i].m0.xyz, F.prims[i].m1.xyz, F.prims[i].m2.xyz);
  } else if (kind == 3) {
    d = trainer_dist(i, p);
  } else {
    d = chain_dist(p, cmask);
  }
  let clip = i32(F.prims[i].lo.w);
  if (clip > 0) {
    let h = -sole_h(p, clip - 1);
    d = -smin(-d, -h, 0.002);
  }
  return d;
}

fn slab(o: vec3f, inv: vec3f, lo: vec3f, hi: vec3f) -> vec2f {
  let t1 = (lo - o) * inv;
  let t2 = (hi - o) * inv;
  let a = min(t1, t2);
  let b = max(t1, t2);
  return vec2f(max(max(a.x, a.y), a.z), min(min(b.x, b.y), b.z));
}

fn blend_groups(p: vec3f, g0: f32, g1: f32, g2: f32, g3: f32, g4: f32) -> f32 {
  var D = g0;
  let a0 = F.attach[0];
  D = smin(D, g1, 0.010 * clamp(1.0 - length(p - a0.xyz) / a0.w, 0.0, 1.0));
  let a1 = F.attach[1];
  D = smin(D, g2, 0.010 * clamp(1.0 - length(p - a1.xyz) / a1.w, 0.0, 1.0));
  let a2 = F.attach[2];
  D = smin(D, g3, 0.010 * clamp(1.0 - length(p - a2.xyz) / a2.w, 0.0, 1.0));
  let a3 = F.attach[3];
  D = smin(D, g4, 0.010 * clamp(1.0 - length(p - a3.xyz) / a3.w, 0.0, 1.0));
  return D;
}

/// The body's smooth field at p, for the surface normal only: the parts whose box this ray
/// crosses (not gated by where along the ray p is), the limb blends, the prop carve and the
/// floor clip, but no garment step, so the light stays smooth across hems and collars.
fn body_field(p: vec3f, pm_lo: u32, pm_hi: u32, cmask: u32, has_prop: bool) -> f32 {
  var g0 = 1.0; var g1 = 1.0; var g2 = 1.0; var g3 = 1.0; var g4 = 1.0;
  for (var word = 0; word < 2; word++) {
    var pm = select(pm_hi, pm_lo, word == 0);
    let base = word * 32;
    while (pm != 0u) {
      let i = base + i32(countTrailingZeros(pm));
      pm &= pm - 1u;
      let dist = prim_dist(i, p, cmask);
      let k = F.prims[i].info.w;
      let g = i32(F.prims[i].info.y);
      if (g == 0) { g0 = smin(g0, dist, k); }
      else if (g == 1) { g1 = smin(g1, dist, k); }
      else if (g == 2) { g2 = smin(g2, dist, k); }
      else if (g == 3) { g3 = smin(g3, dist, k); }
      else { g4 = smin(g4, dist, k); }
    }
  }
  var D = blend_groups(p, g0, g1, g2, g3, g4);
  if (has_prop) {
    for (var h = 0; h < 2; h++) {
      if (all(abs(p - F.hand[h].xyz) < vec3f(0.14))) { D = max(D, -(grip_cut_sdf(p) - 0.0012)); }
    }
  }
  return -smin(-D, p.z, 0.003);
}

/// Sphere-traces the body. Returns (depth toward the camera, material id, light); depth is
/// -1e9 where the ray misses.
///
/// The body's field at a point is: per-part smooth union of the parts whose box holds the
/// point, limb blends near each attachment, garment thickness, the prop carved out at the
/// hands, and the floor clip. Active primitives and trunk ellipsoids live in three u32
/// bitmasks (no dynamically-indexed local arrays, avoiding register spills on mobile GPUs).
fn trace_body(o: vec3f, d: vec3f, inv: vec3f, max_t: f32) -> vec3f {
  let n = i32(F.counts.x);
  var pm_lo_all = 0u;
  var pm_hi_all = 0u;
  var t = 1e9;
  var tend = -1e9;
  var on_chain = false;
  for (var i = 0; i < n; i++) {
    let s = slab(o, inv, F.prims[i].lo.xyz, F.prims[i].hi.xyz);
    if (s.y > max(s.x, 0.0)) {
      if (i < 32) { pm_lo_all |= (1u << u32(i)); } else { pm_hi_all |= (1u << u32(i - 32)); }
      t = min(t, s.x); tend = max(tend, s.y);
      if (F.prims[i].info.x == 2.0) { on_chain = true; }
    }
  }
  if ((pm_lo_all | pm_hi_all) == 0u || t > max_t + EPS) { return vec3f(-1e9, -1.0, 1.0); }
  tend = min(tend, max_t + EPS);
  // Trunk ellipsoids this ray comes within CHAIN_NEAR of. One further away cannot touch the
  // surface along this ray, nor any blend with it (the widest blend is 0.05 m).
  var cmask = 0u;
  if (on_chain) {
    for (var e = 0; e < ${N_CHAIN}; e++) {
      let r = F.chain[e].r.xyz + vec3f(CHAIN_NEAR);
      let v = o - F.chain[e].c.xyz;
      let oq = vec3f(dot(v, F.chain[e].m0.xyz), dot(v, F.chain[e].m1.xyz), dot(v, F.chain[e].m2.xyz)) / r;
      let dq = vec3f(dot(d, F.chain[e].m0.xyz), dot(d, F.chain[e].m1.xyz), dot(d, F.chain[e].m2.xyz)) / r;
      let b = dot(oq, dq);
      if (dot(oq, oq) - b * b / dot(dq, dq) <= 1.0) { cmask |= (1u << u32(e)); }
    }
  }
  t = max(t, 0.0);
  var pm_lo = pm_lo_all;
  var pm_hi = pm_hi_all;
  let has_prop = has_grip_cut();
  let max_it = i32(U.tune.y);
  for (var it = 0; it < max_it; it++) {
    if (t > tend) { break; }
    let p = o + d * t;
    var g0 = 1.0; var g1 = 1.0; var g2 = 1.0; var g3 = 1.0; var g4 = 1.0;
    var best = 1e9;
    var owner = -1;
    var inside = false;
    var nxt = 1e9;
    var bound = 1e9;
    for (var word = 0; word < 2; word++) {
      var pm = select(pm_hi, pm_lo, word == 0);
      let base = word * 32;
      while (pm != 0u) {
        let bit = countTrailingZeros(pm);
        let i = base + i32(bit);
        pm &= pm - 1u;
        let s = slab(o, inv, F.prims[i].lo.xyz, F.prims[i].hi.xyz);
        if (s.x > t) { nxt = min(nxt, s.x); continue; }
        if (s.y < t) {
          if (word == 0) { pm_lo &= ~(1u << bit); } else { pm_hi &= ~(1u << bit); }
          continue;
        }
        inside = true;
        let dist = prim_dist(i, p, cmask);
        // The trunk reads 1.0 (a flag, not a distance) where no ellipsoid is within its reach
        // box. The nearest one is then at least CHAIN_CLEAR away, which bounds the step.
        if (dist >= 1.0 && cmask != 0u && F.prims[i].info.x == 2.0) { bound = CHAIN_CLEAR; }
        let k = F.prims[i].info.w;
        let g = i32(F.prims[i].info.y);
        if (g == 0) { g0 = smin(g0, dist, k); }
        else if (g == 1) { g1 = smin(g1, dist, k); }
        else if (g == 2) { g2 = smin(g2, dist, k); }
        else if (g == 3) { g3 = smin(g3, dist, k); }
        else { g4 = smin(g4, dist, k); }
        if (dist < best) { best = dist; owner = i; }
      }
    }
    if (!inside) {                                 // empty space: jump to the next part's box
      if (nxt > 1e8) { break; }
      t = nxt + 1e-5;
      continue;
    }
    var D = blend_groups(p, g0, g1, g2, g3, g4);
    var tag = 0;
    if (owner >= 0) { tag = i32(F.prims[owner].info.z); }
    var margin = 0.0075;                           // a garment can sit this far proud of the skin
    if (abs(D) < 0.02) {
      let reg = classify(p, tag, owner);
      if (reg == REG_TOP) { D -= 0.0035; } else if (reg == REG_SHORTS) { D -= 0.0075; }
      margin = 0.0;
    }
    if (has_prop) {
      for (var h = 0; h < 2; h++) {
        if (all(abs(p - F.hand[h].xyz) < vec3f(0.14))) { D = max(D, -(grip_cut_sdf(p) - 0.0012)); }
      }
    }
    D = -smin(-D, p.z, 0.003);
    if (D < EPS) {
      let th = t + D;
      if (th > max_t) { return vec3f(-1e9, -1.0, 1.0); }
      let x = o + d * th;
      let grad = TET0 * body_field(x + TET0 * GN, pm_lo_all, pm_hi_all, cmask, has_prop)
               + TET1 * body_field(x + TET1 * GN, pm_lo_all, pm_hi_all, cmask, has_prop)
               + TET2 * body_field(x + TET2 * GN, pm_lo_all, pm_hi_all, cmask, has_prop)
               + TET3 * body_field(x + TET3 * GN, pm_lo_all, pm_hi_all, cmask, has_prop);
      return vec3f(CAM_BACK - th, f32(classify(x, tag, owner)), lit_from(grad));
    }
    let st = clamp((min(D, bound) - margin) * 0.85, U.tune.x, U.stroke.w);
    t += min(st, max(nxt - t + 1e-5, U.tune.x));
  }
  return vec3f(-1e9, -1.0, 1.0);
}

fn finger_field(c0: i32, c1: i32, p: vec3f) -> f32 {
  var D = 1.0;
  for (var c = c0; c < c1; c++) {
    D = smin(D, sd_roundcone(p, F.fcones[c].a.xyz, F.fcones[c].b.xyz, F.fcones[c].a.w, F.fcones[c].b.w), F.fcones[c].info.x);
  }
  if (has_grip_cut()) { D = max(D, -(grip_cut_sdf(p) - 0.0012)); }
  return -smin(-D, p.z, 0.002);
}

/// (depth, light) of one hand's fingers; depth is -1e9 where the ray misses.
fn trace_finger(c0: i32, c1: i32, o: vec3f, d: vec3f, inv: vec3f, hand_idx: i32, max_t: f32) -> vec2f {
  // Broad-phase cull against the hand joint before looping over the finger cones.
  let hs = slab(o, inv, F.hand[hand_idx].xyz - vec3f(0.28), F.hand[hand_idx].xyz + vec3f(0.28));
  if (hs.y <= max(hs.x, 0.0) || hs.x > max_t + 0.0005) { return vec2f(-1e9, 1.0); }
  var lo = vec3f(1e9);
  var hi = vec3f(-1e9);
  for (var c = c0; c < c1; c++) {
    let r = max(F.fcones[c].a.w, F.fcones[c].b.w) + F.fcones[c].info.x + 0.01;
    lo = min(lo, min(F.fcones[c].a.xyz, F.fcones[c].b.xyz) - vec3f(r));
    hi = max(hi, max(F.fcones[c].a.xyz, F.fcones[c].b.xyz) + vec3f(r));
  }
  lo -= vec3f(0.01); hi += vec3f(0.01); lo.z = -0.01;
  let s = slab(o, inv, lo, hi);
  let smax = min(s.y, max_t + 0.0005);
  if (smax <= max(s.x, 0.0)) { return vec2f(-1e9, 1.0); }
  var t = max(s.x, 0.0);
  for (var it = 0; it < 96; it++) {
    let D = finger_field(c0, c1, o + d * t);
    if (D < 0.0002) {
      let x = o + d * (t + D);
      let grad = TET0 * finger_field(c0, c1, x + TET0 * GN) + TET1 * finger_field(c0, c1, x + TET1 * GN)
               + TET2 * finger_field(c0, c1, x + TET2 * GN) + TET3 * finger_field(c0, c1, x + TET3 * GN);
      return vec2f(CAM_BACK - (t + D), lit_from(grad));
    }
    let st = clamp(D * 0.85, 0.0001, U.stroke.w);
    if (t + st >= smax) { break; }
    t += st;
  }
  return vec2f(-1e9, 1.0);
}

/// The Wedge's shield head: a superellipsoid (power 3) that tapers toward the crown. No hair,
/// no face. The cube root is taken of a value kept above zero (some mobile compilers return
/// NaN for pow(0, 1/3)).
fn head_field(p: vec3f) -> f32 {
  let v = p - F.head_c.xyz;
  let q = vec3f(dot(v, F.head0.xyz), dot(v, F.head1.xyz), dot(v, F.head2.xyz)) / HS;
  let zt = q.z / 0.148;
  let s = 1.0 + 0.18 * zt;
  let u = abs(vec3f(q.x / (s * 0.106), q.y / (s * 0.114), zt));
  let sum = u.x * u.x * u.x + u.y * u.y * u.y + u.z * u.z * u.z;
  return (pow(max(sum, 1e-12), 1.0 / 3.0) - 1.0) * 0.095 * HS;
}

/// (depth, light) of the head; depth is -1e9 where the ray misses. The shield's field
/// overstates distance near its flat faces, so the steps are shorter (0.55) and more (120).
fn trace_head(o: vec3f, d: vec3f, inv: vec3f) -> vec2f {
  let s = slab(o, inv, F.head_c.xyz - vec3f(0.2), F.head_c.xyz + vec3f(0.2));
  if (s.y <= max(s.x, 0.0)) { return vec2f(-1e9, 1.0); }
  var t = max(s.x, 0.0);
  for (var it = 0; it < 120; it++) {
    let D = head_field(o + d * t);
    if (D < EPS) {
      let x = o + d * (t + D);
      let grad = TET0 * head_field(x + TET0 * GN) + TET1 * head_field(x + TET1 * GN)
               + TET2 * head_field(x + TET2 * GN) + TET3 * head_field(x + TET3 * GN);
      return vec2f(CAM_BACK - (t + D), lit_from(grad));
    }
    let st = clamp(D * 0.55, EPS * 0.5, U.stroke.w);
    if (t + st >= s.y) { break; }
    t += st;
  }
  return vec2f(-1e9, 1.0);
}

/// Where a ray (prop coordinates) is inside the plain cylinder of radius R about the bar's
/// line, between a and b along it (a < b). Returns (enter, leave): empty when enter >= leave.
///
/// The camera is metres away and the shaft is millimetres wide, so the usual quadratic from
/// the ray's origin cancels in f32 and drops rays that graze the shaft. This works from the
/// point of the ray nearest the bar's centre, and from the ray's closest approach to the line.
fn bar_span(oq: vec3f, dq: vec3f, R: f32, a: f32, b: f32) -> vec2f {
  let t0 = -dot(oq - BAR_C, dq);
  let v = oq + dq * t0 - BAR_C;
  let da = dot(dq, BAR_AX);
  let va = dot(v, BAR_AX);
  let dp = dq - da * BAR_AX;
  let vp = v - va * BAR_AX;
  let qa = dot(dp, dp);
  var lo = -1e9;
  var hi = 1e9;
  if (qa < 1e-12) {                                // along the bar: inside the radius or not
    if (dot(vp, vp) > R * R) { return vec2f(1.0, -1.0); }
  } else {
    let tc = -dot(vp, dp) / qa;
    let c = vp + dp * tc;                          // closest approach to the bar's line
    let h2 = (R * R - dot(c, c)) / qa;
    if (h2 <= 0.0) { return vec2f(1.0, -1.0); }
    let h = sqrt(h2);
    lo = tc - h; hi = tc + h;
  }
  if (abs(da) < 1e-9) {                            // across the bar: between the ends or not
    if (va < a || va > b) { return vec2f(1.0, -1.0); }
  } else {
    let t1 = (a - va) / da;
    let t2 = (b - va) / da;
    lo = max(lo, min(t1, t2)); hi = min(hi, max(t1, t2));
  }
  return vec2f(lo + t0, hi + t0);
}

/// Distance along a ray (prop coordinates) to the barbell, or 1e9. Each of the six cylinders
/// (three parts, both sides) is entered exactly, at its plain outline; the rounded edge is at
/// most a few millimetres further in, so the trace from there is short even for a ray that
/// runs along a plate's face. Tracing from the barbell's whole box ran out of steps on those.
fn trace_barbell(oq: vec3f, dq: vec3f) -> f32 {
  var parts = array<vec4f, 3>(${part4(BARBELL_PARTS.shaft)}, ${part4(BARBELL_PARTS.sleeve)}, ${part4(BARBELL_PARTS.plate)});
  var best = 1e9;
  for (var i = 0; i < 6; i++) {
    let p = parts[i / 2];
    var a = p.y;
    var b = p.z;
    if (i % 2 == 1) { a = -p.z; b = -p.y; }
    let sp = bar_span(oq, dq, p.x, a, b);
    var t = max(sp.x, 0.0);
    if (sp.y <= t || t >= best) { continue; }
    for (var it = 0; it < 64; it++) {
      let D = barbell_sdf(oq + dq * t);
      if (D < EPS) { best = min(best, t + D); break; }
      t += max(D * 0.85, EPS * 0.5);
      if (t > sp.y) { break; }
    }
  }
  return best;
}

/// dot(normal, light) of the prop at x (world), from its field with tetrahedron step h.
fn prop_lit(x: vec3f, h: f32) -> f32 {
  let grad = TET0 * prop_sdf(x + TET0 * h) + TET1 * prop_sdf(x + TET1 * h)
           + TET2 * prop_sdf(x + TET2 * h) + TET3 * prop_sdf(x + TET3 * h);
  return lit_from(grad);
}

/// dot(normal, light) from a local-space gradient rotated to world via rigid world->local rows m0..m2.
fn local_lit(gl: vec3f, m0: vec3f, m1: vec3f, m2: vec3f) -> f32 {
  let gw = m0 * gl.x + m1 * gl.y + m2 * gl.z;
  return lit_from(gw);
}

/// Trace any prop kind given its world->local rigid rows (m0, m1, m2) and translation (mw).
fn trace_prop_mat(kind: i32, m0: vec3f, m1: vec3f, m2: vec3f, mw: vec3f, o: vec3f, d: vec3f, is_primary: bool) -> vec3f {
  let oq = vec3f(dot(m0, o) + mw.x, dot(m1, o) + mw.y, dot(m2, o) + mw.z);
  let dq = vec3f(dot(m0, d), dot(m1, d), dot(m2, d));
  if (kind == PROP_BARBELL) {
    let tb = trace_barbell(oq, dq);
    if (tb > 1e8) { return vec3f(-1e9, -1.0, 1.0); }
    var reg = 10.0;
    if (bar_rt(oq + dq * tb).x <= ${fl(BARBELL_PLATE_FROM)}) { reg = 11.0; }
    if (is_primary) { return vec3f(CAM_BACK - tb, reg, prop_lit(o + d * tb, GN)); }
    let q = oq + dq * tb;
    let gl = TET0 * barbell_sdf(q + TET0 * GN) + TET1 * barbell_sdf(q + TET1 * GN)
           + TET2 * barbell_sdf(q + TET2 * GN) + TET3 * barbell_sdf(q + TET3 * GN);
    return vec3f(CAM_BACK - tb, reg, local_lit(gl, m0, m1, m2));
  }
  if (kind == PROP_MEDBALL) {
    let oc = oq - MB_C;
    let b = dot(oc, dq);
    let disc = b * b - (dot(oc, oc) - ${fl(MEDBALL_RADIUS * MEDBALL_RADIUS)});
    if (disc < 0.0) { return vec3f(-1e9, -1.0, 1.0); }
    let t = -b - sqrt(disc);
    if (t < 0.0) { return vec3f(-1e9, -1.0, 1.0); }
    let q = oq + dq * t;
    return vec3f(CAM_BACK - t, 10.0, local_lit(q - MB_C, m0, m1, m2));
  }
  if (kind == PROP_DUMBBELL) {
    let dqs = select(dq, vec3f(1e-12), abs(dq) < vec3f(1e-12));
    let s = slab(oq, 1.0 / dqs, vec3f(-0.178, -0.074, -0.012), vec3f(0.178, 0.074, 0.138));
    if (s.y <= max(s.x, 0.0)) { return vec3f(-1e9, -1.0, 1.0); }
    var t = max(s.x, 0.0);
    for (var it = 0; it < 64; it++) {
      let D = dumbbell_sdf(oq + dq * t);
      if (D < EPS) {
        let th = t + D;
        let q = oq + dq * th;
        let v = q - DB_C;
        let reg = select(11.0, 10.0, length(v.yz) > 0.028 || abs(v.x) > 0.072);
        let gl = TET0 * dumbbell_sdf(q + TET0 * GN) + TET1 * dumbbell_sdf(q + TET1 * GN)
               + TET2 * dumbbell_sdf(q + TET2 * GN) + TET3 * dumbbell_sdf(q + TET3 * GN);
        return vec3f(CAM_BACK - th, reg, local_lit(gl, m0, m1, m2));
      }
      let st = clamp(D * 0.85, EPS * 0.5, U.stroke.w);
      if (t + st >= s.y) { break; }
      t += st;
    }
    return vec3f(-1e9, -1.0, 1.0);
  }
  if (kind == PROP_TRAPBAR) {
    let dqs = select(dq, vec3f(1e-12), abs(dq) < vec3f(1e-12));
    let s = slab(oq, 1.0 / dqs, vec3f(-0.74, -0.29, -0.168), vec3f(0.74, 0.29, 0.168));
    if (s.y <= max(s.x, 0.0)) { return vec3f(-1e9, -1.0, 1.0); }
    var t = max(s.x, 0.0);
    for (var it = 0; it < 96; it++) {
      let D = trapbar_sdf(oq + dq * t);
      if (D < EPS) {
        let th = t + D;
        let q = oq + dq * th;
        let is_plate = abs(q.x) >= ${fl(TRAPBAR_PLATE_FROM - 0.008)} && abs(q.x) <= ${fl(TRAPBAR_PLATE_TO + 0.008)} && length(q.yz) > 0.028;
        let reg = select(11.0, 10.0, is_plate);
        let gl = TET0 * trapbar_sdf(q + TET0 * GN) + TET1 * trapbar_sdf(q + TET1 * GN)
               + TET2 * trapbar_sdf(q + TET2 * GN) + TET3 * trapbar_sdf(q + TET3 * GN);
        return vec3f(CAM_BACK - th, reg, local_lit(gl, m0, m1, m2));
      }
      let st = clamp(D * 0.85, EPS * 0.5, U.stroke.w);
      if (t + st >= s.y) { break; }
      t += st;
    }
    return vec3f(-1e9, -1.0, 1.0);
  }
  if (kind == PROP_DOWEL) {
    let dqs = select(dq, vec3f(1e-12), abs(dq) < vec3f(1e-12));
    let s = slab(oq, 1.0 / dqs, vec3f(${fl(-DOWEL_HALF_LEN - 0.01)}, ${fl(-DOWEL_RADIUS - 0.01)}, ${fl(-DOWEL_RADIUS - 0.01)}), vec3f(${fl(DOWEL_HALF_LEN + 0.01)}, ${fl(DOWEL_RADIUS + 0.01)}, ${fl(DOWEL_RADIUS + 0.01)}));
    if (s.y <= max(s.x, 0.0)) { return vec3f(-1e9, -1.0, 1.0); }
    var t = max(s.x, 0.0);
    for (var it = 0; it < 48; it++) {
      let D = dowel_sdf(oq + dq * t);
      if (D < EPS) {
        let th = t + D;
        let q = oq + dq * th;
        let gl = TET0 * dowel_sdf(q + TET0 * GN) + TET1 * dowel_sdf(q + TET1 * GN)
               + TET2 * dowel_sdf(q + TET2 * GN) + TET3 * dowel_sdf(q + TET3 * GN);
        return vec3f(CAM_BACK - th, 11.0, local_lit(gl, m0, m1, m2));
      }
      let st = clamp(D * 0.85, EPS * 0.5, U.stroke.w);
      if (t + st >= s.y) { break; }
      t += st;
    }
    return vec3f(-1e9, -1.0, 1.0);
  }
  // Kettlebell: 3D distance grid
  let lo = U.prop_o.xyz * U.prop_n.w;
  let hi = (U.prop_o.xyz + U.prop_n.xyz - vec3f(1.0)) * U.prop_n.w;
  let dqs = select(dq, vec3f(1e-12), abs(dq) < vec3f(1e-12));
  let s = slab(oq, 1.0 / dqs, lo, hi);
  if (s.y <= max(s.x, 0.0)) { return vec3f(-1e9, -1.0, 1.0); }
  var t = max(s.x, 0.0) + 1e-5;
  for (var it = 0; it < 96; it++) {
    let D = select(prop_sdf_local(kind, oq + dq * t), prop_sdf(o + d * t), is_primary);
    if (D < EPS) {
      let q = oq + dq * (t + D);
      var reg = 10.0;
      if (length(q - vec3f(0.0, 0.0, ${KETTLEBELL_BELL_Z})) > ${KETTLEBELL_HANDLE_FROM}) { reg = 11.0; }
      let h_step = max(GN, U.prop_n.w);
      if (is_primary) { return vec3f(CAM_BACK - (t + D), reg, prop_lit(o + d * (t + D), h_step)); }
      let gl = TET0 * prop_sdf_local(kind, q + TET0 * h_step) + TET1 * prop_sdf_local(kind, q + TET1 * h_step)
             + TET2 * prop_sdf_local(kind, q + TET2 * h_step) + TET3 * prop_sdf_local(kind, q + TET3 * h_step);
      return vec3f(CAM_BACK - (t + D), reg, local_lit(gl, m0, m1, m2));
    }
    let st = clamp(D * 0.85, EPS * 0.5, U.stroke.w);
    if (t + st >= s.y) { break; }
    t += st;
  }
  return vec3f(-1e9, -1.0, 1.0);
}

fn env_sdf_mat(k: i32, q: vec3f) -> vec2f {
  let d = F.env_dims;
  if (k == ENV_BENCH) {
    let hx = d.x; let hy = d.y; let hz = d.z; let th = d.w;
    let d_pad = sd_box(q - vec3f(0.0, 0.0, hz - th * 0.5), vec3f(hx, hy, th * 0.5), 0.014);
    let lx = hx * 0.72;
    let lh = max(0.05, hz - th);
    let d_beam = sd_box(q - vec3f(0.0, 0.0, lh - 0.024), vec3f(lx, 0.030, 0.024), 0.006);
    let d_leg = sd_box(vec3f(abs(q.x) - lx, q.y, q.z - lh * 0.5), vec3f(0.028, 0.028, lh * 0.5), 0.006);
    let d_foot = sd_box(vec3f(abs(q.x) - lx, q.y, q.z - 0.018), vec3f(0.032, hy * 0.92, 0.018), 0.006);
    let d_frame = min(d_beam, min(d_leg, d_foot));
    return vec2f(min(d_pad, d_frame), select(11.0, 10.0, d_pad <= d_frame));
  }
  if (k == ENV_BOX) {
    let bev = max(d.w, 0.008);
    let d_box = sd_box(q - vec3f(0.0, 0.0, d.z * 0.5), vec3f(d.x, d.y, d.z * 0.5), bev);
    return vec2f(d_box, 10.0);
  }
  if (k == ENV_HIGHBAR || k == ENV_LOWBAR) {
    let hx = d.x; let bz = d.y; let br = d.z; let pr = d.w;
    let d_bar = sd_cap_x(vec3f(q.x, q.y, q.z - bz), -hx, hx, br);
    let d_post = sd_cap_z(vec3f(abs(q.x) - hx, q.y, q.z), 0.018, bz + 0.05, pr);
    let d_foot = sd_box(vec3f(abs(q.x) - hx, q.y, q.z - 0.018), vec3f(0.035, 0.24, 0.018), 0.006);
    let d_frame = min(d_post, d_foot);
    return vec2f(min(d_bar, d_frame), select(10.0, 11.0, d_bar <= d_frame));
  }
  if (k == ENV_DIPBARS) {
    let hx = d.x; let hy = d.y; let bz = d.z; let rr = d.w;
    let qx = abs(q.x) - hx;
    let d_rail = sd_cap_y(vec3f(qx, q.y, q.z - bz), -hy, hy, rr);
    let d_post = sd_cap_z(vec3f(qx, abs(q.y) - (hy - 0.04), q.z), 0.018, bz, rr);
    let d_base = sd_cap_y(vec3f(qx, q.y, q.z - 0.020), -hy, hy, rr);
    let d_frame = min(d_post, d_base);
    return vec2f(min(d_rail, d_frame), select(10.0, 11.0, d_rail <= d_frame));
  }
  if (k == ENV_INCLINE_BENCH) {
    // d = (seatLen, backLen, halfWid, angleRad); pivot at (0, 0, 0.40)
    let sl = d.x; let bl = d.y; let hy = d.z; let ang = d.w;
    let ca = cos(ang); let sa = sin(ang);
    let d_seat = sd_box(q - vec3f(-sl * 0.5, 0.0, 0.395), vec3f(sl * 0.5, hy, 0.028), 0.012);
    // Rotate q around pivot (0, 0, 0.40) into backrest local frame
    let qb = q - vec3f(0.0, 0.0, 0.40);
    let bx = qb.x * ca + qb.z * sa;
    let bz = -qb.x * sa + qb.z * ca;
    let d_back = sd_box(vec3f(bx - bl * 0.5, qb.y, bz), vec3f(bl * 0.5, hy, 0.028), 0.012);
    let d_pad = min(d_seat, d_back);
    let lx0 = -sl * 0.72;
    let lx1 = bl * ca * 0.72;
    let d_leg0 = sd_box(q - vec3f(lx0, 0.0, 0.19), vec3f(0.026, 0.026, 0.19), 0.006);
    let d_leg1 = sd_box(q - vec3f(lx1, 0.0, (0.40 + bl * sa * 0.72) * 0.5), vec3f(0.026, 0.026, (0.40 + bl * sa * 0.72) * 0.5), 0.006);
    let d_beam = sd_box(q - vec3f((lx0 + lx1) * 0.5, 0.0, 0.18), vec3f(abs(lx1 - lx0) * 0.5, 0.026, 0.024), 0.006);
    let d_ft0 = sd_box(q - vec3f(lx0, 0.0, 0.018), vec3f(0.030, hy * 0.92, 0.018), 0.006);
    let d_ft1 = sd_box(q - vec3f(lx1, 0.0, 0.018), vec3f(0.030, hy * 0.92, 0.018), 0.006);
    let d_frame = min(min(d_leg0, d_leg1), min(d_beam, min(d_ft0, d_ft1)));
    return vec2f(min(d_pad, d_frame), select(11.0, 10.0, d_pad <= d_frame));
  }
  if (k == ENV_FOAM_ROLLER) {
    let hl = d.x; let r = d.y;
    let v = q - vec3f(0.0, 0.0, r);
    return vec2f(sd_cyl(length(v.yz), v.x, r, -hl, hl, 0.010), 10.0);
  }
  if (k == ENV_STABILITY_BALL) {
    let r = d.x;
    return vec2f(length(q - vec3f(0.0, 0.0, r)) - r, 10.0);
  }
  if (k == ENV_WALL) {
    return vec2f(sd_box(q - vec3f(0.0, 0.0, d.z * 0.5), vec3f(d.x, d.y, d.z * 0.5), 0.010), 10.0);
  }
  return vec2f(1e9, 10.0);
}

/// March an analytic environment piece within a single local slab [lo, hi]. Returns hit t or 1e9.
fn march_env_slab(k: i32, oq: vec3f, dq: vec3f, invq: vec3f, lo: vec3f, hi: vec3f, best: f32) -> f32 {
  let s = slab(oq, invq, lo, hi);
  var t = max(s.x, 0.0);
  if (s.y <= t || t >= best) { return 1e9; }
  let tend = min(s.y, best);
  for (var it = 0; it < 48; it++) {
    let D = env_sdf_mat(k, oq + dq * t).x;
    if (D < EPS) { return t + D; }
    let st = clamp(D, EPS * 0.5, U.stroke.w);
    if (t + st >= tend) { break; }
    t += st;
  }
  return 1e9;
}

/// Trace static environment prop (bench, box, highbar, lowbar, dipbars) using tight sub-slabs.
fn trace_env(o: vec3f, d: vec3f) -> vec3f {
  let k = env_kind();
  let m0 = F.env[0].xyz; let m1 = F.env[1].xyz; let m2 = F.env[2].xyz;
  let oq = vec3f(dot(m0, o) + F.env[0].w, dot(m1, o) + F.env[1].w, dot(m2, o) + F.env[2].w);
  let dq = vec3f(dot(m0, d), dot(m1, d), dot(m2, d));
  let dqs = select(dq, vec3f(1e-12), abs(dq) < vec3f(1e-12));
  let invq = 1.0 / dqs;
  let dm = F.env_dims;
  var best = 1e9;
  if (k == ENV_BOX) {
    // Rounded box lies strictly inside its sharp box [-hx..hx, -hy..hy, 0..hz]: zero wasted grazing steps.
    let s = slab(oq, invq, vec3f(-dm.x, -dm.y, 0.0), vec3f(dm.x, dm.y, dm.z));
    if (s.y > max(s.x, 0.0)) {
      best = march_env_slab(k, oq, dq, invq, vec3f(-dm.x, -dm.y, 0.0), vec3f(dm.x, dm.y, dm.z), best);
    }
  } else if (k == ENV_BENCH) {
    let hx = dm.x; let hy = dm.y; let hz = dm.z; let th = dm.w;
    let lx = hx * 0.72;
    let lh = max(0.05, hz - th);
    // Top cushion + under-beam + two legs/feet as tight sub-slabs
    best = min(best, march_env_slab(k, oq, dq, invq, vec3f(-hx, -hy, lh - 0.05), vec3f(hx, hy, hz), best));
    best = min(best, march_env_slab(k, oq, dq, invq, vec3f(-lx - 0.036, -hy, 0.0), vec3f(-lx + 0.036, hy, lh + 0.01), best));
    best = min(best, march_env_slab(k, oq, dq, invq, vec3f(lx - 0.036, -hy, 0.0), vec3f(lx + 0.036, hy, lh + 0.01), best));
  } else if (k == ENV_HIGHBAR || k == ENV_LOWBAR) {
    let hx = dm.x; let bz = dm.y; let br = dm.z + 0.004; let pr = dm.w + 0.005;
    let post_top = bz + 0.05 + pr;
    // Crossbar + two slim uprights (skips all empty air inside the frame)
    best = min(best, march_env_slab(k, oq, dq, invq, vec3f(-hx - pr, -br, bz - br), vec3f(hx + pr, br, bz + br), best));
    best = min(best, march_env_slab(k, oq, dq, invq, vec3f(-hx - pr - 0.012, -0.25, 0.0), vec3f(-hx + pr + 0.012, 0.25, post_top), best));
    best = min(best, march_env_slab(k, oq, dq, invq, vec3f(hx - pr - 0.012, -0.25, 0.0), vec3f(hx + pr + 0.012, 0.25, post_top), best));
  } else if (k == ENV_DIPBARS) {
    let hx = dm.x; let hy = dm.y + 0.025; let bz = dm.z + 0.025; let rr = dm.w + 0.005;
    best = min(best, march_env_slab(k, oq, dq, invq, vec3f(-hx - rr, -hy, 0.0), vec3f(-hx + rr, hy, bz), best));
    best = min(best, march_env_slab(k, oq, dq, invq, vec3f(hx - rr, -hy, 0.0), vec3f(hx + rr, hy, bz), best));
  } else if (k == ENV_INCLINE_BENCH) {
    let ca = cos(dm.w); let sa = sin(dm.w);
    let minX = min(-dm.x, -0.04) - 0.04;
    let maxX = max(dm.y * ca + 0.04, 0.08) + 0.04;
    let maxZ = max(0.46, 0.44 + dm.y * sa + 0.04) + 0.04;
    best = march_env_slab(k, oq, dq, invq, vec3f(minX, -dm.z - 0.04, 0.0), vec3f(maxX, dm.z + 0.04, maxZ), best);
  } else if (k == ENV_FOAM_ROLLER) {
    let hl = dm.x + 0.01; let r = dm.y + 0.01;
    best = march_env_slab(k, oq, dq, invq, vec3f(-hl, -r, 0.0), vec3f(hl, r, r * 2.0), best);
  } else if (k == ENV_STABILITY_BALL) {
    let r = dm.x;
    if (r > 0.0) {
      let c = vec3f(0.0, 0.0, r);
      let oc = oq - c;
      let b = dot(oc, dq);
      let disc = b * b - (dot(oc, oc) - r * r);
      if (disc >= 0.0) {
        let t = -b - sqrt(disc);
        if (t >= 0.0) { return vec3f(CAM_BACK - t, 10.0, local_lit(oq + dq * t - c, m0, m1, m2)); }
      }
    }
    return vec3f(-1e9, -1.0, 1.0);
  } else if (k == ENV_WALL) {
    best = march_env_slab(k, oq, dq, invq, vec3f(-dm.x - 0.005, -dm.y - 0.005, 0.0), vec3f(dm.x + 0.005, dm.y + 0.005, dm.z + 0.005), best);
  }
  if (best > 1e8) { return vec3f(-1e9, -1.0, 1.0); }
  let q = oq + dq * best;
  let dm_hit = env_sdf_mat(k, q);
  let gl = TET0 * env_sdf_mat(k, q + TET0 * GN).x + TET1 * env_sdf_mat(k, q + TET1 * GN).x
         + TET2 * env_sdf_mat(k, q + TET2 * GN).x + TET3 * env_sdf_mat(k, q + TET3 * GN).x;
  return vec3f(CAM_BACK - best, dm_hit.y, local_lit(gl, m0, m1, m2));
}

/// True when a candidate hit beats the current winner: closer depth wins, and exact ties go
/// to the smaller object id (preserving the canonical body -> fingers -> head -> prop order).
fn beats(cand_d: f32, cand_oid: f32, cur_d: f32, cur_oid: f32) -> bool {
  return cand_d > -1e8 && (cand_d > cur_d || (cand_d == cur_d && cand_oid < cur_oid));
}

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let ppm = U.grid.x / F.cam_up.w;
  let u = (pos.x - U.grid.x * 0.5) / ppm + F.cam_right.w;
  let v = F.cam_dir.w - (pos.y - U.grid.y * 0.5) / ppm;
  let dirv = F.cam_dir.xyz;
  let o = u * F.cam_right.xyz + v * F.cam_up.xyz + dirv * CAM_BACK;
  let d = -dirv;
  // A level camera's rays have no vertical component: keep the division finite (WGSL does not
  // promise infinities), which still puts that axis's slab at +-huge, as an exact zero would.
  let dd = select(d, vec3f(1e-12), abs(d) < vec3f(1e-12));
  let inv = 1.0 / dd;

  var depth = -1e9;
  var oid = 0.0;
  var rid = -1.0;
  var lit = 1.0;
  // Trace cheap occluders (head, prop, fingers) first so trace_body can stop early behind them,
  // while beats() preserves the canonical tie priority (smaller oid wins at equal depth).
  let h = trace_head(o, d, inv);
  if (beats(h.x, 6.0, depth, oid)) { depth = h.x; oid = 6.0; rid = 0.0; lit = h.y; }
  // Trace primary prop (oid=7) and optional secondary prop (oid=8) through one call site
  // so Dawn/Metal only inlines trace_prop_mat once (keeping fragment register count low).
  let pk1 = prop_kind();
  let pk2 = prop2_kind();
  if (pk1 > 0 || pk2 > 0) {
    for (var pi = 0; pi < 2; pi++) {
      let pk = select(pk2, pk1, pi == 0);
      if (pk <= 0) { continue; }
      let m0 = select(F.prop2[0].xyz, F.prop[0].xyz, pi == 0);
      let m1 = select(F.prop2[1].xyz, F.prop[1].xyz, pi == 0);
      let m2 = select(F.prop2[2].xyz, F.prop[2].xyz, pi == 0);
      let mw = select(
        vec3f(F.prop2[0].w, F.prop2[1].w, F.prop2[2].w),
        vec3f(F.prop[0].w, F.prop[1].w, F.prop[2].w),
        pi == 0
      );
      let pr = trace_prop_mat(pk, m0, m1, m2, mw, o, d, pi == 0);
      let p_oid = select(8.0, 7.0, pi == 0);
      if (beats(pr.x, p_oid, depth, oid)) { depth = pr.x; oid = p_oid; rid = pr.y; lit = pr.z; }
    }
  }
  if (env_kind() > 0) {
    let ev = trace_env(o, d);
    if (beats(ev.x, 9.0, depth, oid)) { depth = ev.x; oid = 9.0; rid = ev.y; lit = ev.z; }
  }
  // the build script's object order: thumb then the fused four fingers, left hand then right
  let f0 = trace_finger(12, 15, o, d, inv, 0, CAM_BACK - depth);
  if (beats(f0.x, 2.0, depth, oid)) { depth = f0.x; oid = 2.0; rid = 0.0; lit = f0.y; }
  let f1 = trace_finger(0, 12, o, d, inv, 0, CAM_BACK - depth);
  if (beats(f1.x, 3.0, depth, oid)) { depth = f1.x; oid = 3.0; rid = 0.0; lit = f1.y; }
  let f2 = trace_finger(27, 30, o, d, inv, 1, CAM_BACK - depth);
  if (beats(f2.x, 4.0, depth, oid)) { depth = f2.x; oid = 4.0; rid = 0.0; lit = f2.y; }
  let f3 = trace_finger(15, 27, o, d, inv, 1, CAM_BACK - depth);
  if (beats(f3.x, 5.0, depth, oid)) { depth = f3.x; oid = 5.0; rid = 0.0; lit = f3.y; }
  let b = trace_body(o, d, inv, CAM_BACK - depth);
  if (beats(b.x, 1.0, depth, oid)) { depth = b.x; oid = 1.0; rid = b.y; lit = b.z; }
  if (oid < 0.5) { depth = -9.0; lit = 1.0; }
  // w: dot(surface normal, light), exact at the hit (rgba16float keeps it to well under a degree)
  return vec4f(oid, rid, depth, lit);
}
`

export const MARKS_WGSL = /* wgsl */ `${COMMON}
@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var ids: texture_2d<f32>;

fn at(q: vec2i) -> vec4f { return textureLoad(ids, q, 0); }
fn ok(q: vec2i) -> bool { return q.x >= 0 && q.y >= 0 && q.x < i32(U.grid.x) && q.y < i32(U.grid.y); }
/// Fingers (objects 2..5) and the body's skin (object 1, material 0) are one hand: where they
/// meet at nearly the same depth there is no edge, so no line runs across the palm.
fn hand_seam(a: vec4f, b: vec4f) -> bool {
  let fa = a.x > 1.5 && a.x < 5.5;
  let fb = b.x > 1.5 && b.x < 5.5;
  let skin = a.y == 0.0 && b.y == 0.0;
  return skin && ((fa && b.x == 1.0) || (fb && a.x == 1.0)) && abs(a.z - b.z) < 0.012;
}
fn differs(a: vec4f, b: vec4f) -> bool { return (a.x != b.x || a.y != b.y) && (a.x > 0.5 || b.x > 0.5) && !hand_seam(a, b); }

/// A depth break on one object: a step much bigger than the steps beside it.
fn depth_break(q: vec2i, e: vec2i, c: vec4f) -> bool {
  let jump = U.stroke.z;
  var hit = false;
  // q is the first pixel of the step q -> q + e
  if (ok(q + e)) {
    let n = at(q + e);
    let dd = n.z - c.z;
    if (n.x == c.x && c.x > 0.5 && abs(dd) > jump && dd < 0.0) {
      var prev = 1e9; var nxt = 1e9;
      if (ok(q - e)) { prev = abs(c.z - at(q - e).z); }
      if (ok(q + 2 * e)) { nxt = abs(at(q + 2 * e).z - n.z); }
      if (abs(dd) > 2.5 * min(prev, nxt) + 0.01) { hit = true; }
    }
  }
  // q is the second pixel of the step q - e -> q
  if (ok(q - e)) {
    let m = at(q - e);
    let dd = c.z - m.z;
    if (m.x == c.x && m.x > 0.5 && abs(dd) > jump && !(dd < 0.0)) {
      var prev = 1e9; var nxt = 1e9;
      if (ok(q - 2 * e)) { prev = abs(m.z - at(q - 2 * e).z); }
      if (ok(q + e)) { nxt = abs(at(q + e).z - c.z); }
      if (abs(dd) > 2.5 * min(prev, nxt) + 0.01) { hit = true; }
    }
  }
  return hit;
}

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let q = vec2i(pos.xy);
  let c = at(q);
  var mark = false;
  let ex = vec2i(1, 0);
  let ey = vec2i(0, 1);
  // object or material change: the mark goes on the nearer side
  if (ok(q + ex)) { let n = at(q + ex); if (differs(c, n) && c.z >= n.z) { mark = true; } }
  if (ok(q + ey)) { let n = at(q + ey); if (differs(c, n) && c.z >= n.z) { mark = true; } }
  if (ok(q - ex)) { let n = at(q - ex); if (differs(c, n) && c.z > n.z) { mark = true; } }
  if (ok(q - ey)) { let n = at(q - ey); if (differs(c, n) && c.z > n.z) { mark = true; } }
  if (depth_break(q, ex, c) || depth_break(q, ey, c)) { mark = true; }
  return vec4f(select(0.0, 1.0, mark), 0.0, 0.0, 1.0);
}
`

export const COVER_WGSL = /* wgsl */ `${COMMON}
@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var marks: texture_2d<f32>;

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let q = vec2i(pos.xy);
  let half = U.stroke.x * 0.5;
  if (textureLoad(marks, q, 0).r > 0.5) { return vec4f(clamp(half + 0.5, 0.0, 1.0), 0.0, 0.0, 1.0); }
  let rmax = half + 1.5;
  let p = i32(ceil(rmax));
  let size = vec2i(U.grid.xy);
  var dist = 1e9;
  for (var dy = -p; dy <= p; dy++) {
    for (var dx = -p; dx <= p; dx++) {
      let n = q + vec2i(dx, dy);
      if (n.x < 0 || n.y < 0 || n.x >= size.x || n.y >= size.y) { continue; }
      let d = sqrt(f32(dx * dx + dy * dy));
      if (d <= rmax && d < dist && textureLoad(marks, n, 0).r > 0.5) { dist = d; }
    }
  }
  return vec4f(clamp(half + 0.5 - dist, 0.0, 1.0), 0.0, 0.0, 1.0);
}
`

/** Distance-pass sentinel: "no silhouette within reach". Finite, and well inside r16float (max 65504). */
export const DIST_INF = 4096

/**
 * Pass 3b: horizontal distance (grid pixels) to the nearest silhouette pixel in this row, out
 * to p = ceil(outer contour + one frame pixel); DIST_INF beyond. The silhouette is the figure
 * (ids.x) or its inner stroke (cover). The two 1D passes give the exact Euclidean distance for
 * every d <= p, the only distances the rim reads.
 */
export const DIST_H_WGSL = /* wgsl */ `${COMMON}
@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var ids: texture_2d<f32>;
@group(0) @binding(2) var cover: texture_2d<f32>;

const DIST_INF: f32 = ${fl(DIST_INF)};

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let g = vec2i(pos.xy);
  if (textureLoad(ids, g, 0).x > 0.5 || textureLoad(cover, g, 0).r > 0.5) {
    return vec4f(0.0, 0.0, 0.0, 1.0);
  }
  let size = vec2i(U.grid.xy);
  let px = U.grid.z * U.grid.w;
  let p = i32(ceil(U.stroke.y + px));
  var best = DIST_INF;
  for (var dx = -p; dx <= p; dx++) {
    let x = g.x + dx;
    if (x < 0 || x >= size.x) { continue; }
    let q = vec2i(x, g.y);
    if (textureLoad(ids, q, 0).x > 0.5 || textureLoad(cover, q, 0).r > 0.5) {
      best = min(best, abs(f32(dx)));
    }
  }
  return vec4f(best, 0.0, 0.0, 1.0);
}
`

/** Pass 3c: Euclidean distance to the silhouette from pass 3b's rows, out to the same p. */
export const DIST_V_WGSL = /* wgsl */ `${COMMON}
@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var silHoriz: texture_2d<f32>;

const DIST_INF: f32 = ${fl(DIST_INF)};

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let g = vec2i(pos.xy);
  let h0 = textureLoad(silHoriz, g, 0).r;
  if (h0 <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let size = vec2i(U.grid.xy);
  let px = U.grid.z * U.grid.w;
  let p = i32(ceil(U.stroke.y + px));
  var minD2 = select(1e9, h0 * h0, h0 < 4000.0);
  for (var dy = -p; dy <= p; dy++) {
    let dy2 = f32(dy * dy);
    if (dy2 >= minD2) { continue; }
    let y = g.y + dy;
    if (y < 0 || y >= size.y) { continue; }
    let hx = textureLoad(silHoriz, vec2i(g.x, y), 0).r;
    if (hx < 4000.0) { minD2 = min(minD2, hx * hx + dy2); }
  }
  return vec4f(select(DIST_INF, sqrt(minD2), minD2 < 1e8), 0.0, 0.0, 1.0);
}
`

export const COMPOSE_WGSL = /* wgsl */ `${COMMON}
@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var ids: texture_2d<f32>;
@group(0) @binding(2) var cover: texture_2d<f32>;
@group(0) @binding(3) var<uniform> F: Frame;
@group(0) @binding(4) var<uniform> P: Palette;
@group(0) @binding(5) var silDist: texture_2d<f32>;

// The colours (lib/exerciseFigure/palette.ts), sRGB 0..1. bg.w = 1 on a light board (the
// Whiteboard). A fill slot's w = 1 when its seams are drawn in charcoal on the dark board.
struct Palette {
  bg: vec4f, line: vec4f, inner: vec4f, ground: vec4f,
  skin: vec4f, top: vec4f, shorts: vec4f, shoe: vec4f,
  sole: vec4f, sock: vec4f, load: vec4f, handle: vec4f,
}

const SEED: f32 = 1.0;          // fixed: the board's grain stands still at a fixed canvas size
const WOBBLE: f32 = 0.48;       // how far the hand-drawn inner line wanders, frame pixels
const SHADE_STEP: f32 = 0.16;   // surfaces with light below this are 16% darker

fn hash2(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2f(1.0, 0.0)), u.x),
    mix(hash2(i + vec2f(0.0, 1.0)), hash2(i + vec2f(1.0, 1.0)), u.x),
    u.y
  );
}
fn wander(fp: vec2f) -> vec2f {
  let s = fp / 13.0 + vec2f(SEED * 17.3, SEED * 9.1);
  return (vec2f(vnoise(s), vnoise(s + vec2f(31.7, 11.3))) - vec2f(0.5)) * 2.0 * WOBBLE;
}

/// The fill of a material id (march pass): 0 skin, 1 top, 2 shorts, 3 shoe, 4 sole, 5 sock,
/// 10 the loaded part of the prop, 11 its handle or bar.
fn fillSlot(rid: f32) -> vec4f {
  let r = i32(rid);
  if (r == 0) { return P.skin; }
  if (r == 1) { return P.top; }
  if (r == 2) { return P.shorts; }
  if (r == 3) { return P.shoe; }
  if (r == 4) { return P.sole; }
  if (r == 5) { return P.sock; }
  if (r == 10) { return P.load; }
  if (r == 11) { return P.handle; }
  return P.sole;
}

fn shade(g: vec2i) -> vec3f {
  let size = vec2i(U.grid.xy);
  let px = U.grid.z * U.grid.w;                    // one 720-frame pixel, in grid pixels
  let fp = (vec2f(g) + 0.5) / px;                  // frame pixels: the grain's scale
  let lightBg = P.bg.w > 0.5;
  let c = textureLoad(ids, g, 0);
  var col = P.bg.rgb;
  // 1. Ground line at the floor: a fixed span per exercise (what sits near the floor over the
  // whole loop), a slow wobble in height and weight, faded ends. In 720-frame pixels.
  if (F.reserved[0].y > F.reserved[0].x) {
    let ppm = 720.0 / F.cam_up.w;
    let floor_row = U.grid.y / px * 0.5 + F.cam_dir.w * ppm;
    let x = (f32(g.x) + 0.5) / px - 0.5;
    let y = (f32(g.y) + 0.5) / px;
    let x0 = round((F.reserved[0].x - F.cam_right.w) * ppm + 360.0);
    let x1 = round((F.reserved[0].y - F.cam_right.w) * ppm + 360.0);
    if (x >= x0 - 0.5 && x < x1 - 0.5 && abs(y - floor_row) < 5.0) {
      let yc = floor_row + 0.5 + 0.35 * sin(x / 37.0) + 0.2 * sin(x / 11.0 + 1.3);
      let hw = 0.95 + 0.2 * sin(x / 53.0 + 0.4);
      let ramp = clamp(min(x - x0, x1 - 1.0 - x) / 12.0, 0.0, 1.0);
      col = mix(col, P.ground.rgb, clamp(hw + 0.5 - abs(y - yc), 0.0, 1.0) * ramp);
    }
  }
  if (c.x > 0.5) {
    // 2. The figure: its material's colour, one flat shadow step from the exact light (ids.w),
    // rubbed into the board as chalk (dark) or washed on as dry-erase ink (light).
    col = fillSlot(c.y).rgb;
    if (c.w < SHADE_STEP) { col = col * (1.0 - SHADE_STEP); }
    if (!lightBg) {
      let tooth = 0.55 * vnoise(fp * 0.72) + 0.45 * vnoise(fp * 1.95);
      let rub = 0.5 + 0.5 * sin((fp.x - fp.y) * 0.52 + 2.4 * vnoise(fp * 0.12 + vec2f(SEED)));
      let covFill = clamp(0.58 + 0.38 * tooth * (0.74 + 0.26 * rub), 0.48, 0.98);
      col = mix(P.bg.rgb, col, covFill);
    } else {
      let mstr = vnoise(vec2f((fp.x + fp.y) * 0.24, (fp.x - fp.y) * 0.028) + vec2f(SEED * 2.0));
      col = mix(P.bg.rgb, col, clamp(0.66 + 0.28 * mstr, 0.60, 0.94));
    }
  } else {
    // 3. Around the figure: the peel shadow first (Whiteboard), then the rim over it.
    let r = U.stroke.y;                            // outer contour, grid pixels
    let d = textureLoad(silDist, g, 0).r;
    if (lightBg) {
      let shCoord = g - vec2i(i32(round(3.2 * px)), i32(round(4.4 * px)));
      var dSh = ${fl(DIST_INF)};
      if (shCoord.x >= 0 && shCoord.y >= 0 && shCoord.x < size.x && shCoord.y < size.y) {
        dSh = textureLoad(silDist, shCoord, 0).r;
      }
      if (dSh < r + 0.6 * px) {
        let shMask = 1.0 - smoothstep(r - 0.6 * px, r + 0.6 * px, dSh);
        col = mix(col, vec3f(0.14, 0.12, 0.10), 0.22 * shMask);
      }
    }
    // Hand-cut powdery chalk rim (dark) or matte cut-out card rim (light).
    let rimNoise = (vnoise(fp * 0.34 + vec2f(SEED)) - 0.5) * 1.15 * px;
    let dEdge = d + rimNoise;
    let rimMask = 1.0 - smoothstep(r - 1.25 * px, r + 0.35 * px, dEdge);
    if (rimMask > 0.001) {
      var rimCol = P.line.rgb;
      if (lightBg) {
        let edge = smoothstep(r - 1.45 * px, r - 0.15 * px, d);
        rimCol = mix(rimCol, vec3f(0.14, 0.12, 0.10), 0.28 * edge);
        let paper = 0.94 + 0.06 * vnoise(fp * 1.1);
        col = mix(col, rimCol * paper, rimMask);
      } else {
        let dust = 0.78 + 0.22 * vnoise(fp * 1.15);
        col = mix(col, rimCol, rimMask * dust);
      }
    }
  }
  // 4. The hand-drawn inner line: the stroke coverage read a fraction of a pixel off (bilinear),
  // so the wobble survives a phone's 1x grid. Seams on pale materials on the dark board are
  // charcoal (decided per material, never per pixel, so no halo and no speckle).
  let qf = clamp(vec2f(g) + wander(fp) * px, vec2f(0.0), vec2f(size - vec2i(1)));
  let qi = vec2i(floor(qf));
  let q1 = min(qi + vec2i(1), size - vec2i(1));
  let f = qf - vec2f(qi);
  let c00 = textureLoad(cover, qi, 0).r;
  let c10 = textureLoad(cover, vec2i(q1.x, qi.y), 0).r;
  let c01 = textureLoad(cover, vec2i(qi.x, q1.y), 0).r;
  let c11 = textureLoad(cover, q1, 0).r;
  var ink = mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
  ink = ink * (0.72 + 0.28 * vnoise(fp / 21.0 + vec2f(SEED * 5.0)));
  let darkInk = c.x > 0.5 && fillSlot(c.y).w > 0.5;
  let inkCol = select(P.inner.rgb, vec3f(0.10, 0.085, 0.075), darkInk);
  return mix(col, inkCol, ink);
}

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let ss = i32(U.grid.z);
  let base = vec2i(pos.xy) * ss;
  var acc = vec3f(0.0);
  for (var sy = 0; sy < ss; sy++) {
    for (var sx = 0; sx < ss; sx++) { acc += shade(base + vec2i(sx, sy)); }
  }
  // Always opaque: the fills already sit over P.bg, so a fractional alpha would tint twice.
  return vec4f(acc / f32(ss * ss), 1.0);
}
`
