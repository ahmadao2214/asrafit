import {
  add,
  apply,
  applyDirection,
  cross,
  dot,
  identity,
  lengthOf,
  mul,
  sub,
  unit,
  type Mat4,
  type Vec3,
} from './space'

/** Position, normal, outline direction and colour: three floats each. */
export const VERTEX_FLOATS = 12

export type Color = Vec3

/** A corner that moves less than this, in metres, hasn't moved: nobody could see it. */
export const UNSEEN = 1e-5

/** What the GPU gets. A shape rebuilt while it moves keeps its mesh, and `version` goes up. */
export interface Mesh {
  vertices: Float32Array
  indices: Uint32Array
  version: number
}

/** A colour, or one for each step along or round the shape. */
type Along<T> = T | ((step: number) => T)
const pick = <T extends Vec3 | number>(value: Along<T>, step: number): T =>
  typeof value === 'function' ? value(step) : value

/** A shape under construction: corners, and three of them to a triangle, counter-clockwise from outside. */
export class Shape {
  positions: Vec3[] = []
  normals: Vec3[] = []
  colors: Color[] = []
  indices: number[] = []
  /**
   * Which way the outline grows at each corner. Null works it out from the normals, which is
   * right for a solid but too slow to do again every frame.
   */
  outline: Vec3[] | null = null

  /** Adds a corner and says which one it is. */
  vertex(position: Vec3, normal: Vec3, color: Color): number {
    this.positions.push(position)
    this.normals.push(normal)
    this.colors.push(color)
    return this.positions.length - 1
  }

