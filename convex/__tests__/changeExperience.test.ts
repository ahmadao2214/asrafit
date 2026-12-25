import { ConvexError } from 'convex/values'
import { api, internal } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { LEVEL_UNAVAILABLE_MESSAGE, skillLevelFromYears } from '../programShape'
import { YEARS_CHOICES, yearsForChoice, type YearsChoice } from '../../lib/firstRun'
import { seasonSource } from '../../lib/sportScreen'
import {
  at,
  clock,
  dayOf,
  FOUR_FROM_WEEK_3,
  setup as setupDays,
  useClock,
} from '../../jest/trainingDaysFixture'

useClock()

/** A Moderate athlete ("1–2 years") from Monday, January 7, with a plan at every level. */
async function setup(sets?: Parameters<typeof setupDays>[0]) {
  const plan = await setupDays(sets, { otherLevels: ['Novice', 'Advanced'] })
  const { t, me, programId } = plan
  const { userId } = await plan.program()
  const change = async (experience: YearsChoice, on = 8) => {
    clock.now = at(on, 15)
    return me.mutation(api.userPrograms.changeExperience, { experience, expectedUserId: userId })
  }
  const all = <T extends 'intake_responses' | 'gpp_workout_sessions' | 'user_maxes'>(table: T) =>
    t.run((ctx) => ctx.db.query(table).collect())
  const overrides = () => t.run((ctx) => ctx.db.query('user_schedule_overrides').first())
  const everything = () =>
    t.run(async (ctx) => ({
      users: await ctx.db.query('users').collect(),
      programs: await ctx.db.query('user_programs').collect(),
      intakes: await ctx.db.query('intake_responses').collect(),
      sessions: await ctx.db.query('gpp_workout_sessions').collect(),
      overrides: await ctx.db.query('user_schedule_overrides').collect(),
    }))
  const openWorkout = (name: string, on: number) =>
    me.query(api.programTemplates.getWorkoutWithScaling, {
      templateId: plan.templates[name],
      ...dayOf(on),
    })
  return { ...plan, userId, programId, changeTo: change, all, overrides, everything, openWorkout }
}
type Athlete = Awaited<ReturnType<typeof setup>>

const firstWeek = async (athlete: Athlete, on: number) => (await athlete.lines(on)).slice(0, 3)
/** The message the app shows. convex-test hands a ConvexError's data back as JSON. */
const refusal = async (call: Promise<unknown>) => {
  const error = await call.then(
    () => null,
    (e: unknown) => e
  )
  expect(error).toBeInstanceOf(ConvexError)
  return JSON.parse((error as ConvexError<string>).data)
}

describe('changeExperience: who may call it', () => {
  it('refuses a signed-out caller, and one with no account row', async () => {
    const { t, userId, everything } = await setup()
    const before = await everything()
    const args = { experience: '3+' as const, expectedUserId: userId }
    await expect(t.mutation(api.userPrograms.changeExperience, args)).rejects.toThrow()
    const stranger = t.withIdentity({ subject: 'clerk_x', email: 'x@example.com' })
    await expect(stranger.mutation(api.userPrograms.changeExperience, args)).rejects.toThrow()
    expect(await everything()).toEqual(before)
  })

  it("refuses a save meant for another account, and changes neither athlete's plan", async () => {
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
    const other = t.withIdentity({ subject: 'clerk_o', email: 'o@example.com' })
    const save = other.mutation(api.userPrograms.changeExperience, {
      experience: '3+',
      expectedUserId: userId,
    })
    expect(await refusal(save)).toBe('This change was for another account.')
    expect(await everything()).toEqual(before)
  })

  it('needs a training plan', async () => {
    const { t, programId, changeTo, all } = await setup()
    await t.run((ctx) => ctx.db.delete(programId))
    expect(await refusal(changeTo('3+'))).toBe(
      'You need a training plan before you can change this.'
    )
    expect(await all('intake_responses')).toHaveLength(1)
  })
})

