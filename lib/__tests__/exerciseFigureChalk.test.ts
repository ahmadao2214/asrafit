import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { ALL_SPORTS, sportTheme } from '../sportTokens'
import { FIGURE_KEY_PHASE, teachingClipForSlug } from '../exerciseFigure/clips'
import { hexRgb, oklabDeltaE } from '../exerciseFigure/palette'
import { SKIN_TONES, skinToneHexes } from '../exerciseFigure/skinTone'
import { chalkPalette, CHALK_PALETTE_FLOATS } from '../exerciseFigure/chalk/palette'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { BONE_FLOATS, SCENE_FLOATS } from '../exerciseFigure/chalk/renderer'
import { sampleMotion } from '../exerciseFigure/motion'

function rgb(block: Float32Array, offset: number) {
  return Array.from(block.subarray(offset, offset + 3), (v) => Math.round(v * 255))
}

describe('Warm skin and Chalk-Cel', () => {
  it('keeps the approved body and navy kit on both boards for all sports', () => {
    for (const sport of ALL_SPORTS)
      for (const scheme of ['chalkboard', 'whiteboard'] as const) {
        const p = chalkPalette('goblet_squat', sport, scheme)
        expect(p).toHaveLength(CHALK_PALETTE_FLOATS)
        expect(p.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)).toBe(true)
        expect(p.slice(0, 3)).toEqual(
          new Float32Array(hexRgb(sportTheme(sport, scheme).instrumentBackground.hex))
        )
        expect(p[3]).toBe(Number(scheme === 'whiteboard'))
        expect(rgb(p, 40)).toEqual([206, 150, 123])
        expect(rgb(p, 44)).toEqual([238, 192, 158])
        expect(rgb(p, 52)).toEqual([66, 102, 164])
      }
  })
  it('separates solid and striped masks, and leaves unassigned moves unlit', () => {
    const p = chalkPalette('goblet_squat', 'basketball', 'chalkboard')
    expect(Array.from(p.slice(8, 12))).toEqual([1, 1, 0, 0])
    expect(p[24 + 9]).toBe(1)
    expect(p[24 + 13]).toBe(1)
    expect(
      chalkPalette('ankle_circles', 'soccer', 'whiteboard')
        .slice(8, 40)
        .every((v) => v === 0)
    ).toBe(true)
  })
  it('paints working muscle in the chalkboard pen for every sport on both boards', () => {
    const pen = hexRgb(sportTheme('basketball', 'chalkboard').marker.hex)
    for (const sport of ALL_SPORTS)
      for (const scheme of ['chalkboard', 'whiteboard'] as const) {
        const p = chalkPalette('goblet_squat', sport, scheme)
        expect(p.slice(4, 7)).toEqual(new Float32Array(pen))
        expect(rgb(p, 64)).toEqual([255, 129, 98])
      }
  })
  it('keeps working muscle clear of every skin tone', () => {
    const pen = sportTheme('basketball', 'chalkboard').marker.hex
    const close = SKIN_TONES.flatMap((tone) =>
      skinToneHexes(tone)
        .filter((skin) => oklabDeltaE(pen, skin) < 0.12)
        .map((skin) => `${tone} ${skin}`)
    )
    expect(close).toEqual([])
  })
  it('uses the clear jump and step-down recording for both box jumps', () => {
    expect(teachingClipForSlug('box_jump')).toBe('box_jump_warmup')
    expect(teachingClipForSlug('step_up')).toBe('step_up')
  })
  it('produces finite bone and scene uniforms for every clip at the teaching pose', () => {
    const failures: string[] = []
    for (const [clip, data] of Object.entries(MOTION_BASE64)) {
      const player = createChalkPlayer(clip, data)
      const block = player.packed(FIGURE_KEY_PHASE[clip] * player.period)
      if (
        block.length !== BONE_FLOATS + SCENE_FLOATS ||
        !block.every(Number.isFinite) ||
        block[BONE_FLOATS + 11] <= 0
      )
        failures.push(clip)
    }
    expect(failures).toEqual([])
  })
  it('preserves the two independently moving dumbbells and keeps the camera still through a rep', () => {
    const clip = 'adapt_db_bench_press'
    const player = createChalkPlayer(clip, MOTION_BASE64[clip])
    const t = player.period * 0.44
    const f = sampleMotion(player.motion, t)
    const block = player.packed(t)
    for (const [i, m] of [f.propM, f.prop2M].entries()) {
      expect(m).toBeTruthy()
      const offset = BONE_FLOATS + 12 + 16 * i
      for (let row = 0; row < 4; row++)
        for (let col = 0; col < 4; col++) {
          expect(block[offset + 4 * col + row]).toBeCloseTo(m![row][col], 5)
        }
    }
    const view = block.slice(BONE_FLOATS, BONE_FLOATS + 12)
    expect(player.packed(0).slice(BONE_FLOATS, BONE_FLOATS + 12)).toEqual(view)
    expect(player.packed(0, 90).slice(BONE_FLOATS, BONE_FLOATS + 12)).not.toEqual(view)
  })
})
