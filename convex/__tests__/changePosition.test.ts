import { convexTest } from 'convex-test'
import { ConvexError } from 'convex/values'
import { api, internal } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import schema from '../schema'
import { CATEGORY, positionQuestion } from '../../lib/positions'
import { knownSportSlug } from '../../lib/sportTokens'
import { convexModules } from '../../jest/convexModules'
import { at, clock, setup as setupDays, useClock } from '../../jest/trainingDaysFixture'
import { CATEGORY_UNAVAILABLE_MESSAGE } from '../programShape'
import { SPORTS } from '../seedData'

useClock()

type Ctx = Parameters<Parameters<ReturnType<typeof convexTest>['run']>[0]>[0]

/** Workouts for the categories, named "Speed W1D2" in Build. */
async function addWorkouts(
  t: ReturnType<typeof convexTest>,
  categories: Record<string, number>,
  levels: readonly ('Novice' | 'Moderate' | 'Advanced')[] = ['Moderate', 'Advanced']
) {
  const templates: Record<string, Id<'program_templates'>> = {}
  await t.run(async (ctx: Ctx) => {
    const exercise = await ctx.db.query('exercises').first()
    const exerciseId =
      exercise?._id ??
      (await ctx.db.insert('exercises', { name: 'Lunge', slug: 'lunge', tags: ['lunge'] }))
    for (const [category, gppCategoryId] of Object.entries(categories))
      for (const skillLevel of levels)
        for (const phase of ['GPP', 'SPP', 'SSP'] as const)
          for (let week = 1; week <= 4; week++)
            for (let day = 1; day <= 7; day++) {
              const name = `${category} ${phase === 'GPP' ? '' : `${phase} `}W${week}D${day}`
              const id = await ctx.db.insert('program_templates', {
                gppCategoryId,
                phase,
                skillLevel,
                week,
                day,
                name,
                estimatedDurationMinutes: 30,
                exercises: [
                  {
                    exerciseId,
                    sets: 1,
                    reps: '8',
                    restSeconds: 60,
                    orderIndex: 0,
                    section: 'main',
                  },
                ],
              })
              if (skillLevel === 'Moderate') templates[name] = id
            }
  })
  return templates
}

const NEW = { Speed: CATEGORY.speed, Defense: CATEGORY.defense, Keeper: CATEGORY.keeper }

/** A basketball athlete with no position yet, from Monday, January 7. The sport trains Power. */
async function setup({ loaded = true } = {}) {
  const plan = await setupDays(undefined)
  const { t, me } = plan
  if (loaded) {
    const added = await addWorkouts(t, { Strength: CATEGORY.strength, ...NEW })
    Object.assign(plan.templates, added)
  }
  const { userId } = await plan.program()
  const changeTo = (position: string | null, on = 8) => {
    clock.now = at(on, 15)
    return me.mutation(api.userPrograms.changePosition, { position, expectedUserId: userId })
  }
  const everything = () =>
    t.run(async (ctx) => ({
      programs: await ctx.db.query('user_programs').collect(),
      intakes: await ctx.db.query('intake_responses').collect(),
      sessions: await ctx.db.query('gpp_workout_sessions').collect(),
      overrides: await ctx.db.query('user_schedule_overrides').collect(),
      maxes: await ctx.db.query('user_maxes').collect(),
    }))
  const firstWeek = async (on: number) => (await plan.lines(on)).slice(0, 3)
  return { ...plan, userId, changeTo, everything, firstWeek }
}

const refusal = async (call: Promise<unknown>) => {
  const error = await call.then(
    () => null,
    (e: unknown) => e
  )
  expect(error).toBeInstanceOf(ConvexError)
  return JSON.parse((error as ConvexError<string>).data)
}

