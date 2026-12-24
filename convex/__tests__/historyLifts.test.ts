import { convexTest } from 'convex-test'
import schema from '../schema'
import { api } from '../_generated/api'
import { convexModules } from '../../jest/convexModules'
import type { Doc, Id } from '../_generated/dataModel'
import { generateTemplate } from '../generateTemplates'
import { ASSISTANCE_LIFTS } from '../gppWorkoutSessions'
import { CURRENT_DOSE_VERSION } from '../intensityScaling'
import { EXERCISES } from '../seedData'
import { MAX_HISTORY_LIFTS } from '../users'
import { isWarmupExercise } from '../../lib/executionOrder'

/**
 * What History's lifts are drawn from: each finished workout's heaviest logged
 * sets (`getHistoryRange`) and the athlete's own choice (`setHistoryLifts`).
 */
const modules = convexModules()
type Level = 'Novice' | 'Moderate' | 'Advanced'
type Session = Doc<'gpp_workout_sessions'>
type Log = Session['exercises'][number]
type Set = Log['sets'][number]

const set = (weight: number | undefined, repsCompleted?: number, more: Partial<Set> = {}): Set => ({
  completed: true,
  skipped: false,
  ...(weight === undefined ? {} : { weight }),
  ...(repsCompleted === undefined ? {} : { repsCompleted }),
  ...more,
})

/** Two athletes on one plan, "me" and "other", with the whole exercise catalog. */
async function setup(skillLevel: Level = 'Moderate', yearsOfExperience = 2) {
  const t = convexTest(schema, modules)
  const now = Date.now()
  const { ids, templateId, accounts } = await t.run(async (ctx) => {
    const ids: Record<string, Id<'exercises'>> = {}
    for (const { name, slug, tags, equipment, ...e } of EXERCISES) {
      const progressions = 'progressions' in e ? e.progressions : undefined
      ids[slug] = await ctx.db.insert('exercises', { name, slug, tags, equipment, progressions })
    }
    const sportId = await ctx.db.insert('sports', { name: 'Basketball', gppCategoryId: 2 })
    const plan = generateTemplate(2, 'GPP', skillLevel, 1, 1)
    const templateId = await ctx.db.insert('program_templates', {
      gppCategoryId: 2,
      phase: 'GPP',
      skillLevel,
      week: 1,
      day: 1,
      name: plan.name,
      estimatedDurationMinutes: 40,
      exercises: plan.exercises.map(({ exerciseSlug, ...row }) => ({
        ...row,
        exerciseId: ids[exerciseSlug],
      })),
    })
    const account = async (clerkId: string) => {
      const userId = await ctx.db.insert('users', {
        email: `${clerkId}@example.com`,
        name: 'Athlete',
        clerkId,
        createdAt: now,
        intakeCompletedAt: now,
      })
      const intakeResponseId = await ctx.db.insert('intake_responses', {
        userId,
        sportId,
        yearsOfExperience,
        preferredTrainingDaysPerWeek: 3,
        assignedGppCategoryId: 2,
        assignedSkillLevel: skillLevel,
        intakeType: 'initial',
        completedAt: now,
      })
      const program = () =>
        ctx.db.insert('user_programs', {
          userId,
          intakeResponseId,
          gppCategoryId: 2,
          skillLevel,
          ageGroup: '18-35',
          currentPhase: 'GPP',
          currentWeek: 1,
          currentDay: 1,
          phaseStartDate: now,
          createdAt: now,
          updatedAt: now,
        })
      return { userId, userProgramId: await program(), olderProgramId: await program() }
    }
    return { ids, templateId, accounts: { me: await account('me'), other: await account('other') } }
  })
  const as = (clerkId: string) => t.withIdentity({ subject: clerkId })
  const me = as('me')

  /** Saves a session as it is, with the records given as [slug, sets]. */
  const save = (
    log: [slug: string, sets: Set[], record?: Partial<Log>][],
    {
      who = 'me',
      older,
      ...session
    }: Partial<Session> & { who?: 'me' | 'other'; older?: true } = {}
  ) =>
    t.run((ctx) =>
      ctx.db.insert('gpp_workout_sessions', {
        userId: accounts[who].userId,
        userProgramId: older ? accounts[who].olderProgramId : accounts[who].userProgramId,
        templateId,
        status: 'completed',
        startedAt: now - 1000,
        completedAt: now,
        exercises: log.map(([slug, sets, record]) => ({
          exerciseId: ids[slug],
          completed: true,
          skipped: false,
          sets,
          ...record,
        })),
        scalingSnapshot: {
          categoryId: 2,
          phase: 'GPP',
          ageGroup: '18-35',
          yearsOfExperience,
          doseVersion: CURRENT_DOSE_VERSION,
        },
        ...session,
      })
    )
  const rows = (caller: Pick<typeof t, 'query'> = me) =>
    caller.query(api.gppWorkoutSessions.getHistoryRange, { from: now - 5000, to: Date.now() + 1 })
  /** The one session's lifts, as "slug weight×reps". */
  const lifts = async () => {
    const all = await rows()
    expect(all).toHaveLength(1)
    return all[0].lifts.map((l) => `${l.slug} ${l.weight}×${l.reps}${l.unit ? ` ${l.unit}` : ''}`)
  }
  return { t, ids, templateId, as, me, save, rows, lifts }
}

