import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { EXERCISES } from '../../convex/seedData'
import { FIGURE_CLIP_BY_SLUG, FIGURE_KEY_PHASE, figureClipForSlug } from '../exerciseFigure/clips'
import { COMPOSE_WGSL } from '../exerciseFigure/renderer/figureWgsl'

describe('exercise figure clips', () => {
  it('maps real exercises to motions that ship', () => {
    const slugs = new Set(EXERCISES.map((e) => e.slug))
    const missing = Object.entries(FIGURE_CLIP_BY_SLUG).filter(
      ([slug, clip]) => !slugs.has(slug) || typeof MOTION_BASE64[clip] !== 'string'
    )
    expect(missing).toEqual([])
  })

  it('uses every shipped motion at least once', () => {
    expect([...new Set(Object.values(FIGURE_CLIP_BY_SLUG))].sort()).toEqual(
      Object.keys(MOTION_BASE64).sort()
    )
  })

  it('finds a motion by slug, and nothing for anything else', () => {
    expect(figureClipForSlug('romanian_deadlift')).toBe('rdl')
    expect(figureClipForSlug('back_squat')).toBe('back_squat')
    expect(figureClipForSlug('bench_press')).toBe('bench_press')
    expect(figureClipForSlug('pull_up')).toBe('pull_up')
    expect(figureClipForSlug('nordic_curl')).toBeNull()
    expect(figureClipForSlug('constructor')).toBeNull()
    expect(figureClipForSlug('')).toBeNull()
    expect(figureClipForSlug(null)).toBeNull()
    expect(figureClipForSlug(undefined)).toBeNull()
  })

  it('names a teaching pose for every motion, inside its loop', () => {
    const clips = Object.values(FIGURE_CLIP_BY_SLUG)
    const missing = clips.filter((clip) => typeof FIGURE_KEY_PHASE[clip] !== 'number')
    expect(missing).toEqual([])
    const outside = clips.filter(
      (clip) => !(FIGURE_KEY_PHASE[clip] >= 0 && FIGURE_KEY_PHASE[clip] < 1)
    )
    expect(outside).toEqual([])
  })

  it('bakes no paper colour into the shader: the board comes from the palette', () => {
    expect(COMPOSE_WGSL).not.toMatch(/const BG = vec3f/)
    expect(COMPOSE_WGSL).toContain('var col = P.bg.rgb;')
  })
})
