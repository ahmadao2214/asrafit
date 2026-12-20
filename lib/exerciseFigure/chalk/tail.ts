// The ponytail's mesh. Its vertices carry only which ring and which side they are: the vertex
// shader lofts the tube each frame along a Catmull-Rom curve through the ten simulated chain
// points in the scene uniform (`tailVertex` in shader.ts), so the CPU never builds it. The shape
// follows the landing page's `tube()` (gallery/asrafit-33/source/hair.ts).
import { VERTEX_FLOATS } from './sculpt'

export const TAIL_RINGS = 20
export const TAIL_SIDES = 12
/** Chain points the shader reads. Matches PONYTAIL_POINTS. */
export const TAIL_POINTS = 10
export const TAIL_VERTS = TAIL_RINGS * TAIL_SIDES + 1
export const TAIL_INDICES = (TAIL_RINGS - 1) * TAIL_SIDES * 6 + TAIL_SIDES * 3
/** Part id of a tail vertex. The sculpt uses 0..7. */
export const TAIL_PART = 8
/** The head bone, which gives the tail its facing and its local frame. */
export const TAIL_BONE = 10

/**
 * Tail vertices in the body's 52-byte layout: position.xy = ring and side (the tip is ring
 * TAIL_RINGS), ambient occlusion 1, both bones the head, part TAIL_PART, no muscle weights.
 */
export function tailVertices(): Float32Array {
  const v = new Float32Array(TAIL_VERTS * VERTEX_FLOATS)
  const bytes = new Uint8Array(v.buffer)
  for (let i = 0; i < TAIL_VERTS; i++) {
    const o = i * VERTEX_FLOATS
    v[o] = i < TAIL_RINGS * TAIL_SIDES ? Math.floor(i / TAIL_SIDES) : TAIL_RINGS
    v[o + 1] = i < TAIL_RINGS * TAIL_SIDES ? i % TAIL_SIDES : 0
    v[o + 7] = 1
    bytes.set([TAIL_BONE, TAIL_BONE, 0, TAIL_PART], o * 4 + 32)
  }
  return v
}

/** Triangles for tail vertices placed from vertex `base`: the ring strips, then the tip fan. */
export function tailIndices(base: number): Uint16Array {
  const out = new Uint16Array(TAIL_INDICES)
  let n = 0
  for (let r = 0; r < TAIL_RINGS - 1; r++)
    for (let s = 0; s < TAIL_SIDES; s++) {
      const a = base + r * TAIL_SIDES + s
      const b = base + r * TAIL_SIDES + ((s + 1) % TAIL_SIDES)
      const c = a + TAIL_SIDES
      const d = b + TAIL_SIDES
      out.set([a, b, d, a, d, c], n)
      n += 6
    }
  const tip = base + TAIL_RINGS * TAIL_SIDES
  const last = base + (TAIL_RINGS - 1) * TAIL_SIDES
  for (let s = 0; s < TAIL_SIDES; s++) {
    out.set([last + s, last + ((s + 1) % TAIL_SIDES), tip], n)
    n += 3
  }
  return out
}

/** The tail's radius along its length, 0 at the tie and 1 at the tip. Metres. */
export function girth(t: number) {
  const s = (a: number, b: number) => {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
    return u * u * (3 - 2 * u)
  }
  return 0.0145 + 0.0165 * s(0.03, 0.5) - 0.021 * s(0.5, 1) ** 1.25
}
