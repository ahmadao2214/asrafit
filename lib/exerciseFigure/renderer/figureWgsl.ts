/**
 * The runtime exercise figure, as WGSL.
 *
 * The character is the approved signed-distance figure (round cones and ellipsoids on the
 * recorded joints, smooth unions per body part, limb blends near each attachment, garments a
 * few millimetres proud of the skin, everything clipped at the floor). Nothing here restyles
 * it: every constant comes from the approved build script, and the packed block (rig) carries
 * every per-frame value.
 *
 * Passes:
 *   1 march    sphere-trace each object per pixel -> object id, material id, depth
 *   2 marks    contour (object, depth and material changes) as one-pixel marks
 *   3 cover    anti-aliased stroke coverage from the distance to the nearest mark
 *   4 compose  flat fills, strokes, the heavier outer contour, ground line, box filter
 */

import {
  BARBELL_AXIS,
  BARBELL_CENTRE,
  BARBELL_PARTS,
  BARBELL_PLATE_FROM,
  KETTLEBELL_BELL_Z,
  KETTLEBELL_HANDLE_FROM,
  N_CHAIN,
  N_FCONE,
  N_PRIM,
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
const CHAIN_CLEAR = 0.07;                         // reach 0.24 less the widest trunk radius (0.162), rounded down
const REG_SKIN = 0; const REG_TOP = 1; const REG_SHORTS = 2; const REG_SHOE = 3; const REG_SOLE = 4;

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
const BAR_C = ${vec3(BARBELL_CENTRE)};
const BAR_AX = ${vec3(BARBELL_AXIS)};

/// The prop to draw: 0 none. The kettlebell is a distance grid, drawn only when the grid is
/// bound; the barbell is three cylinders and needs none.
fn prop_kind() -> i32 {
  let k = i32(F.counts.w + 0.5);
  if (k == PROP_KETTLEBELL && U.prop_o.w > 0.5) { return k; }
  if (k == PROP_BARBELL) { return k; }
  return 0;
}

/// A cylinder of radius R from t0 to t1 along its axis, edges rounded by bev (build script).
fn sd_cyl(r: f32, t: f32, R: f32, t0: f32, t1: f32, bev: f32) -> f32 {
  let dr = r - (R - bev);
  let dt = abs(t - (t0 + t1) * 0.5) - ((t1 - t0) * 0.5 - bev);
  return length(max(vec2f(dr, dt), vec2f(0.0))) + min(max(dr, dt), 0.0) - bev;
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

fn prop_sdf(p: vec3f) -> f32 {
  let q = vec3f(dot(F.prop[0].xyz, p) + F.prop[0].w, dot(F.prop[1].xyz, p) + F.prop[1].w, dot(F.prop[2].xyz, p) + F.prop[2].w);
  if (prop_kind() == PROP_BARBELL) { return barbell_sdf(q); }
  let g = q / U.prop_n.w - U.prop_o.xyz;
  if (any(g < vec3f(0.0)) || any(g >= U.prop_n.xyz - vec3f(1.0))) { return 0.014; }
  let v = textureSampleLevel(prop_tex, prop_smp, (g + vec3f(0.5)) / U.prop_n.xyz, 0.0).r;
  return (v * 255.0 - 128.0) / 127.0 * 0.014;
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

fn f_armhole(x: vec3f, s: i32) -> f32 {
  let v = x - F.armhole[s].xyz;
  let q = vec3f(dot(v, F.rc0.xyz), dot(v, F.rc1.xyz), dot(v, F.rc2.xyz));
  return length(q / vec3f(0.090, 0.084, 0.120)) - 1.0;
}

fn f_hem(x: vec3f, s: i32) -> f32 {
  let p = F.hem[s * 2].xyz;
  let n = F.hem[s * 2 + 1].xyz;
  return dot(x - p, n) - ring_bow(x, p, n, 0.016);
}

/// Material of a surface point, from the nearest primitive's tag and the clothing fields.
fn classify(x: vec3f, tag: i32) -> i32 {
  if (tag >= 7) {                                   // calf, shoe, sole, tongue (left is odd)
    let s = (tag + 1) % 2;
    var r = REG_SKIN;
    if (tag >= 9 || dot(x - F.collar[s * 2].xyz, F.collar[s * 2 + 1].xyz) < 0.0) { r = REG_SHOE; }
    if (dot(x - F.sole[s * 2].xyz, F.sole[s * 2 + 1].xyz) - 0.024 < 0.0) { r = REG_SOLE; }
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
  if (tag >= 2) {                                   // chest, neck, shoulder
    if (f_waist(x) < 0.0) { return REG_SHORTS; }
    if (f_armhole(x, 0) < 0.0 || f_armhole(x, 1) < 0.0 || f_neck(x) < 0.0) { return REG_SKIN; }
    return REG_TOP;
  }
  return REG_SKIN;
}

/// The trunk: a hard union of the ellipsoids along the spine. \`list\` holds the ones this ray
/// can come near (see trace_body).
fn chain_dist(p: vec3f, list: ptr<function, array<i32, ${N_CHAIN}>>, cnt: i32) -> f32 {
  var d = 1.0;
  for (var k = 0; k < cnt; k++) {
    let e = (*list)[k];
    if (all(abs(p - F.chain[e].c.xyz) < vec3f(0.24))) {
      d = min(d, sd_ell(p, F.chain[e].c.xyz, F.chain[e].r.xyz, F.chain[e].m0.xyz, F.chain[e].m1.xyz, F.chain[e].m2.xyz));
    }
  }
  return d;
}

fn prim_dist(i: i32, p: vec3f, list: ptr<function, array<i32, ${N_CHAIN}>>, cnt: i32) -> f32 {
  let kind = i32(F.prims[i].info.x);
  var d = 1.0;
  if (kind == 0) {
    d = sd_roundcone(p, F.prims[i].p0.xyz, F.prims[i].p1.xyz, F.prims[i].p0.w, F.prims[i].p1.w);
  } else if (kind == 1) {
    d = sd_ell(p, F.prims[i].p0.xyz, F.prims[i].p1.xyz, F.prims[i].m0.xyz, F.prims[i].m1.xyz, F.prims[i].m2.xyz);
  } else {
    d = chain_dist(p, list, cnt);
  }
  let clip = i32(F.prims[i].lo.w);
  if (clip > 0) {
    let h = -dot(p - F.sole[(clip - 1) * 2].xyz, F.sole[(clip - 1) * 2 + 1].xyz);
    d = -smin(-d, -h, 0.002);
  }
  return d;
}

fn slab(o: vec3f, d: vec3f, lo: vec3f, hi: vec3f) -> vec2f {
  // A level camera's rays have no vertical component: keep the division finite (WGSL does not
  // promise infinities), which still puts that axis's slab at +-huge, as an exact zero would.
  let dd = select(d, vec3f(1e-12), abs(d) < vec3f(1e-12));
  let inv = 1.0 / dd;
  let t1 = (lo - o) * inv;
  let t2 = (hi - o) * inv;
  let a = min(t1, t2);
  let b = max(t1, t2);
  return vec2f(max(max(a.x, a.y), a.z), min(min(b.x, b.y), b.z));
}

/// Sphere-traces the body. Returns (depth toward the camera, material id); depth is -1e9
/// where the ray misses.
///
/// The body's field at a point is: per-part smooth union of the parts whose box holds the
/// point, limb blends near each attachment, garment thickness, the prop carved out at the
/// hands, and the floor clip. Each part only counts inside its own box (as in the build
/// script), so the ray first finds which boxes it crosses and where, skips the empty space
/// between them, and never steps past the entry of a box it has not reached yet.
fn trace_body(o: vec3f, d: vec3f) -> vec2f {
  var idx: array<i32, ${N_PRIM}>;
  var tn: array<f32, ${N_PRIM}>;
  var tf: array<f32, ${N_PRIM}>;
  let n = i32(F.counts.x);
  var m = 0;
  var t = 1e9;
  var tend = -1e9;
  var on_chain = false;
  for (var i = 0; i < n; i++) {
    let s = slab(o, d, F.prims[i].lo.xyz, F.prims[i].hi.xyz);
    if (s.y > max(s.x, 0.0)) {
      idx[m] = i; tn[m] = s.x; tf[m] = s.y; m++;
      t = min(t, s.x); tend = max(tend, s.y);
      if (F.prims[i].info.x > 1.5) { on_chain = true; }
    }
  }
  if (m == 0) { return vec2f(-1e9, -1.0); }
  // Trunk ellipsoids this ray comes within CHAIN_NEAR of. One further away cannot touch the
  // surface along this ray, nor any blend with it (the widest blend is 0.05 m).
  var list: array<i32, ${N_CHAIN}>;
  var cnt = 0;
  if (on_chain) {
    for (var e = 0; e < ${N_CHAIN}; e++) {
      let r = F.chain[e].r.xyz + vec3f(CHAIN_NEAR);
      let v = o - F.chain[e].c.xyz;
      let oq = vec3f(dot(v, F.chain[e].m0.xyz), dot(v, F.chain[e].m1.xyz), dot(v, F.chain[e].m2.xyz)) / r;
      let dq = vec3f(dot(d, F.chain[e].m0.xyz), dot(d, F.chain[e].m1.xyz), dot(d, F.chain[e].m2.xyz)) / r;
      let b = dot(oq, dq);
      if (dot(oq, oq) - b * b / dot(dq, dq) <= 1.0) { list[cnt] = e; cnt++; }
    }
  }
  t = max(t, 0.0);
  let has_prop = prop_kind() > 0;
  let max_it = i32(U.tune.y);
  for (var it = 0; it < max_it; it++) {
    if (t > tend) { break; }
    let p = o + d * t;
    var G = array<f32, 5>(1.0, 1.0, 1.0, 1.0, 1.0);
    var best = 1e9;
    var owner = -1;
    var inside = false;
    var nxt = 1e9;
    var bound = 1e9;
    for (var c = 0; c < m; c++) {
      if (tn[c] > t) { nxt = min(nxt, tn[c]); continue; }
      if (tf[c] < t) { continue; }
      inside = true;
      let i = idx[c];
      let dist = prim_dist(i, p, &list, cnt);
      // The trunk reads 1.0 (a flag, not a distance) where no ellipsoid is within its reach
      // box. The nearest one is then at least CHAIN_CLEAR away, which bounds the step.
      if (dist >= 1.0 && cnt > 0 && F.prims[i].info.x > 1.5) { bound = CHAIN_CLEAR; }
      let g = i32(F.prims[i].info.y);
      G[g] = smin(G[g], dist, F.prims[i].info.w);
      if (dist < best) { best = dist; owner = i; }
    }
    if (!inside) {                                 // empty space: jump to the next part's box
      if (nxt > 1e8) { break; }
      t = nxt + 1e-5;
      continue;
    }
    var D = G[0];
    for (var g = 1; g < 5; g++) {
      let a = F.attach[g - 1];
      let kk = 0.05 * clamp(1.0 - length(p - a.xyz) / a.w, 0.0, 1.0);
      D = smin(D, G[g], kk);
    }
    var tag = 0;
    if (owner >= 0) { tag = i32(F.prims[owner].info.z); }
    var margin = 0.0075;                           // a garment can sit this far proud of the skin
    if (abs(D) < 0.02) {
      let reg = classify(p, tag);
      if (reg == REG_TOP) { D -= 0.0035; } else if (reg == REG_SHORTS) { D -= 0.0075; }
      margin = 0.0;
    }
    if (has_prop) {
      for (var h = 0; h < 2; h++) {
        if (all(abs(p - F.hand[h].xyz) < vec3f(0.14))) { D = max(D, -(prop_sdf(p) - 0.0012)); }
      }
    }
    D = -smin(-D, p.z, 0.003);
    if (D < EPS) {
      let th = t + D;
      return vec2f(CAM_BACK - th, f32(classify(o + d * th, tag)));
    }
    let st = clamp((min(D, bound) - margin) * 0.85, U.tune.x, U.stroke.w);
    t += min(st, max(nxt - t + 1e-5, U.tune.x));
  }
  return vec2f(-1e9, -1.0);
}

fn finger_field(c0: i32, c1: i32, p: vec3f) -> f32 {
  var D = 1.0;
  for (var c = c0; c < c1; c++) {
    D = smin(D, sd_roundcone(p, F.fcones[c].a.xyz, F.fcones[c].b.xyz, F.fcones[c].a.w, F.fcones[c].b.w), F.fcones[c].info.x);
  }
  if (prop_kind() > 0) { D = max(D, -(prop_sdf(p) - 0.0012)); }
  return -smin(-D, p.z, 0.002);
}

fn trace_finger(c0: i32, c1: i32, o: vec3f, d: vec3f) -> f32 {
  var lo = vec3f(1e9);
  var hi = vec3f(-1e9);
  for (var c = c0; c < c1; c++) {
    let r = max(F.fcones[c].a.w, F.fcones[c].b.w) + F.fcones[c].info.x + 0.01;
    lo = min(lo, min(F.fcones[c].a.xyz, F.fcones[c].b.xyz) - vec3f(r));
    hi = max(hi, max(F.fcones[c].a.xyz, F.fcones[c].b.xyz) + vec3f(r));
  }
  lo -= vec3f(0.01); hi += vec3f(0.01); lo.z = -0.01;
  let s = slab(o, d, lo, hi);
  if (s.y <= max(s.x, 0.0)) { return -1e9; }
  var t = max(s.x, 0.0);
  for (var it = 0; it < 96; it++) {
    let D = finger_field(c0, c1, o + d * t);
    if (D < 0.0002) { return CAM_BACK - (t + D); }
    let st = clamp(D * 0.85, 0.0001, U.stroke.w);
    if (t + st >= s.y) { break; }
    t += st;
  }
  return -1e9;
}

fn head_field(p: vec3f) -> f32 {
  let v = p - F.head_c.xyz;
  let q = vec3f(dot(v, F.head0.xyz), dot(v, F.head1.xyz), dot(v, F.head2.xyz));
  let z = q.z / 0.15;
  let s = 1.0 + 0.10 * z;
  let x = q.x / (s * 0.116);
  let m = max(0.0, -z);
  let y = (q.y + 0.012 * m * m) / (s * 0.125);
  return (sqrt(x * x + y * y + z * z) - 1.0) * 0.105;
}

fn trace_head(o: vec3f, d: vec3f) -> f32 {
  let s = slab(o, d, F.head_c.xyz - vec3f(0.2), F.head_c.xyz + vec3f(0.2));
  if (s.y <= max(s.x, 0.0)) { return -1e9; }
  var t = max(s.x, 0.0);
  for (var it = 0; it < 96; it++) {
    let D = head_field(o + d * t);
    if (D < EPS) { return CAM_BACK - (t + D); }
    let st = clamp(D * 0.85, EPS * 0.5, U.stroke.w);
    if (t + st >= s.y) { break; }
    t += st;
  }
  return -1e9;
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

/// Returns (depth, material id): 10 = the loaded part (bell, plates), 11 = handle or bar.
fn trace_prop(o: vec3f, d: vec3f) -> vec2f {
  let m0 = F.prop[0].xyz; let m1 = F.prop[1].xyz; let m2 = F.prop[2].xyz;
  let oq = vec3f(dot(m0, o) + F.prop[0].w, dot(m1, o) + F.prop[1].w, dot(m2, o) + F.prop[2].w);
  let dq = vec3f(dot(m0, d), dot(m1, d), dot(m2, d));
  if (prop_kind() == PROP_BARBELL) {
    let tb = trace_barbell(oq, dq);
    if (tb > 1e8) { return vec2f(-1e9, -1.0); }
    var reg = 10.0;
    if (bar_rt(oq + dq * tb).x <= ${fl(BARBELL_PLATE_FROM)}) { reg = 11.0; }
    return vec2f(CAM_BACK - tb, reg);
  }
  let lo = U.prop_o.xyz * U.prop_n.w;
  let hi = (U.prop_o.xyz + U.prop_n.xyz - vec3f(1.0)) * U.prop_n.w;
  let s = slab(oq, dq, lo, hi);
  if (s.y <= max(s.x, 0.0)) { return vec2f(-1e9, -1.0); }
  var t = max(s.x, 0.0) + 1e-5;
  for (var it = 0; it < 96; it++) {
    let D = prop_sdf(o + d * t);
    if (D < EPS) {
      let q = oq + dq * (t + D);
      var reg = 10.0;
      if (length(q - vec3f(0.0, 0.0, ${KETTLEBELL_BELL_Z})) > ${KETTLEBELL_HANDLE_FROM}) { reg = 11.0; }
      return vec2f(CAM_BACK - (t + D), reg);
    }
    let st = clamp(D * 0.85, EPS * 0.5, U.stroke.w);
    if (t + st >= s.y) { break; }
    t += st;
  }
  return vec2f(-1e9, -1.0);
}

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let ppm = U.grid.x / F.cam_up.w;
  let u = (pos.x - U.grid.x * 0.5) / ppm + F.cam_right.w;
  let v = F.cam_dir.w - (pos.y - U.grid.y * 0.5) / ppm;
  let dirv = F.cam_dir.xyz;
  let o = u * F.cam_right.xyz + v * F.cam_up.xyz + dirv * CAM_BACK;
  let d = -dirv;

  var depth = -1e9;
  var oid = 0.0;
  var rid = -1.0;
  let b = trace_body(o, d);
  if (b.x > depth) { depth = b.x; oid = 1.0; rid = b.y; }
  // the build script's object order: thumb then the fused four fingers, left hand then right
  let f0 = trace_finger(12, 15, o, d);
  if (f0 > depth) { depth = f0; oid = 2.0; rid = 0.0; }
  let f1 = trace_finger(0, 12, o, d);
  if (f1 > depth) { depth = f1; oid = 3.0; rid = 0.0; }
  let f2 = trace_finger(27, 30, o, d);
  if (f2 > depth) { depth = f2; oid = 4.0; rid = 0.0; }
  let f3 = trace_finger(15, 27, o, d);
  if (f3 > depth) { depth = f3; oid = 5.0; rid = 0.0; }
  let h = trace_head(o, d);
  if (h > depth) { depth = h; oid = 6.0; rid = 0.0; }
  if (prop_kind() > 0) {
    let pr = trace_prop(o, d);
    if (pr.x > depth) { depth = pr.x; oid = 7.0; rid = pr.y; }
  }
  if (oid < 0.5) { depth = -9.0; }
  return vec4f(oid, rid, depth, 1.0);
}
`

export const MARKS_WGSL = /* wgsl */ `${COMMON}
@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var ids: texture_2d<f32>;

fn at(q: vec2i) -> vec4f { return textureLoad(ids, q, 0); }
fn ok(q: vec2i) -> bool { return q.x >= 0 && q.y >= 0 && q.x < i32(U.grid.x) && q.y < i32(U.grid.y); }
fn differs(a: vec4f, b: vec4f) -> bool { return (a.x != b.x || a.y != b.y) && (a.x > 0.5 || b.x > 0.5); }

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

export const COMPOSE_WGSL = /* wgsl */ `${COMMON}
@group(0) @binding(0) var<uniform> U: Params;
@group(0) @binding(1) var ids: texture_2d<f32>;
@group(0) @binding(2) var cover: texture_2d<f32>;
@group(0) @binding(3) var<uniform> F: Frame;

const BG = vec3f(0.96862745, 0.96078431, 0.94117647);       // #F7F5F0
const LINE = vec3f(0.10980392, 0.10980392, 0.10980392);     // #1C1C1C
const GROUND = vec3f(0.16470588, 0.16470588, 0.16470588);   // #2A2A2A

fn fill(rid: f32) -> vec3f {
  let r = i32(rid);
  if (r == 0) { return vec3f(0.92549020, 0.90980392, 0.88627451); }   // skin   #ECE8E2
  if (r == 1) { return vec3f(0.81176471, 0.80392157, 0.78823529); }   // top    #CFCDC9
  if (r == 2) { return vec3f(0.63921569, 0.63137255, 0.61568627); }   // shorts #A3A19D
  if (r == 3 || r == 10) { return vec3f(0.94117647, 0.47843137, 0.18039216); }  // shoe, bell #F07A2E
  if (r == 11) { return vec3f(0.43529412, 0.42352941, 0.41176471); }  // handle #6F6C69
  return vec3f(1.0);                                                  // sole, lace
}

fn shade(g: vec2i) -> vec3f {
  let size = vec2i(U.grid.xy);
  let px = U.grid.z * U.grid.w;                    // one 720-frame pixel, in grid pixels
  let c = textureLoad(ids, g, 0);
  let cov = textureLoad(cover, g, 0).r;
  var col = BG;
  // Ground line at the floor, as in the approved frames: a fixed span per exercise (what sits
  // near the floor over the whole loop), a slow wobble in height and weight, faded ends.
  // Everything here is in pixels of the 720-wide frame.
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
      col = mix(col, GROUND, clamp(hw + 0.5 - abs(y - yc), 0.0, 1.0) * ramp);
    }
  }
  if (c.x > 0.5) {
    col = fill(c.y);
  } else {
    let r = U.stroke.y;
    let p = i32(ceil(r));
    var outer = false;
    for (var dy = -p; dy <= p && !outer; dy++) {
      for (var dx = -p; dx <= p; dx++) {
        if (f32(dx * dx + dy * dy) > r * r + 1e-9) { continue; }
        let n = g + vec2i(dx, dy);
        if (n.x < 0 || n.y < 0 || n.x >= size.x || n.y >= size.y) { continue; }
        if (textureLoad(ids, n, 0).x > 0.5 || textureLoad(cover, n, 0).r > 0.5) { outer = true; break; }
      }
    }
    if (outer) { col = LINE; }
  }
  return mix(col, LINE, cov);
}

@fragment
fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let ss = i32(U.grid.z);
  let base = vec2i(pos.xy) * ss;
  var acc = vec3f(0.0);
  for (var sy = 0; sy < ss; sy++) {
    for (var sx = 0; sx < ss; sx++) { acc += shade(base + vec2i(sx, sy)); }
  }
  return vec4f(acc / f32(ss * ss), 1.0);
}
`