describe('changePosition: who may call it, and with what', () => {
  it('refuses a signed-out caller and another account', async () => {
    const { t, userId, everything } = await setup()
    await t.run((ctx) =>
      ctx.db.insert('users', {
        email: 'o@example.com',
        name: 'O',
        clerkId: 'clerk_o',
        role: 'client',
        createdAt: clock.now,
      })
    )
    const before = await everything()
    const args = { position: 'guard', expectedUserId: userId }
    await expect(t.mutation(api.userPrograms.changePosition, args)).rejects.toThrow()
    const other = t.withIdentity({ subject: 'clerk_o', email: 'o@example.com' })
    expect(await refusal(other.mutation(api.userPrograms.changePosition, args))).toBe(
      'This change was for another account.'
    )
    expect(await everything()).toEqual(before)
  })

  it('needs a training plan', async () => {
    const { t, programId, changeTo } = await setup()
    await t.run((ctx) => ctx.db.delete(programId))
    expect(await refusal(changeTo('guard'))).toBe(
      'You need a training plan before you can change this.'
    )
  })

  it("refuses another sport's position", async () => {
    const { changeTo, everything } = await setup()
    const before = await everything()
    expect(await refusal(changeTo('striker'))).toBe('Your sport doesn’t have that choice.')
    expect(await everything()).toEqual(before)
  })

  it('changes nothing for a sport that asks nothing, even after its category moved', async () => {
    const { t, userId, changeTo, everything } = await setup()
    await t.run(async (ctx) => {
      const program = await ctx.db
        .query('user_programs')
        .filter((q) => q.eq(q.field('userId'), userId))
        .first()
      const intake = await ctx.db.get(program!.intakeResponseId)
      await ctx.db.patch(intake!.sportId, { name: 'Badminton', gppCategoryId: CATEGORY.speed })
    })
    const before = await everything()
    expect(await changeTo(null)).toEqual({ changed: false, gppCategoryId: CATEGORY.power })
    expect(await changeTo('guard')).toEqual({ changed: false, gppCategoryId: CATEGORY.power })
    expect(await everything()).toEqual(before)
  })

  it('changes nothing while the workouts are not loaded', async () => {
    const { changeTo, everything } = await setup({ loaded: false })
    const before = await everything()
    expect(await refusal(changeTo('guard'))).toBe(CATEGORY_UNAVAILABLE_MESSAGE)
    expect(await everything()).toEqual(before)
  })
})

