import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { createFigurePlayer, orbitCamera } from '../exerciseFigure/figurePlayer'
import { base64ToBytes } from '../exerciseFigure/motion'
import { figureBounds } from '../exerciseFigure/renderer/createFigureRenderer'
import {
  COMPOSE_WGSL,
  COVER_WGSL,
  MARCH_WGSL,
  MARKS_WGSL,
} from '../exerciseFigure/renderer/figureWgsl'
import { PACKED_FLOATS } from '../exerciseFigure/types'

// The r5 approved clips' ground line spans, metres along camera right (post.py, from the
// approved frames: what sits within 90 px of the floor over the loop, plus the overhang).
const R5_GROUND: Record<string, [number, number]> = {
  goblet: [-0.5416, 0.4269],
  lunge: [-0.391, 1.0849],
  rdl: [-0.6954, 0.4717],
  plank: [-1.1884, 0.8917],
  wgs: [-1.0523, 0.6065],
}
// Recalibrated for the Wedge (2026-12-02): its 1.18x feet and hands and the 4.8 px rim (was
// 1.9) moved the ends 0.3 to 3.6 cm out from the r5 spans, past the old 2 cm gate. Recalibrated
// again for the cross-trainer (2026-12-14): its toes lie flat when they bend, so the toe ends of
// the lunge and plank come back in (by 4.4 and 3.7 cm) and the rest move under 2 cm.
const APPROVED_GROUND: Record<string, [number, number]> = {
  goblet: [-0.5604, 0.4502],
  lunge: [-0.4105, 1.0653],
  rdl: [-0.7143, 0.4933],
  plank: [-1.1983, 0.8904],
  wgs: [-1.0619, 0.6092],
}
/** Prop kind in the packed block: 0 none, 1 kettlebell, 2 barbell. */
const PROP_KIND: Record<string, number> = { goblet: 1, lunge: 1, rdl: 2, plank: 0, wgs: 0 }

describe.each(Object.keys(APPROVED_GROUND))('figure player: %s', (clip) => {
  const player = createFigurePlayer(base64ToBytes(MOTION_BASE64[clip]))
  const camera = player.motion.consts.camera

  it('loops over the motion file period', () => {
    expect(player.period).toBeCloseTo(player.motion.loopFrames / 30, 6)
    const a = Float32Array.from(player.packed(0.4))
    const b = Float32Array.from(player.packed(0.4 + player.period * 3))
    let worst = 0
    for (let i = 0; i < PACKED_FLOATS; i++) worst = Math.max(worst, Math.abs(a[i] - b[i]))
    expect(worst).toBeLessThan(1e-4)
  })

  it('packs a full block with the clip camera and its prop', () => {
    const b = player.packed(0)
    expect(b.length).toBe(PACKED_FLOATS)
    expect([b[0], b[1], b[2], b[3]]).toEqual([...camera.right, camera.uc].map(Math.fround))
    expect(b[11]).toBe(Math.fround(camera.ortho))
    expect(b[12]).toBe(28) // body parts (the Wedge's forearms are two cones, each shoe one cross-trainer)
    expect(b[15]).toBe(PROP_KIND[clip])
    expect(b.every(Number.isFinite)).toBe(true)
  })

  it('finds the ground line span of the approved clip within 2 cm', () => {
    const b = player.packed(0)
    expect(Math.abs(b[152] - APPROVED_GROUND[clip][0])).toBeLessThan(0.02)
    expect(Math.abs(b[153] - APPROVED_GROUND[clip][1])).toBeLessThan(0.02)
  })

  it('stays within 4 cm a side of the r5 span', () => {
    const b = player.packed(0)
    const out = [R5_GROUND[clip][0] - b[152], b[153] - R5_GROUND[clip][1]]
    expect(out.map((d) => Math.abs(d) < 0.04)).toEqual([true, true])
  })

  it("treats a camera angle that is not a number as the clip's own angle", () => {
    const own = Float32Array.from(player.packed(0.3, 0))
    const bad = Float32Array.from(player.packed(0.3, Number.NaN))
    expect(Array.from(bad)).toEqual(Array.from(own))
    expect(bad.every(Number.isFinite)).toBe(true)
  })

  it('turns the camera about the figure and keeps it level', () => {
    const b = Float32Array.from(player.packed(0, 90))
    // right turns a quarter: (x, y) -> (-y, x)
    expect(b[0]).toBeCloseTo(-camera.right[1], 5)
    expect(b[1]).toBeCloseTo(camera.right[0], 5)
    expect(b[2]).toBeCloseTo(0, 6)
    expect(b[6]).toBeCloseTo(0, 6) // view direction stays horizontal
    expect(b[7]).toBe(Math.fround(camera.zc))
    expect(b[153] - b[152]).toBeGreaterThan(0.5)
    // and back: the block at 0 degrees is the clip's own camera again
    expect(player.packed(0, 0)[0]).toBe(Math.fround(camera.right[0]))
  })

  it('bounds the figure on screen: every main joint is inside the rectangle', () => {
    const b = player.packed(0.5)
    const size = 720
    const height = size / camera.aspect
    const [x0, y0, x1, y1] = figureBounds(b, size, height)
    expect(x0).toBeGreaterThan(0)
    expect(y0).toBeGreaterThan(0)
    expect(x1).toBeLessThan(size)
    expect(y1).toBeLessThan(height)
    const ppm = size / camera.ortho
    // attachment joints (shoulders and hips) and the hands, straight from the block
    for (const v of [4, 5, 6, 7, 8, 9]) {
      const [x, y, z] = [b[v * 4], b[v * 4 + 1], b[v * 4 + 2]]
      const u =
        (x * camera.right[0] + y * camera.right[1] + z * camera.right[2] - camera.uc) * ppm +
        size / 2
      const w = (camera.zc - z) * ppm + height / 2
      expect([u > x0, u < x1, w > y0, w < y1]).toEqual([true, true, true, true])
    }
  })
})

describe('orbitCamera', () => {
  it('keeps the pivot at the same place in the frame', () => {
    const cam = {
      right: [1, 0, 0] as [number, number, number],
      dir: [0, -1, 0] as [number, number, number],
      up: [0, 0, 1] as [number, number, number],
      uc: 0.3,
      zc: 0.9,
      ortho: 2.3,
      aspect: 1,
    }
    const pivot: [number, number, number] = [0.2, -0.1, 0]
    const out = orbitCamera(cam, 37, pivot, { ...cam })
    const before = pivot[0] * cam.right[0] + pivot[1] * cam.right[1] - cam.uc
    const after = pivot[0] * out.right[0] + pivot[1] * out.right[1] - out.uc
    expect(after).toBeCloseTo(before, 9)
    expect(Math.hypot(...out.right)).toBeCloseTo(1, 9)
    expect(out.right[0] * out.dir[0] + out.right[1] * out.dir[1]).toBeCloseTo(0, 9)
  })
})
