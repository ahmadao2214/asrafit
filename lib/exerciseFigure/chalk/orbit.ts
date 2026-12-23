import { createFrameInputs, sampleMotion, type Motion } from '../motion'
import type { ClipConsts } from '../types'
import { BONE_CRANK } from './apparatus'
import { crankMatrix } from './crank'
import { meshesForClip } from './meshes'
import { VERTEX_BYTES, VERTEX_FLOATS } from './sculpt'

/** For a figure turned by the athlete or in the developer viewer. Project the whole loop so the camera stays still during a rep.
 * Joint radii cover the skin, toes and crown. Include all eight corners of each
 * piece of equipment, especially long bars that turn end-on in the teaching view. */
export function orbitBounds(motion: Motion, clip: ClipConsts) {
  const points: number[] = []
  const corners = new Map<number, number[]>()
  for (const { v } of meshesForClip(clip).slice(1)) {
    const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
    for (let offset = 0; offset < v.length; offset += VERTEX_FLOATS) {
      const id = bytes[(offset / VERTEX_FLOATS) * VERTEX_BYTES + 32]
      const limits = corners.get(id) ?? [
        Infinity,
        Infinity,
        Infinity,
        -Infinity,
        -Infinity,
        -Infinity,
      ]
      for (let axis = 0; axis < 3; axis++) {
        limits[axis] = Math.min(limits[axis], v[offset + axis])
        limits[axis + 3] = Math.max(limits[axis + 3], v[offset + axis])
      }
      corners.set(id, limits)
    }
  }
  const frame = createFrameInputs(motion)
  for (let i = 0; i < motion.loopFrames; i++) {
    sampleMotion(motion, i / clip.fps, frame)
    for (const [name, [x, y, z]] of Object.entries(frame.joints)) {
      points.push(x, y, z, name === 'head' ? 0.17 : name.includes('_0') ? 0.04 : 0.125)
    }
    for (const [id, bounds] of corners) {
      const matrix =
        id === 55
          ? frame.propM
          : id === 56
            ? frame.prop2M
            : id === BONE_CRANK
              ? crankMatrix(frame, clip)
              : clip.envM
      if (!matrix || (id === 57 && i > 0)) continue
      for (let k = 0; k < 8; k++) {
        const x = bounds[k & 1 ? 3 : 0],
          y = bounds[k & 2 ? 4 : 1],
          z = bounds[k & 4 ? 5 : 2]
        for (let row = 0; row < 3; row++) {
          const m = matrix[row]
          points.push(m[0] * x + m[1] * y + m[2] * z + m[3])
        }
        points.push(0)
      }
    }
  }
  return (cos: number, sin: number, slope: number, vertical: number) => {
    let left = Infinity,
      right = -Infinity,
      bottom = Infinity,
      top = -Infinity
    for (let i = 0; i < points.length; i += 4) {
      const x = points[i],
        y = points[i + 1],
        z = points[i + 2],
        r = points[i + 3]
      const u = x * cos + y * sin,
        v = (y * cos - x * sin) * slope + z * vertical
      left = Math.min(left, u - r)
      right = Math.max(right, u + r)
      bottom = Math.min(bottom, v - r)
      top = Math.max(top, v + r)
    }
    return {
      uc: (right + left) / 2,
      zc: (top + bottom) / 2,
      width: Math.max(right - left, (top - bottom) * clip.camera.aspect) / 0.94,
    }
  }
}
