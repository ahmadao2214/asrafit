/** Props made of flat faces and rings, for the figure's renderer (`ChalkScene`). Metres, z up. */
import { PROP_BONE } from '../exerciseFigure/chalk/shader'
import { VERTEX_BYTES, VERTEX_FLOATS } from '../exerciseFigure/chalk/sculpt'
import { add, cross, dot, len, mul, sub, unit, type Vec3 } from './space'

/** Position, material, normal, light. */
const FLOATS = 8

export class Mesh {
  readonly v: number[] = []
  readonly i: number[] = []
  get count() {
    return this.v.length / FLOATS
  }

  private vertex(p: Vec3, n: Vec3, material: number) {
    this.v.push(...p, material, ...n, 1)
  }

  /** One flat face. */
  poly(points: readonly Vec3[], material: number) {
    let n: Vec3 = [0, 0, 0]
    points.forEach((p, k) => {
      n = add(n, cross(sub(p, points[0]), sub(points[(k + 1) % points.length], points[0])))
    })
    n = unit(n)
    const start = this.count
    for (const p of points) this.vertex(p, n, material)
    for (let k = 1; k < points.length - 1; k++) this.i.push(start, start + k, start + k + 1)
    return this
  }

  /** A skin over rings that all have as many points, closed at both ends. */
  loft(rings: readonly (readonly Vec3[])[], material: number) {
    const around = rings[0].length
    const start = this.count
    const at = (ring: number, k: number) =>
      rings[Math.max(0, Math.min(rings.length - 1, ring))][(k + around) % around]
    rings.forEach((ring, r) => {
      const middle = mul(
        ring.reduce<Vec3>((sum, p) => add(sum, p), [0, 0, 0]),
        1 / around
      )
      ring.forEach((p, k) => {
        const n = unit(cross(sub(at(r, k + 1), at(r, k - 1)), sub(at(r + 1, k), at(r - 1, k))))
        const out = sub(p, middle)
        this.vertex(p, dot(n, out) < 0 && len(out) > 1e-5 ? mul(n, -1) : n, material)
      })
    })
    for (let r = 1; r < rings.length; r++) {
      for (let k = 0; k < around; k++) {
        const next = (k + 1) % around
        const a = start + (r - 1) * around
        const b = start + r * around
        this.i.push(a + k, a + next, b + next, a + k, b + next, b + k)
      }
    }
    this.poly(rings[0], material)
    this.poly(rings[rings.length - 1], material)
    return this
  }

  /** A round bar along a path. `r` can change from one end, 0, to the other, 1. */
  tube(path: readonly Vec3[], r: number | ((u: number) => number), material: number, sides = 8) {
    let x: Vec3 = [0, 0, 0]
    const rings = path.map((p, k) => {
      const d = unit(sub(path[Math.min(path.length - 1, k + 1)], path[Math.max(0, k - 1)]))
      if (!k) x = unit(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]))
      x = unit(sub(x, mul(d, dot(x, d))))
      const y = cross(d, x)
      const radius = typeof r === 'number' ? r : r(k / (path.length - 1))
      return Array.from({ length: sides }, (_, a) => {
        const angle = (a * 2 * Math.PI) / sides
        return add(p, add(mul(x, radius * Math.cos(angle)), mul(y, radius * Math.sin(angle))))
      })
    })
    return this.loft(rings, material)
  }

  /** A box with cut edges, by its middle and half its size. */
  box(middle: Vec3, [a, b, h]: Vec3, material: number, bevel: number) {
    const ring = (z: number, inset: number): Vec3[] => {
      const x = a - inset
      const y = b - inset
      const q = Math.min(bevel, x, y)
      const corners: [number, number][] = [
        [x, -y + q],
        [x, y - q],
        [x - q, y],
        [-x + q, y],
        [-x, y - q],
        [-x, -y + q],
        [-x + q, -y],
        [x - q, -y],
      ]
      return corners.map(([u, v]) => add(middle, [u, v, z]))
    }
    const rings = [ring(-h, bevel), ring(-h + bevel, 0), ring(h - bevel, 0), ring(h, bevel)]
    for (let r = 1; r < 4; r++) {
      for (let k = 0; k < 8; k++) {
        const next = (k + 1) % 8
        this.poly([rings[r - 1][k], rings[r - 1][next], rings[r][next], rings[r][k]], material)
      }
    }
    this.poly([...rings[0]].reverse(), material)
    this.poly(rings[3], material)
    return this
  }
}

/** A mesh, and the prop bone it hangs on, counting from 0. */
export interface Part {
  mesh: Mesh
  bone: number
}

/** Every part in one pair of buffers, as the renderer reads them. */
export function packParts(parts: readonly Part[]): { v: Float32Array; i: Uint16Array } {
  const vertices = parts.reduce((sum, { mesh }) => sum + mesh.count, 0)
  if (vertices > 65535) throw new Error('The props have too many corners')
  const v = new Float32Array(vertices * VERTEX_FLOATS)
  const bytes = new Uint8Array(v.buffer)
  // The GPU takes whole words, so the count is even. A corner past the last triangle draws nothing
  const corners = parts.reduce((sum, { mesh }) => sum + mesh.i.length, 0)
  const i = new Uint16Array(corners + (corners % 2))
  let at = 0
  let corner = 0
  for (const { mesh, bone } of parts) {
    const start = at
    for (let k = 0; k < mesh.count; k++, at++) {
      for (let q = 0; q < FLOATS; q++) v[at * VERTEX_FLOATS + q] = mesh.v[k * FLOATS + q]
      const joints = at * VERTEX_BYTES + 32
      bytes[joints] = bytes[joints + 1] = PROP_BONE + bone
    }
    for (const index of mesh.i) i[corner++] = start + index
  }
  return { v, i }
}
