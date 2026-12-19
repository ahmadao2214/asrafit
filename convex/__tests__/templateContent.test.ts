import { EXERCISES } from '../seedData'
import {
  COOLDOWN_BY_DAY_TYPE,
  DAYS,
  PHASES,
  SKILL_LEVELS,
  WEEKS,
  generateTemplate,
  type GppCategoryId,
} from '../generateTemplates'

/**
 * What an athlete reads in a generated workout: every exercise has a
 * description (#393), and the cooldown stretch fits the body region the day
 * trained (#395). Production serves only generated templates (see
 * `e2e.test.ts`), so these walk every one the generator makes.
 */

const CATEGORIES: GppCategoryId[] = [1, 2, 3, 4]
const bySlug = new Map(EXERCISES.map((e) => [e.slug, e]))

function* everyTemplate() {
  for (const category of CATEGORIES)
    for (const phase of PHASES)
      for (const level of SKILL_LEVELS)
        for (const week of WEEKS)
          for (const day of DAYS) yield generateTemplate(category, phase, level, week, day)
}

const label = (t: ReturnType<typeof generateTemplate>) =>
  `C${t.gppCategoryId} ${t.phase} ${t.skillLevel} W${t.week} D${t.day}`

describe('exercise descriptions in the plans', () => {
  it('gives every exercise a generated template uses written instructions', () => {
    const missing = new Set<string>()
    for (const template of everyTemplate())
      for (const row of template.exercises) {
        const text = (bySlug.get(row.exerciseSlug) as { instructions?: string } | undefined)
          ?.instructions
        if (!text?.trim()) missing.add(row.exerciseSlug)
      }
    expect([...missing].sort()).toEqual([])
  })

  it('names Box Jump and Lat Pulldown, the two Greg found blank', () => {
    for (const slug of ['box_jump', 'lat_pulldown']) {
      const text = (bySlug.get(slug) as { instructions?: string } | undefined)?.instructions ?? ''
      expect({ slug, long: text.length > 100 }).toEqual({ slug, long: true })
    }
  })

  it('states box heights in both inches and centimeters, like Drop Landing', () => {
    const plyoBoxes = EXERCISES.filter(
      (e) =>
        (e as { instructions?: string }).instructions &&
        ['box_jump', 'depth_jump', 'drop_landing'].includes(e.slug)
    )
    const oneSystem = plyoBoxes
      .filter(
        (e) => !/\d+-\d+ in \(\d+-\d+ cm\)/.test((e as { instructions?: string }).instructions!)
      )
      .map((e) => e.slug)
    expect(oneSystem).toEqual([])
  })
})

describe('cooldown by body region', () => {
  const cooldownOf = (t: ReturnType<typeof generateTemplate>) =>
    t.exercises.filter((e) => e.notes === 'Cooldown').map((e) => e.exerciseSlug)

  // Today's cooldowns for the days #395 leaves alone
  const UNCHANGED: Record<number, string> = {
    1: '90_90_hip_stretch', // Lower Body A
    3: 'hip_flexor_stretch', // Power & Conditioning
    4: '90_90_hip_stretch', // Lower Body B
    6: 'hip_flexor_stretch', // Full Body Athletic
  }
  const UPPER_DAYS = [2, 5]

  it('keeps the lower body, power and full body cooldowns as they were', () => {
    const wrong: string[] = []
    for (const t of everyTemplate()) {
      const expected = UNCHANGED[t.day]
      if (expected === undefined) continue
      const got = cooldownOf(t)
      if (got.length !== 1 || got[0] !== expected) wrong.push(`${label(t)}: ${got.join(', ')}`)
    }
    expect(wrong).toEqual([])
  })

  it('ends upper body days with an upper body stretch, never a hip one', () => {
    const wrong: string[] = []
    for (const t of everyTemplate()) {
      if (!UPPER_DAYS.includes(t.day)) continue
      const got = cooldownOf(t)
      const tags = got.length === 1 ? (bySlug.get(got[0])?.tags ?? []) : []
      const upper = tags.some((tag) => ['thoracic', 'upper_body', 'shoulder'].includes(tag))
      const lower = tags.some((tag) => ['hip', 'lower_body', 'hip_flexor'].includes(tag))
      if (!upper || lower) wrong.push(`${label(t)}: ${got.join(', ')}`)
    }
    expect(wrong).toEqual([])
  })

  it('keeps the hip flexor stretch out of upper body days altogether', () => {
    const wrong: string[] = []
    for (const t of everyTemplate())
      if (
        UPPER_DAYS.includes(t.day) &&
        t.exercises.some((e) => e.exerciseSlug === 'hip_flexor_stretch')
      )
        wrong.push(label(t))
    expect(wrong).toEqual([])
  })

  it('adds no cooldown to the all-mobility recovery day', () => {
    const wrong: string[] = []
    for (const t of everyTemplate()) if (t.day === 7 && cooldownOf(t).length) wrong.push(label(t))
    expect(wrong).toEqual([])
  })

  it('picks every cooldown from the exercise library', () => {
    const unknown = Object.values(COOLDOWN_BY_DAY_TYPE).filter((slug) => !bySlug.has(slug))
    expect(unknown).toEqual([])
  })
})
