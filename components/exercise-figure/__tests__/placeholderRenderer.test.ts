import { PACKED_FLOATS } from '../../../lib/exerciseFigure/types'
import { placeholderPacked } from '../../../lib/exerciseFigure/renderer/placeholderRenderer'

describe('placeholderPacked', () => {
  it('fills one packed block with a camera and eight blobs', () => {
    const v = placeholderPacked(0)
    expect(v.length).toBe(PACKED_FLOATS)
    // Header vec4 0-2: camera right, dir, up; vec4 2.w is the frame width.
    expect(Array.from(v.slice(0, 7))).toEqual([1, 0, 0, 0, 0, -1, 0])
    expect(v[7]).toBeCloseTo(0.9) // float32
    expect(Array.from(v.slice(8, 12))).toEqual([0, 0, 1, 2])
    expect(v[12]).toBe(8)
    // Blob radii (prim slot + 0, w) are positive.
    for (let i = 0; i < 8; i++) expect(v[(40 + 8 * i) * 4 + 3]).toBeGreaterThan(0)
  })

  it('moves the blobs over time', () => {
    const first = Array.from(placeholderPacked(0).slice(160, 164))
    const later = Array.from(placeholderPacked(1).slice(160, 164))
    expect(later).not.toEqual(first)
  })
})
