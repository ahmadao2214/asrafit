import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { EXERCISES } from '../../convex/seedData'
import { FIGURE_CLIP_BY_SLUG, FIGURE_PAPER, figureClipForSlug } from '../exerciseFigure/clips'
import { COMPOSE_WGSL } from '../exerciseFigure/renderer/figureWgsl'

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

  it("names the shader's paper colour", () => {
    const bg = /const BG = vec3f\(([\d.]+), ([\d.]+), ([\d.]+)\)/.exec(COMPOSE_WGSL)
    if (!bg) throw new Error('the shader has no BG')
    const hex = bg
      .slice(1)
      .map((channel) =>
        Math.round(Number(channel) * 255)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
    expect(`#${hex}`.toUpperCase()).toBe(FIGURE_PAPER)
  })
})
