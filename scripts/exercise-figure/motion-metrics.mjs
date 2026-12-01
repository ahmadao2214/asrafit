// Error metrics for a reconstructed clip against the recorded frames.
import {
  JOINT_ORDER,
  fingerJoints,
  norm,
  sub,
  rot3,
  trans3,
  rotAngle,
  normalize,
  dot,
} from './motion-codec.mjs'

const MM = 1000
const DEG = 180 / Math.PI
const HANDS = ['hand_l', 'hand_r', ...fingerJoints('l'), ...fingerJoints('r')]
const FEET = ['foot_l', 'ball_l', 'foot_r', 'ball_r']
/** A foot joint is planted on a frame when it moves under 0.5 mm to both neighbours. */
const PLANT_SPEED = 0.0005

export function plantedFrames(frames, joint) {
  const N = frames.length
  const out = []
  for (let n = 0; n < N; n++) {
    const p = frames[n].joints[joint]
    const a = frames[(n + N - 1) % N].joints[joint]
    const b = frames[(n + 1) % N].joints[joint]
    if (norm(sub(p, a)) < PLANT_SPEED && norm(sub(p, b)) < PLANT_SPEED) out.push(n)
  }
  return out
}

const angleBetween = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(normalize(a), normalize(b)))))

/** recon[n] has the FrameInputs shape (joints record, footUpL/R, headR, propM). */
export function measure(frames, recon) {
  let max = 0
  let sq = 0
  let count = 0
  let hands = 0
  let feet = 0
  let footUp = 0
  let head = 0
  let prop = 0
  let propRot = 0
  let grip = 0 // hand position in the prop's frame (hands on the handle)
  const planted = Object.fromEntries(FEET.map((j) => [j, new Set(plantedFrames(frames, j))]))
  frames.forEach((f, n) => {
    const r = recon[n]
    for (const j of JOINT_ORDER) {
      const e = norm(sub(r.joints[j], f.joints[j]))
      max = Math.max(max, e)
      sq += e * e
      count++
      if (HANDS.includes(j)) hands = Math.max(hands, e)
      if (FEET.includes(j) && planted[j].has(n)) feet = Math.max(feet, e)
    }
    footUp = Math.max(
      footUp,
      angleBetween(r.footUpL, f.footUpL),
      angleBetween(r.footUpR, f.footUpR)
    )
    head = Math.max(head, rotAngle(r.headR, f.headR))
    if (f.propM) {
      prop = Math.max(prop, norm(sub(trans3(r.propM), trans3(f.propM))))
      propRot = Math.max(propRot, rotAngle(rot3(r.propM), rot3(f.propM)))
      for (const h of ['hand_l', 'hand_r']) {
        const local = (M, p) => {
          const d = sub(p, trans3(M))
          const R = rot3(M)
          return [0, 1, 2].map((c) => R[0][c] * d[0] + R[1][c] * d[1] + R[2][c] * d[2])
        }
        grip = Math.max(grip, norm(sub(local(r.propM, r.joints[h]), local(f.propM, f.joints[h]))))
      }
    }
  })
  return {
    maxMm: max * MM,
    rmsMm: Math.sqrt(sq / count) * MM,
    feetMm: feet * MM,
    handsMm: hands * MM,
    footUpDeg: footUp * DEG,
    headDeg: head * DEG,
    propMm: prop * MM,
    propDeg: propRot * DEG,
    gripMm: grip * MM,
  }
}