describe('changeExperience: the answer and the level', () => {
  const choices = YEARS_CHOICES.map((c) => c.value)
  const moves = choices.flatMap((from) => choices.map((to) => [from, to] as const))

  it.each(moves)('from %s to %s', async (from, to) => {
    const { changeTo, program, all, today } = await setup()
    await changeTo(from)
    const rows = (await all('intake_responses')).length
    const [before, after] = [from, to].map((c) => skillLevelFromYears(yearsForChoice(c)))

    expect(await changeTo(to, 9)).toEqual({
      changed: from !== to,
      previousSkillLevel: before,
      skillLevel: after,
    })
    expect((await program()).skillLevel).toBe(after)
    expect(await today(9)).toMatchObject({ skillLevel: after, week: 1, day: 1 })
    const intakes = await all('intake_responses')
    expect(intakes).toHaveLength(rows + (from === to ? 0 : 1))
    if (from !== to) {
      expect(intakes.at(-1)).toMatchObject({
        intakeType: 'correction',
        yearsOfExperience: yearsForChoice(to),
        assignedSkillLevel: after,
        previousSkillLevel: before,
        skillLevelChanged: true,
      })
    }
  })

  it('writes nothing for the answer already on file, however exactly it was stored', async () => {
    const { t, changeTo, everything, program } = await setup()
    const { intakeResponseId } = await program()
    // The fixture's two years read as "1–2 years"; older intakes also stored 0.5
    for (const [years, choice] of [
      [2, '1-2'],
      [0.5, 'new'],
      [7, '3+'],
    ] as const) {
      await t.run((ctx) => ctx.db.patch(intakeResponseId, { yearsOfExperience: years }))
      const before = await everything()
      expect((await changeTo(choice)).changed).toBe(false)
      expect(await everything()).toEqual(before)
    }
  })

  it('is safe to send twice', async () => {
    const { changeTo, everything } = await setup()
    await changeTo('3+')
    const once = await everything()
    expect((await changeTo('3+', 9)).changed).toBe(false)
    expect(await everything()).toEqual(once)
  })

  it('saves the years alone when the level already matches them', async () => {
    // Moved up at a check-in: Moderate, though the answer still says new
    const { t, changeTo, program, everything } = await setup()
    const { intakeResponseId } = await program()
    await t.run((ctx) => ctx.db.patch(intakeResponseId, { yearsOfExperience: 0 }))
    const { programs } = await everything()
    expect(await changeTo('1-2')).toEqual({
      changed: true,
      previousSkillLevel: 'Moderate',
      skillLevel: 'Moderate',
    })
    const after = await everything()
    expect(after.programs).toEqual(programs)
    expect(after.intakes.at(-1)).toMatchObject({ yearsOfExperience: 1, skillLevelChanged: false })
  })
})

