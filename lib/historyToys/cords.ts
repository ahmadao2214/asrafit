import { UNSEEN, VERTEX_FLOATS, type Color, type Mesh } from './shape'
import type { Stage } from './stage'
import type { Mat4, Vec3 } from './space'

/** Corners round each end of a cord. */
const SIDES = 4
const CORD_FLOATS = SIDES * 2 * VERTEX_FLOATS
const CORD_INDICES = SIDES * 6

/**
 * Nets, webs, laces: straight cords in one flat colour. Hundreds move every frame, so they are
 * written straight into numbers and never become a `Shape`. Add them again each frame, then draw.
 */
export class Cords {
  private mesh: Mesh = { vertices: new Float32Array(0), indices: new Uint32Array(0), version: 0 }
  private count = 0
  private room = 0
  private corners = new Float32Array(0)

  constructor(private readonly stage: Stage) {}

  add([ax, ay, az]: Vec3, [bx, by, bz]: Vec3, radius: number) {
    if (this.count === this.room) this.grow()
    let dx = bx - ax
    let dy = by - ay
    let dz = bz - az
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
    dx /= length
    dy /= length
    dz /= length
    // Two directions across the cord, square to it and to each other
    const steep = Math.abs(dy) > 0.95
    let sx = steep ? 0 : dy * 0.01 - dz
    let sy = steep ? dz : -dx * 0.01
    let sz = steep ? -dy : dx
    const side = radius / (Math.sqrt(sx * sx + sy * sy + sz * sz) || 1)
    sx *= side
    sy *= side
    sz *= side
    const ux = dy * sz - dz * sy
    const uy = dz * sx - dx * sz
    const uz = dx * sy - dy * sx
    const { corners } = this
    let k = this.count++ * CORD_FLOATS
    for (let end = 0; end < 2; end++) {
      const x = end ? bx : ax
      const y = end ? by : ay
      const z = end ? bz : az
      for (let i = 0; i < SIDES; i++) {
        // Round the cord a quarter at a time: across, up, back, down
        const s = i === 0 ? 1 : i === 2 ? -1 : 0
        const u = i === 1 ? 1 : i === 3 ? -1 : 0
        corners[k] = x + sx * s + ux * u
        corners[k + 1] = y + sy * s + uy * u
        corners[k + 2] = z + sz * s + uz * u
        k += VERTEX_FLOATS
      }
    }
    return this
  }

  /** Cords from each point to the next. */
  path(points: Vec3[], radius: number) {
    for (let i = 1; i < points.length; i++) this.add(points[i - 1], points[i], radius)
    return this
  }

  /** Draws what was added since the last time, or the same again. */
  draw(move?: Mat4, alpha = 0.9, color: Color = this.stage.thread) {
    if (this.count) this.bake()
    if (this.mesh.indices.length) this.stage.draw(this.mesh, move, { flat: color, edge: 0, alpha })
  }

  private grow() {
    this.room = Math.max(32, this.room * 2)
    const bigger = new Float32Array(this.room * CORD_FLOATS)
    bigger.set(this.corners)
    this.corners = bigger
  }

  private bake() {
    const { mesh, count } = this
    if (mesh.vertices.length !== count * CORD_FLOATS) {
      mesh.vertices = new Float32Array(count * CORD_FLOATS)
      mesh.indices = new Uint32Array(count * CORD_INDICES)
      let k = 0
      for (let cord = 0; cord < count; cord++) {
        const near = cord * SIDES * 2
        const far = near + SIDES
        for (let i = 0; i < SIDES; i++) {
          const next = (i + 1) % SIDES
          for (const corner of [near + i, near + next, far + i, far + i, near + next, far + next])
            mesh.indices[k++] = corner
        }
      }
    }
    this.count = 0
    const corners = this.corners.subarray(0, count * CORD_FLOATS)
    const { vertices } = mesh
    if (mesh.version && corners.every((value, i) => Math.abs(value - vertices[i]) <= UNSEEN)) return
    vertices.set(corners)
    mesh.version++
  }
}
