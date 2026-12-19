import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { HOME_SWAPS } from '../../convex/equipmentCatalog'
import { DAYS, generateTemplate, PHASES, SKILL_LEVELS, WEEKS } from '../../convex/generateTemplates'
import { EXERCISES } from '../../convex/seedData'
import { FIGURE_MOTION_PENDING, figureClipForSlug } from '../exerciseFigure/clips'

const CATEGORIES = [1, 2, 3, 4] as const
const bySlug = new Map(EXERCISES.map((e) => [e.slug, e]))

/**
 * Every exercise an athlete can meet in a workout player: each row of every generated
 * template (warm-up to cool-down), the easier or harder version a Low or High intensity day
 * puts in its place, and the no-gear Home swaps.
 */
function workoutSlugs(): string[] {
  const generated = new Set<string>()
  for (const categoryId of CATEGORIES)
    for (const phase of PHASES)
      for (const skillLevel of SKILL_LEVELS)
        for (const week of WEEKS)
          for (const day of DAYS)
            for (const row of generateTemplate(categoryId, phase, skillLevel, week, day).exercises)
              generated.add(row.exerciseSlug)
  const all = new Set(generated)
  for (const slug of generated) {
    const progressions = bySlug.get(slug)?.progressions
    if (progressions?.easier) all.add(progressions.easier)
    if (progressions?.harder) all.add(progressions.harder)
    for (const swap of HOME_SWAPS[slug] ?? []) all.add(swap)
  }
  return [...all].sort()
}

/** Shows a figure: a motion is mapped and that motion ships in the bundle. */
const hasFigure = (slug: string) => {
  const clip = figureClipForSlug(slug)
  return clip !== null && typeof MOTION_BASE64[clip] === 'string'
}

describe('exercise figure coverage of generated workouts', () => {
  const slugs = workoutSlugs()

  it('sweeps the generated workouts', () => {
    // Guards the sweep itself: a broken generator would pass the checks below on nothing.
    expect(slugs.length).toBeGreaterThan(100)
    expect(slugs).toEqual(expect.arrayContaining(['knee_plank', 'snap_down', 'plank']))
  })

  it('meets only seeded exercises', () => {
    expect(slugs.filter((slug) => !bySlug.has(slug))).toEqual([])
  })

  it('gives every exercise in a workout a figure, except the ones listed as pending', () => {
    // A slug here shows no demo in the workout player. Draw it, or list it in
    // FIGURE_MOTION_PENDING (lib/exerciseFigure/clips.ts) with the reason it waits.
    const figureless = slugs.filter((slug) => !hasFigure(slug))
    expect(figureless.filter((slug) => !FIGURE_MOTION_PENDING.includes(slug))).toEqual([])
  })

  it('lists as pending only exercises that still reach a workout without a figure', () => {
    const figureless = new Set(slugs.filter((slug) => !hasFigure(slug)))
    expect(FIGURE_MOTION_PENDING.filter((slug) => !figureless.has(slug))).toEqual([])
  })
})
