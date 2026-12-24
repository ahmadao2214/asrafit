import { convexTest } from 'convex-test'
import { convexModules } from '../../jest/convexModules'
import { internal } from '../_generated/api'
import schema from '../schema'
import { getExerciseDose } from '../intensityScaling'
import { EXERCISES, INSTRUCTION_BACKFILL_SLUGS, REPLACED_INSTRUCTIONS } from '../seedData'
import { HOME_SWAPS, POWER_DAY_SWAPS } from '../equipmentCatalog'
import { alternatives } from '../exerciseSelection'
import { coachingCues } from '../../lib/workoutScreens'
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

const CATEGORIES: GppCategoryId[] = [1, 2, 3, 4, 5, 6, 7]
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
        const text = bySlug.get(row.exerciseSlug)?.instructions
        if (!text?.trim()) missing.add(row.exerciseSlug)
      }
    expect([...missing].sort()).toEqual([])
  })

  /** Exercises from these templates, or the versions and Home swaps picked for them, with under three tips. */
  const shortOfTips = (slugs: Iterable<string>) => {
    const picked = new Set<string>()
    for (const slug of slugs) {
      const { easier, harder } =
        (bySlug.get(slug) as { progressions?: { easier?: string; harder?: string } })
          ?.progressions ?? {}
      for (const one of [slug, easier, harder, ...(alternatives[slug] ?? [])])
        if (one) picked.add(one)
    }
    const reachable = new Set(picked)
    for (const slug of picked)
      for (const swaps of [HOME_SWAPS, POWER_DAY_SWAPS])
        for (const target of swaps[slug] ?? []) reachable.add(target)
    expect(reachable.size).toBeGreaterThan(0)
    return [...reachable]
      .filter((slug) => coachingCues(bySlug.get(slug)?.instructions).length < 3)
      .sort()
  }

  it('gives every exercise a program can prescribe at least three form tips', () => {
    const slugs = new Set<string>()
    for (const template of everyTemplate())
      for (const row of template.exercises) slugs.add(row.exerciseSlug)
    expect(shortOfTips(slugs)).toEqual([])
  })

  it.each(['seedSampleTemplate', 'seedAllSkillLevelTemplates', 'seedBasketballProgram'] as const)(
    'gives the exercises from %s at least three form tips too',
    async (source) => {
      const t = convexTest(schema, convexModules())
      await t.mutation(internal.seed.seedExercises, {})
      await t.mutation(internal.seed[source], {})
      const slugs = await t.run(async (ctx) => {
        const exercises = await ctx.db.query('exercises').collect()
        const slugOf = new Map(exercises.map((e) => [e._id, e.slug]))
        const templates = await ctx.db.query('program_templates').collect()
        return templates.flatMap((one) => one.exercises.map((row) => slugOf.get(row.exerciseId)!))
      })
      expect(shortOfTips(slugs)).toEqual([])
    }
  )

  it('names Box Jump and Lat Pulldown, the two Greg found blank', () => {
    for (const slug of ['box_jump', 'lat_pulldown']) {
      const text = bySlug.get(slug)?.instructions ?? ''
      expect({ slug, long: text.length > 100 }).toEqual({ slug, long: true })
    }
  })

  it('cues the hands-and-knees Thoracic Rotation shown in the demo', () => {
    const cues = bySlug.get('thoracic_rotation')?.instructions ?? ''
    expect(cues).toMatch(/hands and knees/i)
    expect(cues).toMatch(/hand behind your head/i)
    expect(cues).toMatch(/elbow toward the ceiling/i)
  })

  it('states box heights in both inches and centimeters, like Drop Landing', () => {
    const oneSystem = ['box_jump', 'depth_jump', 'drop_landing'].filter(
      (slug) => !/\d+-\d+ in \(\d+-\d+ cm\)/.test(bySlug.get(slug)?.instructions ?? '')
    )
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

describe('instructions for existing exercise rows', () => {
  it('preserves the dose, including tempo and per-side timing, across every profile', () => {
    const slugs = [...INSTRUCTION_BACKFILL_SLUGS, ...Object.keys(REPLACED_INSTRUCTIONS)]
    const changedFromBlank = new Set<string>()
    for (const slug of slugs) {
      const exercise = bySlug.get(slug)!
      expect(exercise.instructions?.trim()).toBeTruthy()
      for (const categoryId of CATEGORIES)
        for (const phase of PHASES)
          for (const ageGroup of ['14-17', '18-35', '36+'] as const)
            for (const yearsOfExperience of [0, 1, 2, 6]) {
              const doseWith = (instructions: string | undefined) => ({
                slug,
                ...getExerciseDose({
                  categoryId,
                  phase,
                  ageGroup,
                  yearsOfExperience,
                  exercise: { ...exercise, instructions },
                }),
              })
              const after = doseWith(exercise.instructions)
              const old = REPLACED_INSTRUCTIONS[slug]
              if (old) expect(after).toEqual(doseWith(old))
              const blank = doseWith(undefined)
              if (JSON.stringify(after) !== JSON.stringify(blank)) changedFromBlank.add(slug)
            }
    }
    // Its old text timed the landing too ("stick each landing for 2 seconds"), so only a
    // row that lost its text gains that dose back. The leg curl's old text asked for a
    // controlled return too.
    expect([...changedFromBlank]).toEqual(['deceleration_skater_jump', 'hamstring_curl'])
  })

  it('previews by default, fills blanks once and preserves coach edits and unrelated rows', async () => {
    const t = convexTest(schema, convexModules())
    const ids = await t.run(async (ctx) => {
      const box = { name: 'Box Jump', slug: 'box_jump', tags: ['power'] }
      return [
        await ctx.db.insert('exercises', box),
        await ctx.db.insert('exercises', { ...box, instructions: '  ' }),
        await ctx.db.insert('exercises', { ...box, instructions: 'Coach notes' }),
        await ctx.db.insert('exercises', { name: 'Bench Press', slug: 'bench_press', tags: [] }),
      ]
    })
    const read = () => t.run((ctx) => Promise.all(ids.map((id) => ctx.db.get(id))))
    const before = await read()
    const fill = internal.seed.fillExerciseInstructions
    expect(await t.mutation(fill, {})).toEqual({ dryRun: true, changed: ['box_jump', 'box_jump'] })
    expect(await read()).toEqual(before)
    await t.mutation(fill, { dryRun: false })
    const instructions = bySlug.get('box_jump')!.instructions
    expect(await read()).toEqual(before.map((row, i) => (i < 2 ? { ...row, instructions } : row)))
    expect((await t.mutation(fill, { dryRun: false })).changed).toEqual([])
  })
  it('replaces the old seed text of a rewritten exercise, and leaves a coach edit', async () => {
    const t = convexTest(schema, convexModules())
    const jog = { name: 'Jog', slug: 'jog', tags: [] }
    const old = REPLACED_INSTRUCTIONS.jog
    const ids = await t.run(async (ctx) => [
      await ctx.db.insert('exercises', { ...jog, instructions: old }),
      await ctx.db.insert('exercises', jog),
      await ctx.db.insert('exercises', { ...jog, instructions: `${old} Coach notes.` }),
    ])
    const read = () =>
      t.run((ctx) =>
        Promise.all(ids.map(async (id) => (await ctx.db.get(id))?.instructions ?? null))
      )
    const fill = internal.seed.fillExerciseInstructions
    expect((await t.mutation(fill, {})).changed).toEqual(['jog', 'jog'])
    expect(await read()).toEqual([old, null, `${old} Coach notes.`])
    await t.mutation(fill, { dryRun: false })
    const now = bySlug.get('jog')!.instructions
    expect(await read()).toEqual([now, now, `${old} Coach notes.`])
    expect((await t.mutation(fill, { dryRun: false })).changed).toEqual([])
  })
})
