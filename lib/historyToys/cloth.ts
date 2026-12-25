import { VERTEX_FLOATS, type Color, type Mesh } from './shape'
import { clamp, type Vec3 } from './space'

/** A bar cloth can lie over. */
export interface Rod {
  from: Vec3
  to: Vec3
  radius: number
}

/** Something flat cloth can lie on, whose top may be moving. */
export interface Deck {
  minX: number
  maxX: number
  halfWidth: number
  height: number
}

export interface ClothCut {
  /** Cells across and down, and the size of one, metres. */
  across: number
  down: number
  cell: number
  /** Whether the cloth is there. `u` and `v` go from 0 to 1 across and down. */
  has: (u: number, v: number) => boolean
  color: (u: number, v: number) => Color
  /** Where it hangs before it settles, from metres off its middle. */
  hangs: (across: number, down: number) => Vec3
  /** What holds it up. */
  pinned: (u: number, v: number) => boolean
}

/** Passes over the threads for each step. More is stiffer. */
const PASSES = 9
/** How much of its speed a thread keeps each step. */
const KEEPS = 0.988
/** The furthest one step may go. */
const LONGEST_MOVE = 0.05
const GRAVITY = 9.8
/** Half the thickness. */
const HALF_THICK = 0.005
const FLOOR = 0.012
/** Steps with next to no movement before cloth is taken as lying still. */
const STILL_STEPS = 30

/**
 * A piece of cloth: points on a grid held together by threads. Each step moves every point on,
 * then pulls the threads back to length a few times (position-based dynamics). Flat arrays of
 * numbers, because this is the heaviest thing any scene does and phones run it without a JIT.
 */
export class Cloth {
  readonly points: Float32Array
  /** Where the points were a step ago: the difference is their speed. */
  private readonly before: Float32Array
  /** Pairs of points, and how far apart they belong. */
  private readonly threads: Uint16Array
  private readonly lengths: Float32Array
  /** Four corners for each cell. */
  private readonly cells: Uint16Array
  private readonly places: [number, number][] = []
  private readonly colors: Color[]
  private pins: number[] = []
  private held = -1
  private goal: Vec3 = [0, 0, 0]
  private still = 0
  private onDeck = false
  private moved = true
  private mesh?: Mesh
  /** Seconds since it was hung up. */
  age = 0

  constructor(
    private readonly cut: ClothCut,
    private readonly rods: Rod[],
    private readonly deck: Deck
  ) {
    const { across, down, cell, has } = cut
    const cellAt = (i: number, j: number) =>
      i >= 0 && j >= 0 && i < across && j < down && has((i + 0.5) / across, (j + 0.5) / down)
    const ids = new Map<number, number>()
    const idAt = (i: number, j: number) => (i > across ? undefined : ids.get(j * (across + 1) + i))
    for (let j = 0; j <= down; j++)
      for (let i = 0; i <= across; i++) {
        if (!(cellAt(i - 1, j - 1) || cellAt(i, j - 1) || cellAt(i - 1, j) || cellAt(i, j)))
          continue
        ids.set(j * (across + 1) + i, this.places.length)
        this.places.push([i / across, j / down])
      }
    const threads: number[] = []
    const lengths: number[] = []
    const cells: number[] = []
    const tie = (a: number | undefined, b: number | undefined, length: number) => {
      if (a === undefined || b === undefined) return
      threads.push(a, b)
      lengths.push(length)
    }
    for (let j = 0; j <= down; j++)
      for (let i = 0; i <= across; i++) {
        const here = idAt(i, j)
        const right = idAt(i + 1, j)
        const below = idAt(i, j + 1)
        const corner = idAt(i + 1, j + 1)
        tie(here, right, cell)
        tie(here, below, cell)
        tie(here, corner, cell * Math.SQRT2)
        tie(right, below, cell * Math.SQRT2)
        // Two cells long, so it folds in curves
        tie(here, idAt(i + 2, j), cell * 2)
        tie(here, idAt(i, j + 2), cell * 2)
        if (cellAt(i, j)) cells.push(here!, right!, corner!, below!)
      }
    this.points = new Float32Array(this.places.length * 3)
    this.before = new Float32Array(this.places.length * 3)
    this.threads = new Uint16Array(threads)
    this.lengths = new Float32Array(lengths)
    this.cells = new Uint16Array(cells)
    this.colors = this.places.map(([u, v]) => cut.color(u, v))
    this.hang()
  }

  private hangingAt(i: number): Vec3 {
    const { across, down, cell, hangs } = this.cut
    const [u, v] = this.places[i]
    return hangs((u - 0.5) * across * cell, (v - 0.5) * down * cell)
  }

