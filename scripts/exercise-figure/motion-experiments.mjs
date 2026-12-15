// The rejected encodings, kept so the experiment table in
// docs/exercise-figure/motion-format.md can be reproduced. Each returns
// { bytes: number, recon } where recon[n] has the FrameInputs shape. Sizes count the
// same header (57 bytes + clip name) as the shipped format and every bit of per-clip data.
//
//   a  quantised positions, every frame (fixed width per channel)
//   a2 quantised positions, every frame, delta + Rice coded
//   b  quantised positions, B-spline keyframes
//   c  root position + local bone rotations (rotation vectors), constant bone lengths,
//      B-spline keyframes, plain forward kinematics
// The shipped format (d) is encodeMotion() in motion-codec.mjs.

import {
  BitWriter,
  HEADER_BYTES,
  JOINT_ORDER,
  PARENT,
  LEN_EXP,
  LEN_EG_K,
  add,
  choosePole,
  evalCurve,
  expMap,
  fitChannel,
  logMap,
  mm,
  mtv,
  mv,
  norm,
  normalize,
  orthonormalize,
  poleBasis,
  rot3,
  scale,
  stereoDecode,
  stereoEncode,
  sub,
  toM4,
  writeChannel,
  zigzag,
  cross,
  dot,
} from './motion-codec.mjs'

/** Every channel of a clip as raw series, for the position-based encodings. */
function positionChannels(frames) {
  const out = []
  for (const j of JOINT_ORDER)
    for (let c = 0; c < 3; c++) out.push({ kind: 'pos', series: frames.map((f) => f.joints[j][c]) })
  for (const k of ['footUpL', 'footUpR'])
    for (let c = 0; c < 3; c++) out.push({ kind: 'unit', series: frames.map((f) => f[k][c]) })
  const head = frames.map((f) => logMap(orthonormalize(f.headR)))
  for (let c = 0; c < 3; c++) out.push({ kind: 'rot', series: head.map((v) => v[c]) })
  if (frames[0].propM) {
    for (let c = 0; c < 3; c++) out.push({ kind: 'pos', series: frames.map((f) => f.propM[c][3]) })
    const pr = frames.map((f) => logMap(orthonormalize(rot3(f.propM))))
    for (let c = 0; c < 3; c++) out.push({ kind: 'rot', series: pr.map((v) => v[c]) })
  }
  return out
}

function rebuildFromPositionChannels(frames, values) {
  // values[ch][n] in the order of positionChannels
  let i = 0
  const joints = {}
  for (const j of JOINT_ORDER) joints[j] = [values[i++], values[i++], values[i++]]
  const fu = {}
  for (const k of ['footUpL', 'footUpR']) fu[k] = [values[i++], values[i++], values[i++]]
  const head = [values[i++], values[i++], values[i++]]
  let prop = null
  if (frames[0].propM)
    prop = {
      t: [values[i++], values[i++], values[i++]],
      r: [values[i++], values[i++], values[i++]],
    }
  return frames.map((_, n) => ({
    joints: Object.fromEntries(JOINT_ORDER.map((j) => [j, joints[j].map((s) => s[n])])),
    footUpL: normalize(fu.footUpL.map((s) => s[n])),
    footUpR: normalize(fu.footUpR.map((s) => s[n])),
    headR: expMap(head.map((s) => s[n])),
    propM: prop
      ? toM4(
          expMap(prop.r.map((s) => s[n])),
          prop.t.map((s) => s[n])
        )
      : null,
  }))
}

/** Per-channel tolerance for a position budget `tol` (m). */
const chTol = (kind, tol) => (kind === 'pos' ? tol / Math.sqrt(3) : tol / 0.3 / Math.sqrt(3))

/** a / a2: every frame. */
export function encodeEveryFrame(clip, tol, { rice = false } = {}) {
  const { frames } = clip
  const chans = positionChannels(frames)
  const bw = new BitWriter()
  const values = chans.map(({ kind, series }) => {
    // per-component rounding error <= q/2 <= tol / sqrt 3
    const exp = Math.ceil(-Math.log2(2 * chTol(kind, tol) * 0.999))
    const q = 2 ** -exp
    const ints = series.map((v) => Math.round(v / q))
    bw.bits(exp + 8, 5)
    if (rice) {
      // delta + Rice, same body coder as the shipped channels
      bw.bits(ints.length - 1, 8)
      writeChannel(bw, { ints, exp })
    } else {
      const lo = Math.min(...ints)
      const width = Math.ceil(Math.log2(Math.max(...ints) - lo + 1))
      bw.se(lo)
      bw.bits(width, 5)
      for (const k of ints) bw.bits(k - lo, width)
    }
    return ints.map((k) => k * q)
  })
  return {
    bytes: HEADER_BYTES + 1 + clip.name.length + bw.finish().length,
    recon: rebuildFromPositionChannels(frames, values),
  }
}

