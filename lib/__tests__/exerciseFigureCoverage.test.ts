import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { HOME_SWAPS, TEST_SWAPS } from '../../convex/equipmentCatalog'
import { alternatives } from '../../convex/exerciseSelection'
import { DAYS, generateTemplate, PHASES, SKILL_LEVELS, WEEKS } from '../../convex/generateTemplates'
import { EXERCISES } from '../../convex/seedData'
import { POSES } from '../../scripts/exercise-art/poses'
import { FIGURE_MOTION_PENDING, figureClipForSlug } from '../exerciseFigure/clips'

const CATEGORIES = [1, 2, 3, 4, 5, 6, 7] as const
const bySlug = new Map(EXERCISES.map((e) => [e.slug, e]))

/**
 * Every exercise an athlete can meet in a workout player, in the order the app picks them:
 * each row of every generated template (warm-up to cool-down); then what `selectExercises`
 * can put in its place (the easier or harder version, or a listed alternative); then the
 * no-gear Home swap (or the test athlete's swap) of whichever exercise was picked.
 * With `mainOnly`, what can be on the workout's own rows: the warm-up opens from one row.
 */
function workoutSlugs(mainOnly = false): string[] {
  const generated = new Set<string>()
  for (const categoryId of CATEGORIES)
    for (const phase of PHASES)
      for (const skillLevel of SKILL_LEVELS)
        for (const week of WEEKS)
          for (const day of DAYS)
            for (const row of generateTemplate(categoryId, phase, skillLevel, week, day).exercises)
              if (!mainOnly || row.section !== 'warmup') generated.add(row.exerciseSlug)
  const selected = new Set(generated)
  for (const slug of generated) {
    const progressions = bySlug.get(slug)?.progressions
    if (progressions?.easier) selected.add(progressions.easier)
    if (progressions?.harder) selected.add(progressions.harder)
    for (const alternative of alternatives[slug] ?? []) selected.add(alternative)
  }
  const all = new Set(selected)
  for (const slug of selected)
    for (const swap of [...(HOME_SWAPS[slug] ?? []), ...(TEST_SWAPS[slug] ?? [])]) all.add(swap)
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

describe('exercise pictures', () => {
  const FILES = resolve(__dirname, '../../assets/images/exercises')
  // Read, not imported: Bun can't load the images it requires
  const list = readFileSync(resolve(__dirname, '../exercisePictures.ts'), 'utf8')
  const listed = [...list.matchAll(/^  '?(\w+)'?: \{$/gm)].map(([, slug]) => slug)

  it('has one for every exercise that can be on a workout row', () => {
    // Give a slug here a pose in scripts/exercise-art/poses.ts and run build.ts beside it.
    const rows = workoutSlugs(true)
    expect(rows.length).toBeGreaterThan(100)
    expect(rows.filter((slug) => !listed.includes(slug))).toEqual([])
  })

  it('is drawn from the poses as they are listed, with no file left over', () => {
    expect(listed.sort()).toEqual(Object.keys(POSES).sort())
    const expected = Object.keys(POSES).flatMap((slug) =>
      ['standard', 'female'].flatMap((athlete) =>
        ['skin', 'light', 'dark'].map(
          (layer) => `${slug.replaceAll('_', '-')}-${athlete}-${layer}.webp`
        )
      )
    )
    expect(readdirSync(FILES).sort()).toEqual(expected.sort())
    const required = [...list.matchAll(/exercises\/([\w-]+\.webp)/g)].map(([, file]) => file)
    expect(required.sort()).toEqual(expected)
  })

  it('never shows two exercises the same picture', () => {
    // Several share a motion, so each needs its own moment or side of it
    const seen = new Map<string, string>()
    const twins: string[][] = []
    for (const slug of Object.keys(POSES)) {
      const file = resolve(FILES, `${slug.replaceAll('_', '-')}-standard-light.webp`)
      const bytes = readFileSync(file).toString('base64')
      const twin = seen.get(bytes)
      if (twin) twins.push([twin, slug])
      seen.set(bytes, slug)
    }
    expect(twins).toEqual([])
  })
})
