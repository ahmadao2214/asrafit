import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { EXERCISES } from '../../convex/seedData'
import {
  FIGURE_CLIP_BY_SLUG,
  FIGURE_KEY_PHASE,
  FIGURE_MOTION_PENDING,
  figureClipForSlug,
} from '../exerciseFigure/clips'
import { createFigurePlayer } from '../exerciseFigure/figurePlayer'
import { base64ToBytes } from '../exerciseFigure/motion'
import { COMPOSE_WGSL } from '../exerciseFigure/renderer/figureWgsl'

describe('exercise figure clips', () => {
  it('maps every seeded exercise to a motion that ships, or lists it as pending', () => {
    const slugs = new Set(EXERCISES.map((e) => e.slug))
    const badMappings = Object.entries(FIGURE_CLIP_BY_SLUG).filter(
      ([slug, clip]) => !slugs.has(slug) || typeof MOTION_BASE64[clip] !== 'string'
    )
    expect(badMappings).toEqual([])
    const uncovered = EXERCISES.map((e) => e.slug).filter(
      (slug) => figureClipForSlug(slug) === null && !FIGURE_MOTION_PENDING.includes(slug)
    )
    expect(uncovered).toEqual([])
  })

  it('lists as pending only seeded exercises that have no motion yet', () => {
    const slugs = new Set(EXERCISES.map((e) => e.slug))
    const stale = FIGURE_MOTION_PENDING.filter(
      (slug) => !slugs.has(slug) || figureClipForSlug(slug) !== null
    )
    expect(stale).toEqual([])
    const pendingMachines = ['air_bike', 'rower', 'ski_erg']
    expect(FIGURE_MOTION_PENDING.filter((slug) => !pendingMachines.includes(slug))).toEqual([
      'drop_landing',
    ])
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
    expect(figureClipForSlug('nordic_curl')).toBe('nordic_curl')
    expect(figureClipForSlug('band_assisted_nordic_curl')).toBe('nordic_curl')
    expect(figureClipForSlug('snap_down')).toBe('snap_down')
    expect(figureClipForSlug('drop_landing')).toBeNull()
    expect(figureClipForSlug('db_bench_press')).toBe('adapt_db_bench_press')
    expect(figureClipForSlug('foam_roll_quads')).toBe('foam_roll_quads')
    expect(figureClipForSlug('wall_push_up')).toBe('wall_push_up')
    expect(figureClipForSlug('stability_ball_plank')).toBe('stability_ball_plank')
    expect(figureClipForSlug('unmapped_placeholder_lift')).toBeNull()
    expect(figureClipForSlug('constructor')).toBeNull()
    expect(figureClipForSlug('')).toBeNull()
    expect(figureClipForSlug(null)).toBeNull()
    expect(figureClipForSlug(undefined)).toBeNull()
  })

  it('decodes every shipped motion and produces finite packed frames at its key phase', () => {
    const failures: string[] = []
    for (const [clip, b64] of Object.entries(MOTION_BASE64)) {
      const player = createFigurePlayer(base64ToBytes(b64))
      const phase = FIGURE_KEY_PHASE[clip] ?? 0
      const packed = player.packed(phase * player.period, 0)
      if (!packed.every(Number.isFinite)) failures.push(clip)
    }
    expect(failures).toEqual([])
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