/** b: positions, B-spline keyframes. */
export function encodePositionKeys(clip, tol) {
  const { frames } = clip
  const N = frames.length
  const bw = new BitWriter()
  const values = positionChannels(frames).map(({ kind, series }) => {
    const ch = fitChannel(series, chTol(kind, tol))
    writeChannel(bw, ch)
    return Array.from({ length: N }, (_, n) => evalCurve(ch.ctrl, N, n))
  })
  return {
    bytes: HEADER_BYTES + 1 + clip.name.length + bw.finish().length,
    recon: rebuildFromPositionChannels(frames, values),
  }
}

/** Minimal rotation taking unit a to unit b. */
function swing(a, b) {
  const ax = cross(a, b)
  const s = norm(ax)
  const c = dot(a, b)
  if (s < 1e-12) return expMap([0, 0, 0])
  return expMap(scale(ax, Math.atan2(s, c) / s))
}

/**
 * c: root position + local rotation per bone (rotation vector, 3 channels), constant
 * bone lengths, open-loop forward kinematics. The rest pose (frame 0 directions and
 * lengths) is stored per clip. Extras as in b.
 */
export function encodeLocalRotations(clip, tol) {
  const { frames } = clip
  const N = frames.length
  const bw = new BitWriter()
  const LQ = 2 ** -LEN_EXP
  const fit = (series, t) => {
    const ch = fitChannel(series, t)
    writeChannel(bw, ch)
    return Array.from({ length: N }, (_, n) => evalCurve(ch.ctrl, N, n))
  }
  // root
  const root = [0, 1, 2].map((c) =>
    fit(
      frames.map((f) => f.joints.pelvis[c]),
      tol / Math.sqrt(3)
    )
  )
  const joints = { pelvis: frames.map((_, n) => [root[0][n], root[1][n], root[2][n]]) }
  const W = { pelvis: frames.map(() => expMap([0, 0, 0])) } // world rotation of the bone ending at each joint
  // downstream lever of each bone: longest path to a descendant leaf
  const lever = {}
  for (const j of [...JOINT_ORDER].reverse()) {
    const kids = JOINT_ORDER.filter((k) => PARENT[k] === j)
    lever[j] = Math.max(
      0,
      ...kids.map((k) => norm(sub(frames[0].joints[k], frames[0].joints[j])) + lever[k])
    )
  }
  for (const j of JOINT_ORDER) {
    const p = PARENT[j]
    if (!p) continue
    const L = frames.reduce((s, f) => s + norm(sub(f.joints[j], f.joints[p])), 0) / N
    const Lk = Math.round(L / LQ)
    bw.ueK(Lk, LEN_EG_K)
    const Lq = Lk * LQ
    // rest direction = frame 0 world direction, stored as pole + 2 x 16-bit stereographic
    const d0 = normalize(sub(frames[0].joints[j], frames[0].joints[p]))
    const pole = choosePole([d0])
    bw.bits(pole, 5)
    const b = poleBasis(pole)
    const st = stereoEncode(d0, b).map((v) => Math.round(v * 2 ** 15))
    st.forEach((k) => bw.bits(zigzag(k), 17))
    const rest = stereoDecode(st[0] / 2 ** 15, st[1] / 2 ** 15, b)
    // local rotation: swing from the rest direction to the current one, in the parent frame
    const Wp = W[p]
    const vs = frames.map((f, n) =>
      logMap(swing(rest, normalize(mtv(Wp[n], sub(f.joints[j], f.joints[p])))))
    )
    const rt = tol / Math.max(Lq + lever[j], 0.05) / Math.sqrt(3) / 4
    const dec = [0, 1, 2].map((c) =>
      fit(
        vs.map((v) => v[c]),
        rt
      )
    )
    W[j] = frames.map((_, n) => mm(Wp[n], expMap([dec[0][n], dec[1][n], dec[2][n]])))
    joints[j] = frames.map((_, n) => add(joints[p][n], scale(mv(W[j][n], rest), Lq)))
  }
  // extras: same tracks as b
  const extraChans = positionChannels(frames).slice(JOINT_ORDER.length * 3)
  const ev = extraChans.map(({ kind, series }) => fit(series, chTol(kind, tol)))
  let i = 0
  const fu = { footUpL: [ev[i++], ev[i++], ev[i++]], footUpR: [ev[i++], ev[i++], ev[i++]] }
  const head = [ev[i++], ev[i++], ev[i++]]
  const prop = frames[0].propM
    ? { t: [ev[i++], ev[i++], ev[i++]], r: [ev[i++], ev[i++], ev[i++]] }
    : null
  const recon = frames.map((_, n) => ({
    joints: Object.fromEntries(JOINT_ORDER.map((j) => [j, joints[j][n]])),
    footUpL: normalize(fu.footUpL.map((s) => s[n])),
    footUpR: normalize(fu.footUpR.map((s) => s[n])),
    headR: expMap(head.map((s) => s[n])),
    propM: prop
      ? toM4(
          expMap(prop.r.map((s) => s[n])),
          prop.t.map((s) => s[n])
        )
      : null,
  }))
  return { bytes: HEADER_BYTES + 1 + clip.name.length + bw.finish().length, recon }
}