describe("a finished workout's lifts", () => {
  it('gives the heaviest set of each lift, with its id, slug and name', async () => {
    const { ids, save, rows } = await setup()
    await save([
      ['back_squat', [set(185, 8), set(205, 5), set(195, 6)]],
      ['bench_press', [set(135, 8)]],
    ])
    expect((await rows())[0].lifts).toEqual([
      { exerciseId: ids.back_squat, slug: 'back_squat', name: 'Back Squat', weight: 205, reps: 5 },
      {
        exerciseId: ids.bench_press,
        slug: 'bench_press',
        name: 'Bench Press',
        weight: 135,
        reps: 8,
      },
    ])
  })

  it('takes more reps between equal weights, whichever came first', async () => {
    const { save, lifts } = await setup()
    await save([
      ['back_squat', [set(205, 5), set(205, 8), set(205, 6)]],
      ['bench_press', [set(135, 8), set(135, 6)]],
    ])
    expect(await lifts()).toEqual(['back_squat 205×8', 'bench_press 135×8'])
  })

  it('keeps one entry for a lift done twice, the better of the two', async () => {
    const { save, lifts } = await setup()
    await save([
      ['back_squat', [set(185, 8)]],
      ['bench_press', [set(135, 8)]],
      ['back_squat', [set(225, 3)]],
      ['bench_press', [set(135, 5)]],
    ])
    expect(await lifts()).toEqual(['back_squat 225×3', 'bench_press 135×8'])
  })

  it('leaves out skipped and unlogged sets, warm-ups, and sets with no weight', async () => {
    const { save, lifts } = await setup()
    await save([
      ['dead_bug', [set(300, 5, { skipped: true })], { skipped: true }],
      ['back_squat', [set(185, 5), set(225, 5, { skipped: true })]],
      ['bench_press', [set(135, 8), set(155, 8, { completed: false })]],
      ['pull_up', [set(undefined, 8), set(0, 8)]],
      ['goblet_squat', [set(50, 8, { skipped: true })]],
    ])
    expect(await lifts()).toEqual(['back_squat 185×5', 'bench_press 135×8'])
  })

  it('leaves out the exercises where more weight is more help', async () => {
    const { save, lifts } = await setup()
    await save([...ASSISTANCE_LIFTS, 'weighted_pull_up'].map((slug) => [slug, [set(40, 8)]]))
    expect(await lifts()).toEqual(['weighted_pull_up 40×8'])
    const known = new Set(EXERCISES.map(({ slug }) => slug))
    expect([...ASSISTANCE_LIFTS].filter((slug) => !known.has(slug))).toEqual([])
  })

  it('says what a count is when it is not reps', async () => {
    const { save, lifts } = await setup()
    await save([
      ['farmers_carry', [set(70, 20)]],
      ['plank', [set(25, 40)]],
      ['back_squat', [set(185, undefined, { durationSeconds: 30 })]],
      ['bench_press', [set(135)]],
    ])
    expect(await lifts()).toEqual([
      'farmers_carry 70×20 meters',
      'plank 25×40 seconds',
      'back_squat 185×30 seconds',
      'bench_press 135×0',
    ])
  })

  it('reads a session from before the scaling snapshot: a carry in reps, a hold in seconds', async () => {
    const { save, lifts } = await setup()
    await save(
      [
        ['farmers_carry', [set(70, 20)]],
        ['plank', [set(25, 40)]],
      ],
      { scalingSnapshot: undefined }
    )
    expect(await lifts()).toEqual(['farmers_carry 70×20', 'plank 25×40 seconds'])
  })

  it('is empty for a workout not finished, whatever it logged', async () => {
    const { save, rows } = await setup()
    const log = [['back_squat', [set(185, 5)]]] as [string, Set[]][]
    await save(log, { status: 'in_progress', completedAt: undefined })
    await save(log, { status: 'abandoned', completedAt: undefined })
    expect((await rows()).map((row) => row.lifts)).toEqual([[], []])
  })

  it('covers every program of the athlete, and nobody else', async () => {
    const { t, save, rows } = await setup()
    await save([['back_squat', [set(185, 5)]]])
    await save([['back_squat', [set(165, 5)]]], { older: true })
    await save([['back_squat', [set(405, 5)]]], { who: 'other' })
    const mine = await rows()
    expect(mine.map((row) => row.lifts[0].weight).sort()).toEqual([165, 185])
    expect(new Set(mine.map((row) => row.userProgramId)).size).toBe(2)
    expect(await rows(t)).toEqual([])
  })
})

