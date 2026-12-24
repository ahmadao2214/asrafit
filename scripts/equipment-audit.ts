// Run `bun scripts/equipment-audit.ts` and paste the tab-separated output into a spreadsheet.
// Reads local seed data only. Count template slots before individual progressions.
import { HOME_SWAPS, missingGear } from '../convex/equipmentCatalog'
import { DAYS, generateTemplate, PHASES, SKILL_LEVELS, WEEKS } from '../convex/generateTemplates'
import { getDoseKind } from '../convex/intensityScaling'
import { EXERCISES } from '../convex/seedData'
import { WARMUP_POOLS } from '../convex/warmupSequences'
import { HOME_GEAR } from '../lib/trainingEquipment'
import { FIGURE_CLIP_BY_SLUG } from '../lib/exerciseFigure/clips'

const counts = new Map(EXERCISES.map(({ slug }) => [slug, { main: 0, warmup: 0 }]))
for (const category of [1, 2, 3, 4, 5, 6, 7] as const) {
  for (const phase of PHASES) {
    for (const skill of SKILL_LEVELS) {
      for (const week of WEEKS) {
        for (const day of DAYS) {
          const template = generateTemplate(category, phase, skill, week, day)
          for (const row of template.exercises) {
            const count = counts.get(row.exerciseSlug)
            if (!count) throw new Error(`Missing exercise in seed: ${row.exerciseSlug}`)
            if (row.section === 'warmup') count.warmup++
            else count.main++
          }
        }
      }
    }
  }
}

const pool = new Set(Object.values(WARMUP_POOLS).flatMap((day) => Object.values(day).flat()))
const fullHome = [...HOME_GEAR]
console.log(
  [
    'Slug',
    'Name',
    'Difficulty',
    'Main slots',
    'Warmup slots',
    'Warmup pool',
    'Main dose kind',
    'Missing at Home',
    'Still missing with every Home option',
    'Demo clip',
    'Home replacements, in order',
  ].join('\t')
)
for (const exercise of EXERCISES) {
  const { slug, name, difficulty } = exercise
  const count = counts.get(slug)!
  console.log(
    [
      slug,
      name,
      difficulty,
      count.main,
      count.warmup,
      pool.has(slug) ? 'yes' : 'no',
      getDoseKind(exercise),
      missingGear(exercise, { mode: 'home', gear: [] }).join(' + '),
      missingGear(exercise, { mode: 'home', gear: fullHome }).join(' + '),
      FIGURE_CLIP_BY_SLUG[slug] ?? 'MISSING',
      HOME_SWAPS[slug]?.join(' > ') ?? '',
    ].join('\t')
  )
}
