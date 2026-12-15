import {
  FIGURE_LOOK,
  PEEL_SHADOW_PX,
  passRects,
  type Rect,
} from '../exerciseFigure/renderer/createFigureRenderer'
import { DIST_H_WGSL, DIST_INF, DIST_V_WGSL } from '../exerciseFigure/renderer/figureWgsl'
import { PACKED_FLOATS } from '../exerciseFigure/types'

/**
 * A CPU copy of the two distance passes (DIST_H_WGSL, then DIST_V_WGSL), line for line: a
 * bounded horizontal scan to the nearest seed, then a bounded vertical scan over those rows.
 */
function separable(seed: boolean[][], p: number): number[][] {
  const h = seed.length
  const w = seed[0].length
  const horiz = seed.map((row) =>
    row.map((_, x) => {
      let best = DIST_INF
      for (let dx = -p; dx <= p; dx++) {
        const xx = x + dx
        if (xx < 0 || xx >= w) continue
        if (row[xx]) best = Math.min(best, Math.abs(dx))
      }
      return best
    })
  )
  return seed.map((row, y) =>
    row.map((_, x) => {
      let minD2 = 1e9
      for (let dy = -p; dy <= p; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= h) continue
        const hx = horiz[yy][x]
        if (hx < 4000) minD2 = Math.min(minD2, hx * hx + dy * dy)
      }
      return minD2 < 1e8 ? Math.sqrt(minD2) : DIST_INF
    })
  )
}

/** The exact Euclidean distance to the nearest seed (Infinity with none). */
function brute(seed: boolean[][]): number[][] {
  const ones: [number, number][] = []
  for (let yy = 0; yy < seed.length; yy++) {
    const r = seed[yy]
    for (let xx = 0; xx < r.length; xx++) {
      if (r[xx]) ones.push([xx, yy])
    }
  }
  return seed.map((row, y) =>
    row.map((_, x) => {
      let best2 = Infinity
      for (let i = 0; i < ones.length; i++) {
        const dx = ones[i][0] - x
        const dy = ones[i][1] - y
        const d2 = dx * dx + dy * dy
        if (d2 < best2) best2 = d2
      }
      return Math.sqrt(best2)
    })
  )
}

/** A seeded pseudo-random mask: a few blobs and specks, like a figure's silhouette and marks. */
function mask(w: number, h: number, seed: number): boolean[][] {
  let s = seed
  const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
  const out = Array.from({ length: h }, () => Array<boolean>(w).fill(false))
  for (let k = 0; k < 4; k++) {
    const cx = rnd() * w
    const cy = rnd() * h
    const r = 1 + rnd() * 6
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) if (Math.hypot(x - cx, y - cy) < r) out[y][x] = true
  }
  for (let k = 0; k < 6; k++) out[Math.floor(rnd() * h)][Math.floor(rnd() * w)] = true
  return out
}

describe('the separable distance transform (passes 3b and 3c)', () => {
  it('scans to the same reach as the shaders', () => {
    for (const code of [DIST_H_WGSL, DIST_V_WGSL]) {
      expect(code).toContain('let p = i32(ceil(U.stroke.y + px));')
    }
    expect(DIST_H_WGSL).toContain(
      'textureLoad(ids, q, 0).x > 0.5 || textureLoad(cover, q, 0).r > 0.5'
    )
  })

  it.each([5, 8, 12])('equals brute-force Euclidean distance wherever it is within p = %i', (p) => {
    for (let seed = 1; seed <= 12; seed++) {
      const m = mask(40, 32, seed * 7919 + p)
      const got = separable(m, p)
      const want = brute(m)
      const wrong: string[] = []
      for (let y = 0; y < m.length; y++) {
        for (let x = 0; x < m[0].length; x++) {
          const d = want[y][x]
          if (d <= p) {
            if (Math.abs(got[y][x] - d) > 1e-9) wrong.push(`${seed}:${x},${y} ${got[y][x]} != ${d}`)
          } else if (!(got[y][x] > p)) {
            // beyond the reach it never claims a distance the rim could draw at
            wrong.push(`${seed}:${x},${y} ${got[y][x]} <= ${p} but true ${d}`)
          }
        }
      }
      expect(wrong.slice(0, 5)).toEqual([])
    }
  })

  it('reads "nothing near" as a finite sentinel inside r16float, and handles an empty mask', () => {
    expect(Number.isFinite(DIST_INF)).toBe(true)
    expect(DIST_INF).toBeLessThan(65504) // r16float's largest value
    const empty = Array.from({ length: 10 }, () => Array<boolean>(10).fill(false))
    expect(
      separable(empty, 5)
        .flat()
        .every((d) => d === DIST_INF)
    ).toBe(true)
  })

  it('stays inside the texture at its edges and corners', () => {
    const m = Array.from({ length: 9 }, () => Array<boolean>(9).fill(false))
    m[0][0] = true
    m[8][8] = true
    const got = separable(m, 5)
    expect(got[0][0]).toBe(0)
    expect(got[0][3]).toBe(3)
    expect(got[3][4]).toBe(5)
    expect(got[8][5]).toBe(3)
    expect(got.flat().every((d) => Number.isFinite(d))).toBe(true)
  })
})

describe('passRects for the Chalk-Rub rim and the Whiteboard peel shadow', () => {
  const look = FIGURE_LOOK
  const noGround = new Float32Array(PACKED_FLOATS)
  const contains = (r: Rect, x0: number, y0: number, x1: number, y1: number) =>
    r[0] <= x0 && r[1] <= y0 && r[0] + r[2] >= x1 && r[1] + r[3] >= y1

  it.each([
    [600, 1], // a phone's Execute stage
    [330, 3],
    [720, 2], // the reference frame
    [200, 1], // small: px < 1
  ])('holds the whole rim and the offset shadow at %i px, supersample %i', (size, ss) => {
    const g = size * ss
    const px = (size / 720) * ss
    const r = look.outerPx * px
    // a figure in the middle, so no rectangle is clamped by the target
    const b: [number, number, number, number] = [g * 0.35, g * 0.3, g * 0.6, g * 0.65]
    const rects = passRects(b, noGround, g, g, ss, size / 720, look)
    // the silhouette: the figure plus its inner stroke
    const sil = look.innerPx * 0.5 * px
    // the rim's outermost reach: contour + noise (0.575 px) + feather (0.35 px)
    const rim = sil + r + 0.925 * px
    // the shadow: the silhouette grown by r + 0.6 px, moved right and down
    const shadow = sil + r + 0.6 * px
    const dx = Math.round(PEEL_SHADOW_PX[0] * px)
    const dy = Math.round(PEEL_SHADOW_PX[1] * px)
    const out: Rect = [rects.out[0] * ss, rects.out[1] * ss, rects.out[2] * ss, rects.out[3] * ss]
    expect(contains(out, b[0] - rim, b[1] - rim, b[2] + rim, b[3] + rim)).toBe(true)
    expect(contains(out, b[0] - rim, b[1] - rim, b[2] + shadow + dx, b[3] + shadow + dy)).toBe(true)
    // the distance passes hold every distance the rim and the shadow read
    expect(contains(rects.silDist, b[0] - rim, b[1] - rim, b[2] + rim, b[3] + rim)).toBe(true)
    // the horizontal pass holds every row with a seed, as wide as the vertical pass reads
    expect(contains(rects.silHoriz, b[0] - rim, b[1] - sil, b[2] + rim, b[3] + sil)).toBe(true)
    // marks never reach past the cover rectangle (at least 5 pixels round the figure)
    expect(rects.stroked[2]).toBeGreaterThanOrEqual(rects.marked[2])
  })
})