  /** Two triangles for each cell of a grid of corners, `columns` to a row, from `base`. */
  private grid(base: number, rows: number, columns: number) {
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        const a = base + j * (columns + 1) + i
        const b = a + columns + 1
        this.indices.push(a, a + 1, b, b, a + 1, b + 1)
      }
  }

  /**
   * Turned on z from a profile of [radius, height], bottom to top. Each step of the profile
   * keeps its own edge unless the bend is gentle.
   */
  lathe(profile: [number, number][], color: Along<Color>, m: Mat4 = identity(), sides = 40) {
    const facing = profile.slice(1).map(([r, z], i): [number, number] => {
      const dr = r - profile[i][0]
      const dz = z - profile[i][1]
      const length = Math.hypot(dr, dz) || 1
      return [dz / length, -dr / length]
    })
    const gentle = (i: number, j: number) =>
      facing[j] && facing[i][0] * facing[j][0] + facing[i][1] * facing[j][1] > 0.72
    facing.forEach((face, i) => {
      const base = this.positions.length
      for (const end of [0, 1]) {
        const next = i + (end ? 1 : -1)
        const [nr, nz] = gentle(i, next)
          ? [face[0] + facing[next][0], face[1] + facing[next][1]]
          : face
        const [r, z] = profile[i + end]
        for (let k = 0; k <= sides; k++) {
          const angle = (k / sides) * Math.PI * 2
          const c = Math.cos(angle)
          const s = Math.sin(angle)
          this.vertex(
            apply(m, [r * c, r * s, z]),
            applyDirection(m, [nr * c, nr * s, nz]),
            pick(color, i)
          )
        }
      }
      this.grid(base, 1, sides)
    })
    return this
  }

  /** A round bar through the points, with flat ends unless it is `closed` into a ring. */
  tube(
    points: Vec3[],
    radius: Along<number>,
    color: Along<Color>,
    closed = false,
    sides = 14
  ): this {
    const count = points.length
    const base = this.positions.length
    const round: number[] = []
    for (let k = 0; k <= sides; k++) {
      const angle = (k / sides) * Math.PI * 2
      round.push(Math.cos(angle), Math.sin(angle))
    }
    let side: Vec3 = [0, 1, 0]
    for (let i = 0; i < count; i++) {
      const before = points[closed ? (i - 1 + count) % count : Math.max(0, i - 1)]
      const after = points[closed ? (i + 1) % count : Math.min(count - 1, i + 1)]
      const along = unit(sub(after, before))
      let x = sub(side, mul(along, dot(side, along)))
      if (lengthOf(x) < 0.05) x = cross(along, [1, 0, 0])
      x = unit(x)
      side = x
      const y = cross(along, x)
      const r = pick(radius, i)
      const c = pick(color, i)
      const [px, py, pz] = points[i]
      // Written out by the number: ropes and steam are rebuilt every frame
      for (let k = 0; k <= sides; k++) {
        const cos = round[k * 2]
        const sin = round[k * 2 + 1]
        const ox = x[0] * cos + y[0] * sin
        const oy = x[1] * cos + y[1] * sin
        const oz = x[2] * cos + y[2] * sin
        this.vertex([px + ox * r, py + oy * r, pz + oz * r], [ox, oy, oz], c)
      }
    }
    const ring = sides + 1
    for (let i = 0; i < (closed ? count : count - 1); i++)
      for (let k = 0; k < sides; k++) {
        const a = base + i * ring + k
        const b = base + ((i + 1) % count) * ring + k
        this.indices.push(a, a + 1, b, b, a + 1, b + 1)
      }
    if (closed) return this
    for (const end of [0, count - 1]) {
      const facing = unit(sub(points[end], points[end ? count - 2 : 1]))
      const c = pick(color, end)
      const middle = this.vertex(points[end], facing, c)
      const rim = this.positions.length
      for (let k = 0; k <= sides; k++) this.vertex(this.positions[base + end * ring + k], facing, c)
      for (let k = 0; k < sides; k++) {
        if (end) this.indices.push(middle, rim + k, rim + k + 1)
        else this.indices.push(middle, rim + k + 1, rim + k)
      }
    }
    return this
  }

  /** A box from its middle and half its sizes, with a bevel along each edge. */
  box(
    middle: Vec3,
    half: Vec3,
    color: Color,
    m: Mat4 = identity(),
    bevel = Math.min(...half) * 0.25
  ) {
    const face = (out: Vec3, a: Vec3, b: Vec3) => {
      const normal = applyDirection(m, cross(a, b))
      const [p, q, r, s] = (
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ] as const
      ).map(([i, j]) =>
        this.vertex(apply(m, add(middle, add(out, add(mul(a, i), mul(b, j))))), normal, color)
      )
      this.indices.push(p, q, r, p, r, s)
    }
    const axes: Vec3[] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]
    for (let i = 0; i < 3; i++)
      for (const s of [1, -1]) {
        const j = (i + 1) % 3
        const k = (i + 2) % 3
        face(
          mul(axes[i], half[i] * s),
          mul(axes[j], (half[j] - bevel) * s),
          mul(axes[k], half[k] - bevel)
        )
        for (const t of [1, -1]) {
          const out = add(mul(axes[i], s), mul(axes[j], t))
          const edge = add(
            mul(axes[i], (half[i] - bevel / 2) * s),
            mul(axes[j], (half[j] - bevel / 2) * t)
          )
          let along = mul(axes[k], half[k] - bevel)
          const over = mul(sub(mul(axes[i], s), mul(axes[j], t)), bevel / 2)
          if (dot(cross(along, over), out) < 0) along = mul(along, -1)
          face(edge, along, over)
        }
      }
    return this
  }

  ball(
    radius: number,
    color: Color | ((direction: Vec3) => Color),
    m: Mat4 = identity(),
    squash = 1
  ) {
    const around = 28
    const up = around / 2
    const base = this.positions.length
    for (let i = 0; i <= up; i++)
      for (let k = 0; k <= around; k++) {
        const a = (i / up) * Math.PI
        const b = (k / around) * Math.PI * 2
        const d: Vec3 = [Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), -Math.cos(a)]
        this.vertex(
          apply(m, [d[0] * radius, d[1] * radius, d[2] * radius * squash]),
          applyDirection(m, d),
          typeof color === 'function' ? color(d) : color
        )
      }
    this.grid(base, up, around)
    return this
  }

  /** Corners at the same place share one outline direction, so a hard edge doesn't split it. */
  private weldedOutline(): Vec3[] {
    const places = new Map<number, number[]>()
    const sums: Vec3[] = []
    const place = this.positions.map(([x, y, z], i) => {
      const at = [Math.round(x * 2e4), Math.round(y * 2e4), Math.round(z * 2e4)] as const
      const key = (at[0] * 73856093) ^ (at[1] * 19349663) ^ (at[2] * 83492791)
      // Different places can share a key, so each entry is four numbers: the place and its sum
      const found = places.get(key) ?? []
      if (!found.length) places.set(key, found)
      let sum = -1
      for (let k = 0; k < found.length; k += 4)
        if (found[k] === at[0] && found[k + 1] === at[1] && found[k + 2] === at[2])
          sum = found[k + 3]
      if (sum < 0) {
        sum = sums.push([0, 0, 0]) - 1
        found.push(at[0], at[1], at[2], sum)
      }
      const n = this.normals[i]
      sums[sum][0] += n[0]
      sums[sum][1] += n[1]
      sums[sum][2] += n[2]
      return sum
    })
    const directions = sums.map(unit)
    return place.map((sum) => directions[sum])
  }

  /** The shape as numbers for the GPU, into `mesh` when it already has one. */
  mesh(mesh: Mesh = { vertices: new Float32Array(0), indices: new Uint32Array(0), version: 0 }) {
    const size = this.positions.length * VERTEX_FLOATS
    const sameSize = mesh.vertices.length === size && mesh.indices.length === this.indices.length
    const vertices = sameSize ? mesh.vertices : new Float32Array(size)
    const outline = this.outline ?? this.weldedOutline()
    const differs = (list: Vec3[], offset: number) =>
      list.some((part, i) => {
        const k = i * VERTEX_FLOATS + offset
        return (
          Math.abs(vertices[k] - part[0]) > UNSEEN ||
          Math.abs(vertices[k + 1] - part[1]) > UNSEEN ||
          Math.abs(vertices[k + 2] - part[2]) > UNSEEN
        )
      })
    // Rebuilt just as it was: the GPU has it already, and the scene can come to rest
    if (sameSize && !differs(this.positions, 0) && !differs(this.colors, 9)) return mesh
    const write = (list: Vec3[], offset: number) => {
      for (let i = 0, k = offset; i < list.length; i++, k += VERTEX_FLOATS) {
        const part = list[i]
        vertices[k] = part[0]
        vertices[k + 1] = part[1]
        vertices[k + 2] = part[2]
      }
    }
    write(this.positions, 0)
    write(this.normals, 3)
    write(outline, 6)
    write(this.colors, 9)
    mesh.vertices = vertices
    if (sameSize) mesh.indices.set(this.indices)
    else mesh.indices = new Uint32Array(this.indices)
    mesh.version++
    return mesh
  }
}

/** A shape rebuilt every frame that gives its own outline directions. */
export const movingShape = () => {
  const shape = new Shape()
  shape.outline = []
  return shape
}

/** For a rounded shape rebuilt every frame: the outline follows its surface. */
export const outlineByNormals = (shape: Shape) => {
  shape.outline = shape.normals
  return shape
}