  /** Puts it back over its bar, where it falls into place. */
  hang() {
    this.age = 0
    this.still = 0
    this.moved = true
    this.pins = this.places.flatMap(([u, v], i) => (this.cut.pinned(u, v) ? [i] : []))
    this.places.forEach(([u, v], i) => {
      const [x, y, z] = this.hangingAt(i)
      // Not quite flat, or it would fold evenly
      this.points.set([x, y, z + Math.sin(u * 9 + v * 5) * 0.006], i * 3)
    })
    this.before.set(this.points)
  }

  /** Takes a shape it settled into earlier, and lies still in it. */
  settleAs(points: ArrayLike<number>) {
    this.points.set(points)
    this.before.set(this.points)
    this.age = 1
    this.still = STILL_STEPS + 1
    this.moved = true
  }

  /** The point nearest a finger, by the distance `from` gives. */
  nearest(from: (p: Vec3) => number) {
    let index = -1
    let distance = Infinity
    for (let i = 0; i < this.places.length; i++) {
      const d = from(this.pointAt(i))
      if (d >= distance) continue
      distance = d
      index = i
    }
    return { index, distance }
  }

  pointAt(i: number): Vec3 {
    return [this.points[i * 3], this.points[i * 3 + 1], this.points[i * 3 + 2]]
  }

  /** Takes it off its bar by one point. */
  hold(i: number) {
    this.held = i
    this.pins = []
    this.goal = this.pointAt(i)
  }
  pullTo(goal: Vec3) {
    this.goal = goal
  }
  letGo() {
    this.held = -1
  }

  /** How high its middle is. */
  get height() {
    let sum = 0
    for (let k = 2; k < this.points.length; k += 3) sum += this.points[k]
    return sum / this.places.length
  }

  /** Moves it on. `belt` is the speed of the deck under it, metres a second. */
  step(seconds: number, belt: number) {
    if (this.held >= 0 || (belt > 0.01 && this.onDeck) || this.age < 0.6) this.still = 0
    if (this.still > STILL_STEPS) return
    this.age += seconds
    this.moved = true
    const { points, before } = this
    const fall = GRAVITY * seconds * seconds
    for (let k = 0; k < points.length; k += 3) {
      const x = points[k]
      const y = points[k + 1]
      const z = points[k + 2]
      const dx = (x - before[k]) * KEEPS
      const dy = (y - before[k + 1]) * KEEPS
      const dz = (z - before[k + 2]) * KEEPS - fall
      const length = Math.sqrt(dx * dx + dy * dy + dz * dz)
      const part = length > LONGEST_MOVE ? LONGEST_MOVE / length : 1
      before[k] = x
      before[k + 1] = y
      before[k + 2] = z
      points[k] = x + dx * part
      points[k + 1] = y + dy * part
      points[k + 2] = z + dz * part
    }
    for (let pass = 0; pass < PASSES; pass++) {
      if (this.held >= 0) points.set(this.goal, this.held * 3)
      for (const pin of this.pins) points.set(this.hangingAt(pin), pin * 3)
      this.pullThreads()
      if (pass % 3 === 2) this.collide(belt * seconds)
    }
    let most = 0
    for (let k = 0; k < points.length; k++) {
      const by = Math.abs(points[k] - before[k])
      if (by > most) most = by
    }
    this.still = most < 0.0011 ? this.still + 1 : 0
  }

  private pullThreads() {
    const { points, threads, lengths } = this
    const long = this.cut.cell * 1.9
    for (let i = 0; i < lengths.length; i++) {
      const a = threads[i * 2] * 3
      const b = threads[i * 2 + 1] * 3
      const length = lengths[i]
      const x = points[b] - points[a]
      const y = points[b + 1] - points[a + 1]
      const z = points[b + 2] - points[a + 2]
      const now = Math.sqrt(x * x + y * y + z * z) || 1e-6
      const by = ((now - length) / now) * (length > long ? 0.12 : 0.5)
      points[a] += x * by
      points[a + 1] += y * by
      points[a + 2] += z * by
      points[b] -= x * by
      points[b + 1] -= y * by
      points[b + 2] -= z * by
    }
  }