describe('the lifts are the ones really done, from Start to finish', () => {
  /** Does the plan's first workout, every main set at 10 lb more than the last, from 50. */
  async function train(level: Level, years: number, home?: string[]) {
    const s = await setup(level, years)
    const { sessionId } = await s.me.mutation(api.gppWorkoutSessions.startSession, {
      templateId: s.templateId,
      ...(home ? { equipmentSetup: { mode: 'home' as const, gear: home } } : {}),
    })
    const session = (await s.t.run((ctx) => ctx.db.get(sessionId)))!
    const slugOf = new Map(Object.entries(s.ids).map(([slug, id]) => [id, slug]))
    const plan = (await s.t.run((ctx) => ctx.db.get(s.templateId)))!.exercises
    await s.me.mutation(api.gppWorkoutSessions.completeSession, {
      sessionId,
      // As the workout screen saves them: a warm-up completed and skipped
      exercises: session.exercises.map((record, index) =>
        isWarmupExercise(plan[index])
          ? { ...record, completed: true, skipped: true }
          : { ...record, completed: true, sets: record.sets.map((_, i) => set(50 + 10 * i, 8)) }
      ),
    })
    const review = await s.me.query(api.gppWorkoutSessions.getCompletedSessionReview, { sessionId })
    const done = review!.exercises.map((lift) => slugOf.get(lift.exerciseId)!)
    const [row] = await s.rows()
    return { done, lifts: row.lifts, setsOf: review!.exercises.map((lift) => lift.sets.length) }
  }

  it.each<[string, Level, number]>([
    ['an advanced', 'Advanced', 6],
    ['a beginner', 'Novice', 0],
  ])("%s athlete's workout gives the lifts its own review lists", async (_, level, years) => {
    const { done, lifts, setsOf } = await train(level, years)
    const expected = done.flatMap((slug, i) =>
      ASSISTANCE_LIFTS.has(slug) ? [] : [[slug, 40 + 10 * setsOf[i]]]
    )
    expect(expected.length).toBeGreaterThan(2)
    expect(lifts.map((lift) => [lift.slug, lift.weight])).toEqual(expected)
  })

  it('a home workout gives the swaps, not the gym lifts they replaced', async () => {
    const gym = await train('Advanced', 6)
    const home = await train('Advanced', 6, ['dumbbell'])
    const slugs = home.lifts.map((lift) => lift.slug)
    expect(slugs).toEqual(home.done.filter((slug) => !ASSISTANCE_LIFTS.has(slug)))
    const replaced = gym.done.filter((slug) => !home.done.includes(slug))
    expect(replaced.length).toBeGreaterThan(0)
    expect(slugs.filter((slug) => replaced.includes(slug))).toEqual([])
  })
})

describe('setHistoryLifts', () => {
  const expectedClerkId = 'me'
  const chosen = async (caller: Awaited<ReturnType<typeof setup>>['me']) =>
    (await caller.query(api.gppWorkoutSessions.getHistoryOutline, {}))?.chosenLifts

  it('keeps the order picked, and tells never chosen from none ticked', async () => {
    const { ids, me, as } = await setup()
    const save = (exerciseIds: Id<'exercises'>[]) =>
      me.mutation(api.users.setHistoryLifts, { exerciseIds, expectedClerkId })
    expect(await chosen(me)).toBeNull()
    await save([ids.goblet_squat, ids.back_squat, ids.goblet_squat])
    expect(await chosen(me)).toEqual([ids.goblet_squat, ids.back_squat])
    await save([])
    expect(await chosen(me)).toEqual([])
    expect(await chosen(as('other'))).toBeNull()
  })

  it('drops an exercise that is gone, so the next tick still saves', async () => {
    const { t, ids, me } = await setup()
    const save = (exerciseIds: Id<'exercises'>[]) =>
      me.mutation(api.users.setHistoryLifts, { exerciseIds, expectedClerkId })
    await save([ids.back_squat, ids.bench_press])
    await t.run((ctx) => ctx.db.delete(ids.bench_press))
    await save([ids.back_squat, ids.bench_press, ids.goblet_squat])
    expect(await chosen(me)).toEqual([ids.back_squat, ids.goblet_squat])
  })

  it('takes the whole catalog, and refuses a list longer than any screen could send', async () => {
    const { ids, me } = await setup()
    const all = Object.values(ids)
    await me.mutation(api.users.setHistoryLifts, { exerciseIds: all, expectedClerkId })
    expect(await chosen(me)).toHaveLength(EXERCISES.length)
    await expect(
      me.mutation(api.users.setHistoryLifts, {
        exerciseIds: Array.from({ length: MAX_HISTORY_LIFTS + 1 }, () => ids.back_squat),
        expectedClerkId,
      })
    ).rejects.toThrow('Too many')
  })

  it('refuses when signed out, or when the choice was for another account', async () => {
    const { t, ids, me } = await setup()
    const exerciseIds = [ids.back_squat]
    await expect(
      t.mutation(api.users.setHistoryLifts, { exerciseIds, expectedClerkId })
    ).rejects.toThrow('Not authenticated')
    await expect(
      me.mutation(api.users.setHistoryLifts, { exerciseIds, expectedClerkId: 'other' })
    ).rejects.toThrow()
    expect(await chosen(me)).toBeNull()
  })
})
