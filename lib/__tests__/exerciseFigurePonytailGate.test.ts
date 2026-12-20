import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { run } from '../../scripts/exercise-figure/ponytail-gate'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import * as ponytail from '../exerciseFigure/chalk/ponytail'
import { BONE_FLOATS, SCENE_HAIR } from '../exerciseFigure/chalk/renderer'

describe('ponytail gate', () => {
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