describe('changeExperience: what stays', () => {
  it('keeps the place in the program, the days, the season, the maxes and the finished logs', async () => {
    const athlete = await setup([FOUR_FROM_WEEK_3])
    const { t, me, train, changeTo, program, all, userId } = athlete
    const { intakeResponseId } = await program()
    await t.run(async (ctx) => {
      await ctx.db.patch(intakeResponseId, { weeksUntilSeason: 10 })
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
    const before = await program()
    const [sessions, maxes, intakes] = [
      await all('gpp_workout_sessions'),
      await all('user_maxes'),
      await all('intake_responses'),
    ]
    const seasonNow = async () =>
      seasonSource((await me.query(api.userPrograms.getIntakeHistory, {}))!)
    const season = await seasonNow()
    const summary = await athlete.summary(8)

    await changeTo('3+')
    expect(await program()).toEqual({
      ...before,
      skillLevel: 'Advanced',
      updatedAt: expect.any(Number),
    })
    expect(await all('gpp_workout_sessions')).toEqual(sessions)
    expect(await all('user_maxes')).toEqual(maxes)
    expect((await all('intake_responses')).slice(0, 1)).toEqual(intakes)
    expect(await seasonNow()).toEqual(season)
    expect(await athlete.summary(8)).toEqual({ ...summary!, skillLevel: 'Advanced' })
  })

  it.each(['saved', 'never saved'])(
    'keeps finished workouts done when their slot was %s',
    async (slot) => {
      const athlete = await setup()
      await athlete.train('W1D1', 7)
      await athlete.train('W1D2', 9)
      if (slot === 'never saved') await athlete.forgetSlots()

      await athlete.changeTo('3+', 10)
      expect(await firstWeek(athlete, 10)).toEqual([
        '7 W1D1 done',
        '9 W1D2 done',
        '11 Advanced W1D3',
      ])
      expect((await athlete.today(11))?.name).toBe('Advanced W1D3')

      await athlete.changeTo('new', 10)
      expect(await firstWeek(athlete, 10)).toEqual(['7 W1D1 done', '9 W1D2 done', '11 Novice W1D3'])
      // Every later workout, in every phase, is at the new level
      const later = (await athlete.shown(10)).filter((w) => !w.isCompleted)
      expect(later.length).toBeGreaterThan(30)
      expect(later.filter((w) => !w.name.startsWith('Novice'))).toEqual([])
    }
  )

  it('fills the next slots in turn, across two levels, and moves on', async () => {
    const athlete = await setup()
    await athlete.train('W1D1', 7)
    await athlete.changeTo('3+')
    await athlete.train('Advanced W1D2', 9)
    await athlete.changeTo('new', 10)
    await athlete.train('Novice W1D3', 11)
    expect(await firstWeek(athlete, 11)).toEqual([
      '7 W1D1 done',
      '9 Advanced W1D2 done',
      '11 Novice W1D3 done',
    ])
    expect(await athlete.cursor()).toBe('GPP 2.1')
    expect((await athlete.today(14))?.name).toBe('Novice W2D1')
  })

  it.each(['3+', 'new'] as const)(
    'leaves an open workout as it was after a move to %s, and finishes it in its slot',
    async (to) => {
      const athlete = await setup()
      const { sessionId } = await athlete.start('W1D1', 7)
      const open = (await athlete.all('gpp_workout_sessions'))[0]
      await athlete.me.mutation(api.gppWorkoutSessions.pauseSession, { sessionId })
      const paused = (await athlete.all('gpp_workout_sessions'))[0]

      await athlete.changeTo(to)
      expect((await athlete.all('gpp_workout_sessions'))[0]).toEqual(paused)
      expect(await athlete.today(8)).toMatchObject({ name: 'W1D1', _isInProgress: true })
      expect((await athlete.shown(8))[0]).toMatchObject({ name: 'W1D1', isInProgress: true })

      await athlete.me.mutation(api.gppWorkoutSessions.resumeSession, { sessionId })
      const resumed = (await athlete.all('gpp_workout_sessions'))[0]
      expect(resumed.exercises).toEqual(open.exercises)
      expect(resumed.scalingSnapshot).toEqual(open.scalingSnapshot)
      await athlete.finish(sessionId)
      expect((await athlete.shown(8))[0]).toMatchObject({ name: 'W1D1', isCompleted: true })
      expect(await athlete.cursor()).toBe('GPP 1.2')
    }
  )

  it('gives a discarded workout its slot back at the new level', async () => {
    const athlete = await setup()
    const { sessionId } = await athlete.start('W1D1', 7)
    await athlete.changeTo('new')
    await athlete.me.mutation(api.gppWorkoutSessions.abandonSession, { sessionId })
    expect((await athlete.today(8))?.name).toBe('Novice W1D1')
  })

  describe.each(['3+', 'new'] as const)('a swap of the open workout after a move to %s', (to) => {
    const level = skillLevelFromYears(yearsForChoice(to))
    const swapOpen = async () => {
      const athlete = await setup()
      const { sessionId } = await athlete.start('W1D1', 7)
      await athlete.changeTo(to)
      const swap = {
        clerkId: 'clerk_d',
        slotA: { phase: 'GPP' as const, week: 1, day: 1 },
        slotB: { phase: 'GPP' as const, week: 1, day: 2 },
      }
      const { version } = await athlete.t.query(internal.chatHands.previewSwap, swap)
      const saved = await athlete.t.mutation(internal.chatHands.commitSwap, {
        ...swap,
        version: version!,
        accepted: true,
      })
      expect(saved.written).toBe(true)
      return { ...athlete, sessionId }
    }

    it('moves it with its slot, and finishes it there', async () => {
      const athlete = await swapOpen()
      expect(await firstWeek(athlete, 8)).toEqual([`7 ${level} W1D2`, '9 W1D1', `11 ${level} W1D3`])
      await athlete.finish(athlete.sessionId)
      expect(await firstWeek(athlete, 8)).toEqual([
        `7 ${level} W1D2`,
        '8 W1D1 done',
        `11 ${level} W1D3`,
      ])
    })

    it('keeps the swap at the new level once it is discarded', async () => {
      const athlete = await swapOpen()
      const { sessionId } = athlete
      await athlete.me.mutation(api.gppWorkoutSessions.abandonSession, { sessionId })
      expect(await firstWeek(athlete, 8)).toEqual([
        `7 ${level} W1D2`,
        `9 ${level} W1D1`,
        `11 ${level} W1D3`,
      ])
      expect((await athlete.shown(8)).filter((w) => !w.name.startsWith(level))).toEqual([])
    })
  })

  it("keeps the athlete's swaps, with the same workouts at the new level", async () => {
    const athlete = await setup()
    await athlete.swap({ W1D2: 'W1D3', W1D3: 'W1D2' })
    await athlete.train('W1D1', 7)
    await athlete.changeTo('3+')
    expect(await firstWeek(athlete, 8)).toEqual([
      '7 W1D1 done',
      '9 Advanced W1D3',
      '11 Advanced W1D2',
    ])
  })

  // Starting a workout early trades it with the slots before it. A training-day change
  // follows the whole trade, so the side under the finished workout has to stay listed.
  it('repeats and drops nothing when the training days change after it', async () => {
    const athlete = await setup()
    await athlete.train('W2D3', 7)
    await athlete.changeTo('new', 7)
    const saveDays = async (days: number[]) => {
      clock.now += 60_000
      const answers: { id: string; answer: 'plan' }[] = []
      for (;;) {
        const args = { days, ...dayOf(7), answers }
        const shown = await athlete.me.query(api.trainingDaysChange.previewTrainingDays, args)
        if (shown.status !== 'ready') throw new Error(shown.status)
        const { conflicts, fingerprint } = shown.preview
        if (conflicts.length > 0) {
          answers.push({ id: conflicts[0].id, answer: 'plan' })
          continue
        }
        const saved = await athlete.me.mutation(api.trainingDaysChange.saveTrainingDays, {
          ...args,
          fingerprint,
        })
        expect(saved.status).toBe('saved')
        return
      }
    }
    await saveDays([1, 4])
    await saveDays([1, 3, 5])
    expect((await athlete.lines(7)).slice(0, 6)).toEqual([
      '7 W2D3 done',
      '9 Novice W1D1',
      '11 Novice W1D2',
      '14 Novice W1D3',
      '16 Novice W2D1',
      '18 Novice W2D2',
    ])
  })

  it("moves today's pick to the new level, and drops one already done", async () => {
    const pick = async (name: string) => {
      const athlete = await setup()
      await athlete.train('W1D1', 7)
      await athlete.swap({})
      const row = (await athlete.overrides())!
      await athlete.t.run((ctx) =>
        ctx.db.patch(row._id, {
          todayFocusTemplateId: athlete.templates[name],
          todayFocusSetAt: at(8),
        })
      )
      await athlete.changeTo('new')
      return { athlete, focus: (await athlete.overrides())!.todayFocusTemplateId }
    }
    const open = await pick('W1D3')
    expect(open.focus).toBe(open.athlete.templates['Novice W1D3'])
    expect((await open.athlete.today(8))?.name).toBe('Novice W1D3')
    const done = await pick('W1D1')
    expect(done.focus).toBeUndefined()
    expect(await done.athlete.today(8)).toBeNull()
    expect((await done.athlete.today(9))?.name).toBe('Novice W1D2')
  })
})

describe('changeExperience: the level gate holds', () => {
  /** Put a depth jump, which only trained athletes get, in a workout. */
  const addDepthJump = async (athlete: Athlete, names: string[]) =>
    athlete.t.run(async (ctx) => {
      const add = (slug: string, difficulty: 'advanced' | 'intermediate') =>
        ctx.db.insert('exercises', { name: slug, slug, difficulty, tags: ['plyometric'] })
      const depthJump = await add('depth_jump', 'advanced')
      await add('box_jump', 'intermediate')
      for (const name of names) {
        const template = (await ctx.db.get(athlete.templates[name]))!
        await ctx.db.patch(template._id, {
          exercises: [{ ...template.exercises[0], exerciseId: depthJump }],
        })
      }
    })
  const slugsIn = (athlete: Athlete, sessionId: Id<'gpp_workout_sessions'>) =>
    athlete.t.run(async (ctx) => {
      const session = (await ctx.db.get(sessionId))!
      const rows = await Promise.all(session.exercises.map((e) => ctx.db.get(e.exerciseId)))
      return rows.map((row) => row!.slug)
    })

  it.each([
    ['new', 'Novice W1D1', 'box_jump'],
    ['1-2', 'W1D1', 'box_jump'],
    ['3+', 'Advanced W1D1', 'depth_jump'],
  ] as const)('an athlete who answers %s starts %s with a %s', async (answer, name, slug) => {
    const athlete = await setup()
    await addDepthJump(athlete, [name])
    // Come from another answer, so each case really changes something
    await athlete.changeTo(answer === '3+' ? 'new' : '3+')
    await athlete.changeTo(answer)
    const { sessionId } = await athlete.start(name, 8)
    expect(await slugsIn(athlete, sessionId)).toEqual([slug])
  })

  it('refuses the harder plan again after a move down', async () => {
    const athlete = await setup()
    await athlete.changeTo('3+')
    await athlete.train('Advanced W1D1', 8)
    await athlete.changeTo('new', 9)
    for (const name of ['Advanced W1D1', 'Advanced W1D2', 'W1D2']) {
      await expect(athlete.start(name, 9)).rejects.toThrow('above your current level')
    }
  })

  it('still shows a finished harder workout as it was logged', async () => {
    const athlete = await setup()
    await athlete.changeTo('3+')
    await athlete.train('Advanced W1D1', 8)
    const before = (await athlete.openWorkout('Advanced W1D1', 8))!
    await athlete.changeTo('new', 9)
    const after = (await athlete.openWorkout('Advanced W1D1', 9))!
    expect(after.name).toBe('Advanced W1D1')
    // The dose shown: a finished workout's rows hold no other numbers
    const dose = ({ exerciseId, scaledSets, scaledReps, scaledRestSeconds, ...row }: Row) => [
      exerciseId,
      [scaledSets, scaledReps, scaledRestSeconds],
      [row.tempo, row.rpeTarget, row.targetWeight],
    ]
    type Row = (typeof before.exercises)[number]
    expect(after.exercises.map(dose)).toEqual(before.exercises.map(dose))
    // The app offers no redo that startSession would refuse
    expect([before.aboveLevel, after.aboveLevel]).toEqual([false, true])
    expect((await athlete.openWorkout('Novice W1D2', 9))!.aboveLevel).toBe(false)
  })
})

describe('changeExperience: when a level has no plan', () => {
  it.each([
    ['the whole plan', () => true],
    ["today's workout", (name: string) => name === 'Advanced W1D1'],
    ['a later workout', (name: string) => name === 'Advanced SSP W4D3'],
  ])('refuses and writes nothing without %s', async (_, missing) => {
    const { t, templates, changeTo, everything } = await setup()
    await t.run(async (ctx) => {
      for (const [name, id] of Object.entries(templates))
        if (name.startsWith('Advanced') && missing(name)) await ctx.db.delete(id)
    })
    const before = await everything()
    expect(await refusal(changeTo('3+'))).toBe(LEVEL_UNAVAILABLE_MESSAGE)
    expect(await everything()).toEqual(before)
  })
})

describe('changeExperience: the check-in after it', () => {
  it('copies the corrected years, and a repeated phase starts clean at the new level', async () => {
    const athlete = await setup()
    await athlete.train('W1D1', 7)
    await athlete.changeTo('3+')
    await athlete.endPhase('GPP')
    await athlete.checkIn(33, 'repeat')
    const intakes = await athlete.all('intake_responses')
    expect(intakes.map((i) => [i.intakeType, i.yearsOfExperience])).toEqual([
      ['initial', 2],
      ['correction', 3],
      ['reassessment', 3],
    ])
    const open = (await athlete.shown(34)).filter((w) => w.phase === 'GPP' && !w.isCompleted)
    expect(open[0]).toMatchObject({ name: 'Advanced W1D1', week: 1, day: 1 })
    expect((await athlete.today(35))?.name).toBe('Advanced W1D1')
  })

  it('is not counted as a check-in', async () => {
    const athlete = await setup()
    const before = await athlete.status()
    await athlete.changeTo('3+')
    expect(await athlete.status()).toEqual({ ...before!, currentSkillLevel: 'Advanced' })
  })
})
