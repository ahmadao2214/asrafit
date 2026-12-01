import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { EXERCISES } from '../../convex/seedData'
import { FIGURE_CLIP_BY_SLUG, figureClipForSlug } from '../exerciseFigure/clips'

describe('exercise figure clips', () => {
  it('maps real exercises to motions that ship', () => {
    const slugs = new Set(EXERCISES.map((e) => e.slug))
    const missing = Object.entries(FIGURE_CLIP_BY_SLUG).filter(
      ([slug, clip]) => !slugs.has(slug) || typeof MOTION_BASE64[clip] !== 'string'
    )
    expect(missing).toEqual([])
  })

  it('uses every shipped motion once', () => {
    expect(Object.values(FIGURE_CLIP_BY_SLUG).sort()).toEqual(Object.keys(MOTION_BASE64).sort())
  })

  it('finds a motion by slug, and nothing for anything else', () => {
    expect(figureClipForSlug('romanian_deadlift')).toBe('rdl')
    expect(figureClipForSlug('back_squat')).toBeNull()
    expect(figureClipForSlug('constructor')).toBeNull()
    expect(figureClipForSlug('')).toBeNull()
    expect(figureClipForSlug(null)).toBeNull()
    expect(figureClipForSlug(undefined)).toBeNull()
  })
})
