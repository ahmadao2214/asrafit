import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { run } from '../../scripts/exercise-figure/ponytail-gate'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import * as ponytail from '../exerciseFigure/chalk/ponytail'
import { BONE_FLOATS, SCENE_HAIR, SCENE_TAIL } from '../exerciseFigure/chalk/renderer'
import { FIGURE_KEY_PHASE } from '../exerciseFigure/clips'
import { BARBELL_CENTRE, BARBELL_AXIS, BARBELL_PARTS } from '../exerciseFigure/rig/constants'

describe('ponytail gate', () => {
  it('keeps the drawn tail clear of the moving Back Squat bar at and between ticks', () => {
    const player = createChalkPlayer('back_squat', MOTION_BASE64.back_squat, { athlete: 'female' })
    expect(player.athlete).toBe('female')
    const start = FIGURE_KEY_PHASE.back_squat * player.period
    let deepest = 0
    for (let f = 0; f < player.period * 120; f++) {
      const block = player.packed(start + f / 120)
      // Transform the rendered points back to the bar's own space, independently of the solver.
      const m = BONE_FLOATS + 12
      for (let k = 2; k < ponytail.PONYTAIL_POINTS; k++) {
        const o = BONE_FLOATS + SCENE_TAIL + k * 4
        const x = block[o] - block[m + 12]
        const y = block[o + 1] - block[m + 13]
        const z = block[o + 2] - block[m + 14]
        const local = BARBELL_CENTRE.map((v, i) => {
          const a = m + 4 * i
          return block[a] * x + block[a + 1] * y + block[a + 2] * z - v
        })
        const along = local[0] * BARBELL_AXIS[0] + local[2] * BARBELL_AXIS[2]
        const distance = Math.hypot(...local.map((v, i) => v - along * BARBELL_AXIS[i]))
        deepest = Math.max(
          deepest,
          BARBELL_PARTS.shaft.r + ponytail.PONYTAIL_EQUIPMENT_RADIUS[k] - distance
        )
      }
    }
    expect(deepest).toBeLessThan(0.005)
    const { result, trace } = run('back_squat')
    expect(
      trace.colliders.some((c) => c.kind === 'capsule' && c.radius === BARBELL_PARTS.shaft.r)
    ).toBe(true)
    // At 3.7995 s the old solver cleared every point, but ring 14 penetrated the shaft by 9.66 mm.
    expect(result.barClearanceMm).toBeGreaterThan(0)
    expect(result.failures).toEqual([])
    // Two full simulations: up to 5.7 s on a busy CI runner.
  }, 20_000)

  it('uses the fitted row platform for both the moving and still tails', () => {
    const create = jest.spyOn(ponytail, 'createPonytail')
    try {
      run('feet_elevated_inverted_row')
      expect(create.mock.calls.map(([c]) => c.envDims?.[2])).toEqual([0.425, 0.425])
    } finally {
      create.mockRestore()
    }
  })

  it('measures the female chain even when the app falls back to standard', () => {
    const clip = 'goblet'
    const held = jest.spyOn(ponytail.PONYTAIL_HELD_BACK, 'has').mockReturnValue(true)
    try {
      const app = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete: 'female' })
      expect(app.athlete).toBe('standard')
      expect(app.packed(0)[BONE_FLOATS + SCENE_HAIR]).toBe(0)
      const { result, trace } = run(clip)
      expect(result.heldBack).toBe(true)
      expect(result.lowestMm).toBeGreaterThan(0)
      expect(trace.chains[0].some((coordinate) => coordinate !== 0)).toBe(true)
      expect(result.failures).toEqual([])
    } finally {
      held.mockRestore()
    }
  })
})