  /** Keeps it out of the bars, the deck and the floor. */
  private collide(belt: number) {
    const { points, before, deck } = this
    this.onDeck = false
    for (const { from, to, radius } of this.rods) {
      const dx = to[0] - from[0]
      const dy = to[1] - from[1]
      const dz = to[2] - from[2]
      const squared = dx * dx + dy * dy + dz * dz
      const reach = radius + 0.014
      const grip = this.held >= 0 ? 0.25 : 0.75
      for (let k = 0; k < points.length; k += 3) {
        const x = points[k] - from[0]
        const y = points[k + 1] - from[1]
        const z = points[k + 2] - from[2]
        const along = clamp((x * dx + y * dy + z * dz) / squared)
        const ox = x - dx * along
        const oy = y - dy * along
        const oz = z - dz * along
        const away = ox * ox + oy * oy + oz * oz
        if (away >= reach * reach) continue
        const out = reach / (Math.sqrt(away) || 1e-6)
        points[k] = from[0] + dx * along + ox * out
        points[k + 1] = from[1] + dy * along + oy * out
        points[k + 2] = from[2] + dz * along + oz * out
        for (let j = k; j < k + 3; j++) before[j] += (points[j] - before[j]) * grip
      }
    }
    for (let i = 0, k = 0; k < points.length; i++, k += 3) {
      const x = points[k]
      const y = Math.abs(points[k + 1])
      const z = points[k + 2]
      const over = x > deck.minX && x < deck.maxX && y < deck.halfWidth && z > 0.08
      // Layers on the floor lie a hair apart, so they don't flicker
      const low = over ? deck.height : FLOOR + (i % 5) * 0.003
      if (z >= low) continue
      points[k + 2] = low
      before[k + 2] = low
      before[k] += (x - before[k]) * 0.7
      before[k + 1] += (points[k + 1] - before[k + 1]) * 0.7
      if (!over) continue
      this.onDeck = true
      if (belt && y < deck.halfWidth - 0.08) {
        points[k] -= belt / 3
        before[k] = points[k] + belt / 6
      }
    }
  }

  /** The cloth as it lies now, seen from both sides. */
  drape(): Mesh {
    if (this.mesh && !this.moved) return this.mesh
    this.moved = false
    const { points, cells } = this
    const normals = new Float32Array(points.length)
    /** Away from the middle of the cells round a point: outward at an edge, nothing inside. */
    const outward = new Float32Array(points.length)
    for (let c = 0; c < cells.length; c += 4) {
      const a = cells[c] * 3
      const b = cells[c + 1] * 3
      const e = cells[c + 2] * 3
      const d = cells[c + 3] * 3
      const ux = points[e] - points[a]
      const uy = points[e + 1] - points[a + 1]
      const uz = points[e + 2] - points[a + 2]
      const vx = points[d] - points[b]
      const vy = points[d + 1] - points[b + 1]
      const vz = points[d + 2] - points[b + 2]
      const nx = uy * vz - uz * vy
      const ny = uz * vx - ux * vz
      const nz = ux * vy - uy * vx
      const mx = (points[a] + points[b] + points[e] + points[d]) / 4
      const my = (points[a + 1] + points[b + 1] + points[e + 1] + points[d + 1]) / 4
      const mz = (points[a + 2] + points[b + 2] + points[e + 2] + points[d + 2]) / 4
      for (let corner = 0; corner < 4; corner++) {
        const k = cells[c + corner] * 3
        normals[k] += nx
        normals[k + 1] += ny
        normals[k + 2] += nz
        const x = points[k] - mx
        const y = points[k + 1] - my
        const z = points[k + 2] - mz
        const length = Math.sqrt(x * x + y * y + z * z) || 1
        outward[k] += x / length
        outward[k + 1] += y / length
        outward[k + 2] += z / length
      }
    }
    const mesh = (this.mesh ??= this.newMesh())
    const { vertices } = mesh
    let at = 0
    for (const side of [1, -1])
      for (let k = 0; k < points.length; k += 3) {
        const x = normals[k]
        const y = normals[k + 1]
        const z = normals[k + 2]
        const out = side / (Math.sqrt(x * x + y * y + z * z) || 1)
        const nx = x * out
        const ny = y * out
        const nz = z * out
        const ox = outward[k] + nx * 0.05
        const oy = outward[k + 1] + ny * 0.05
        const oz = outward[k + 2] + nz * 0.05
        const reach = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1
        vertices[at] = points[k] + nx * HALF_THICK
        vertices[at + 1] = points[k + 1] + ny * HALF_THICK
        vertices[at + 2] = points[k + 2] + nz * HALF_THICK
        vertices[at + 3] = nx
        vertices[at + 4] = ny
        vertices[at + 5] = nz
        vertices[at + 6] = ox / reach
        vertices[at + 7] = oy / reach
        vertices[at + 8] = oz / reach
        at += VERTEX_FLOATS
      }
    mesh.version++
    return mesh
  }

  /** What never changes: its colours, and which corners make its two sides. */
  private newMesh(): Mesh {
    const { cells, places, colors } = this
    const vertices = new Float32Array(places.length * 2 * VERTEX_FLOATS)
    const indices: number[] = []
    ;[1, -1].forEach((side, back) => {
      const base = back * places.length
      colors.forEach((color, i) => {
        const shade = side > 0 ? 1 : 0.9
        vertices.set(
          color.map((part) => part * shade),
          (base + i) * VERTEX_FLOATS + 9
        )
      })
      for (let c = 0; c < cells.length; c += 4) {
        const a = base + cells[c]
        const b = base + cells[c + 1]
        const e = base + cells[c + 2]
        const d = base + cells[c + 3]
        if (side > 0) indices.push(a, b, e, a, e, d)
        else indices.push(a, e, b, a, d, e)
      }
    })
    return { vertices, indices: new Uint32Array(indices), version: 0 }
  }
}