describe('changePosition: what moves and what stays', () => {
  it('changes only the category and the position', async () => {
    const athlete = await setup()
    const { t, userId, changeTo, everything, train } = athlete
    await t.run(async (ctx) => {
      const exercise = (await ctx.db.query('exercises').first())!
      await ctx.db.insert('user_maxes', {
        userId,
        exerciseId: exercise._id,
        oneRepMax: 200,
        source: 'user_input',
        recordedAt: clock.now,
      })
    })
    await train('W1D1', 7)
    const before = await everything()

    expect(await changeTo('guard')).toEqual({ changed: true, gppCategoryId: CATEGORY.speed })
    expect(await everything()).toEqual({
      ...before,
      programs: [
        {
          ...before.programs[0],
          gppCategoryId: CATEGORY.speed,
          position: 'guard',
          updatedAt: expect.any(Number),
        },
      ],
    })
  })

  it('writes nothing for the answer on file, and only the position when the category matches', async () => {
    const { changeTo, everything, program } = await setup()
    const before = await everything()
    expect(await changeTo(null)).toEqual({ changed: false, gppCategoryId: CATEGORY.power })
    expect(await everything()).toEqual(before)

    expect(await changeTo('forward')).toEqual({ changed: true, gppCategoryId: CATEGORY.power })
    expect(await program()).toMatchObject({ position: 'forward', gppCategoryId: CATEGORY.power })
    expect(await changeTo('forward', 9)).toMatchObject({ changed: false })
  })

  it.each(['saved', 'never saved'])(
    'keeps finished workouts done when their slot was %s, and starts with the next one',
    async (slot) => {
      const athlete = await setup()
      await athlete.train('W1D1', 7)
      if (slot === 'never saved') await athlete.forgetSlots()
      await athlete.changeTo('guard')
      expect(await athlete.firstWeek(8)).toEqual(['7 W1D1 done', '9 Speed W1D2', '11 Speed W1D3'])
      expect((await athlete.today(9))?.name).toBe('Speed W1D2')

      // Two more changes, with a workout done in each category
      if (slot === 'saved') {
        await athlete.train('Speed W1D2', 9)
        await athlete.changeTo('center', 10)
        await athlete.train('Strength W1D3', 11)
        expect(await athlete.firstWeek(11)).toEqual([
          '7 W1D1 done',
          '9 Speed W1D2 done',
          '11 Strength W1D3 done',
        ])
        expect(await athlete.cursor()).toBe('GPP 2.1')
      }

      // "Not sure yet" goes back to the sport's own category
      await athlete.changeTo(null, 11)
      expect((await athlete.program()).position).toBeUndefined()
      const later = (await athlete.shown(11)).filter((w) => !w.isCompleted)
      expect(later.length).toBeGreaterThan(30)
      expect(later.filter((w) => /Speed|Strength/.test(w.name))).toEqual([])
    }
  )

  it('leaves an open workout as it was, and finishes it in its slot', async () => {
    const athlete = await setup()
    const { sessionId } = await athlete.start('W1D1', 7)
    await athlete.changeTo('guard')
    expect(await athlete.today(8)).toMatchObject({ name: 'W1D1', _isInProgress: true })
    await athlete.finish(sessionId)
    expect(await athlete.firstWeek(8)).toEqual(['8 W1D1 done', '9 Speed W1D2', '11 Speed W1D3'])
    expect(await athlete.cursor()).toBe('GPP 1.2')
  })

  it('gives a discarded workout its slot back in the new category', async () => {
    const athlete = await setup()
    const { sessionId } = await athlete.start('W1D1', 7)
    await athlete.changeTo('guard')
    await athlete.me.mutation(api.gppWorkoutSessions.abandonSession, { sessionId })
    expect((await athlete.today(8))?.name).toBe('Speed W1D1')
  })

  it("keeps the athlete's swaps", async () => {
    const athlete = await setup()
    await athlete.swap({ W1D2: 'W1D3', W1D3: 'W1D2' })
    await athlete.train('W1D1', 7)
    await athlete.changeTo('guard')
    expect(await athlete.firstWeek(8)).toEqual(['7 W1D1 done', '9 Speed W1D3', '11 Speed W1D2'])
  })

  it('keeps the position through an experience change', async () => {
    const athlete = await setup()
    await athlete.changeTo('guard')
    await athlete.me.mutation(api.userPrograms.changeExperience, {
      experience: '3+',
      expectedUserId: athlete.userId,
    })
    expect(await athlete.program()).toMatchObject({
      position: 'guard',
      gppCategoryId: CATEGORY.speed,
      skillLevel: 'Advanced',
    })
    expect((await athlete.everything()).intakes.at(-1)).toMatchObject({
      position: 'guard',
      assignedGppCategoryId: CATEGORY.speed,
    })
  })
})

describe('when the app may ask', () => {
  it('Profile asks only once the workouts are loaded, and says what is saved', async () => {
    const early = await setup({ loaded: false })
    const state = (athlete: Awaited<ReturnType<typeof setup>>) =>
      athlete.me.query(api.userPrograms.getCurrentProgramState, {})
    expect(await state(early)).toMatchObject({ asksPosition: false, position: null })
    const athlete = await setup()
    expect(await state(athlete)).toMatchObject({ asksPosition: true, position: null })
    await athlete.changeTo('guard')
    expect(await state(athlete)).toMatchObject({ asksPosition: true, position: 'guard' })
  })

  it('the sport list asks for the sports with positions once every new category is loaded', async () => {
    const t = convexTest(schema, convexModules())
    await t.mutation(internal.seed.seedSports, {})
    const asking = async () =>
      (await t.query(api.sports.list, {})).filter((s) => s.asksPosition).map((s) => s.name)
    expect(await asking()).toEqual([])
    await addWorkouts(t, { Speed: CATEGORY.speed, Defense: CATEGORY.defense })
    expect(await asking()).toEqual([])
    await addWorkouts(t, { Keeper: CATEGORY.keeper })
    expect(await asking()).toEqual(
      SPORTS.map((s) => s.name)
        .filter((name) => positionQuestion(knownSportSlug(name)))
        .sort((a, b) => a.localeCompare(b))
    )
  })
})

describe('the intake', () => {
  async function intake(sportName: string, position?: string) {
    const t = convexTest(schema, convexModules())
    await t.mutation(internal.seed.seedSports, {})
    await addWorkouts(t, { Endurance: 1, Power: 2, Rotation: 3, Strength: 4, ...NEW }, [
      'Novice',
      'Advanced',
    ])
    await t.run((ctx) =>
      ctx.db.insert('users', {
        clerkId: 'clerk_n',
        email: 'n@example.com',
        name: 'N',
        role: 'client',
        createdAt: 0,
      })
    )
    const sport = (await t.query(api.sports.list, {})).find((s) => s.name === sportName)!
    const me = t.withIdentity({ subject: 'clerk_n' })
    const complete = () =>
      me.mutation(api.userPrograms.completeIntake, {
        sportId: sport._id,
        position,
        yearsOfExperience: 0,
        preferredTrainingDaysPerWeek: 3,
        selectedTrainingDays: [1, 3, 5],
        ageGroup: '18-35',
      })
    const saved = await complete()
    const rows = await t.run(async (ctx) => ({
      program: (await ctx.db.query('user_programs').first())!,
      intake: (await ctx.db.query('intake_responses').first())!,
    }))
    return { saved, ...rows }
  }

  it.each([
    ['Soccer', 'striker', CATEGORY.speed],
    ['Soccer', 'goalkeeper', CATEGORY.keeper],
    ['Soccer', 'defender', CATEGORY.defense],
    ['Football', 'quarterback', CATEGORY.rotation],
  ] as const)('%s, %s', async (sport, position, category) => {
    const { saved, program, intake: row } = await intake(sport, position)
    expect(saved.gppCategoryId).toBe(category)
    expect(program).toMatchObject({ position, gppCategoryId: category })
    expect(row).toMatchObject({ position, assignedGppCategoryId: category })
  })

  it.each([undefined, 'quarterback'])(
    "gives a soccer athlete who answers %s the sport's own category",
    async (position) => {
      const { program, intake: row } = await intake('Soccer', position)
      const own = SPORTS.find((s) => s.name === 'Soccer')!.gppCategoryId
      expect([program.gppCategoryId, program.position]).toEqual([own, undefined])
      expect([row.assignedGppCategoryId, row.position]).toEqual([own, undefined])
    }
  )
})

describe('updateSportCategories', () => {
  it('waits for the workouts, then moves the sports that changed, once', async () => {
    const t = convexTest(schema, convexModules())
    await t.run(async (ctx) => {
      for (const sport of SPORTS)
        await ctx.db.insert('sports', {
          ...sport,
          gppCategoryId: sport.name === 'Badminton' ? 3 : sport.gppCategoryId,
        })
    })
    await expect(t.mutation(internal.seed.updateSportCategories, {})).rejects.toThrow('Load')
    await addWorkouts(t, NEW)
    expect(await t.mutation(internal.seed.updateSportCategories, {})).toEqual({
      categories: 7,
      moved: ['Badminton'],
    })
    expect(await t.mutation(internal.seed.updateSportCategories, {})).toEqual({
      categories: 0,
      moved: [],
    })
  })
})
