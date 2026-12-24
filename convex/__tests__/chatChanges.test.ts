import type { FunctionArgs } from 'convex/server'
import { api, internal } from '../_generated/api'
import type { MutationCtx } from '../_generated/server'
import { fixture } from '../../jest/chatHandsFixture'

const { chatHands, chatChanges } = internal
const clerkId = 'clerk_athlete'
const timezoneOffsetMinutes = 0
const slot = (day: number, week = 1) => ({ phase: 'GPP' as const, week, day })

type Fixture = Awaited<ReturnType<typeof fixture>>
type Row = {
  name: string
  preview: typeof chatChanges.previewMove
  commit: typeof chatChanges.commitMove
  setup?: (ctx: MutationCtx) => Promise<unknown>
  args: (f: Fixture) => object
  /** Something the athlete didn't see. */
  otherArgs: object
  /** What happens between the preview and the save, and why the save then refuses. */
  meanwhile: (ctx: MutationCtx) => Promise<unknown>
  reason?: string
}

const programOf = async (ctx: MutationCtx) => (await ctx.db.query('user_programs').first())!
const patchProgram = async (ctx: MutationCtx, change: object) =>
  ctx.db.patch((await programOf(ctx))._id, change)
const saveOverrides = async (ctx: MutationCtx, change: object) => {
  const program = await programOf(ctx)
  await ctx.db.insert('user_schedule_overrides', {
    userId: program.userId,
    userProgramId: program._id,
    slotOverrides: [],
    createdAt: 1,
    updatedAt: 1,
    ...change,
  })
}
const endWorkout = async (ctx: MutationCtx) =>
  ctx.db.patch((await ctx.db.query('gpp_workout_sessions').first())!._id, { status: 'abandoned' })

/** Every save an assistant has. A new one gets a row. */
const saves = [
  {
    name: 'reorder',
    preview: chatHands.previewReorder,
    commit: chatHands.commitReorder,
    args: ({ sessionId }) => ({ sessionId, exerciseOrder: [2, 1] }),
    otherArgs: { exerciseOrder: [1, 2] },
    meanwhile: async (ctx) =>
      ctx.db.patch((await ctx.db.query('gpp_workout_sessions').first())!._id, {
        exerciseOrder: [2, 1],
      }),
  },
  {
    name: 'reorder before starting',
    preview: chatHands.previewReorder,
    commit: chatHands.commitReorder,
    args: () => ({ slot: slot(2), exerciseOrder: [1, 0] }),
    otherArgs: { exerciseOrder: [0, 1] },
    meanwhile: async (ctx) => {
      const templates = await ctx.db.query('program_templates').collect()
      const { _id } = templates.find((template) => template.day === 2)!
      const planned = { ...slot(2), templateId: _id, exerciseOrder: [1, 0] }
      await saveOverrides(ctx, { plannedOrders: [planned] })
    },
  },
  {
    name: 'swap',
    preview: chatHands.previewSwap,
    commit: chatHands.commitSwap,
    args: () => ({ slotA: slot(1), slotB: slot(2) }),
    otherArgs: { slotA: slot(2), slotB: slot(1) },
    meanwhile: (ctx) => saveOverrides(ctx, {}),
  },
  {
    name: 'move',
    preview: chatChanges.previewMove,
    commit: chatChanges.commitMove,
    args: () => ({ slot: slot(2), date: '2027-01-08', timezoneOffsetMinutes }),
    otherArgs: { date: '2027-01-09' },
    meanwhile: (ctx) => saveOverrides(ctx, {}),
  },
  {
    name: 'training days',
    preview: chatChanges.previewTrainingDays,
    commit: chatChanges.commitTrainingDays,
    args: () => ({ days: ['tuesday', 'saturday'], timezoneOffsetMinutes }),
    otherArgs: { days: ['tuesday', 'sunday'] },
    meanwhile: (ctx) => patchProgram(ctx, { nextPhaseDays: [1] }),
  },
  {
    name: 'equipment',
    preview: chatChanges.previewEquipment,
    commit: chatChanges.commitEquipment,
    args: () => ({ setup: 'home', gear: ['dumbbell'] }),
    otherArgs: { gear: ['band'] },
    meanwhile: (ctx) => patchProgram(ctx, { equipmentSetup: { mode: 'home', gear: [] } }),
  },
  {
    name: "today's pick",
    preview: chatChanges.previewToday,
    commit: chatChanges.commitToday,
    setup: endWorkout,
    args: () => ({ slot: slot(2), timezoneOffsetMinutes }),
    otherArgs: { slot: slot(1) },
    // Today keeps showing the open workout, so a saved pick would do nothing
    meanwhile: async (ctx) =>
      ctx.db.patch((await ctx.db.query('gpp_workout_sessions').first())!._id, {
        status: 'in_progress',
      }),
    reason: 'in_progress',
  },
] as unknown as Row[]

/** Everything a save could write to. */
const stored = ({ t }: Fixture) =>
  t.run(async (ctx) => [
    await ctx.db.query('gpp_workout_sessions').collect(),
    await ctx.db.query('user_schedule_overrides').collect(),
    await ctx.db.query('user_programs').collect(),
  ])

describe('what an assistant can change', () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    // A Monday
    jest.setSystemTime(new Date('2027-01-04T12:00:00Z'))
  })
  afterEach(() => jest.useRealTimers())

  it.each(saves.map((row) => [row.name, row] as const))(
    '%s: saves only as the athlete saw it and said yes to it',
    async (_name, { preview, commit, setup, args, otherArgs, meanwhile, reason = 'stale' }) => {
      const start = async () => {
        const f = await fixture()
        if (setup) await f.t.run((ctx) => setup(ctx as MutationCtx))
        const call = { clerkId, ...args(f) } as FunctionArgs<typeof preview>
        const shown = await f.t.query(preview, call)
        expect(shown.reason).toBe('ok')
        const save = (accepted: boolean, change = {}) =>
          f.t.mutation(commit, { ...call, version: shown.version!, accepted, ...change })
        return { f, save, before: await stored(f) }
      }

      const { f, save, before } = await start()
      expect(await save(false)).toEqual({ written: false, reason: 'not_accepted' })
      expect(await save(true, otherArgs)).toMatchObject({ written: false })
      expect(await stored(f)).toEqual(before)
      expect(await save(true)).toEqual({ written: true, reason: 'ok' })
      expect(await stored(f)).not.toEqual(before)

      const other = await start()
      await other.f.t.run((ctx) => meanwhile(ctx as MutationCtx))
      const changed = await stored(other.f)
      expect(await other.save(true)).toEqual({ written: false, reason })
      expect(await stored(other.f)).toEqual(changed)
    }
  )

  it('asks about a moved workout the new days have no room for, and saves only the answer given', async () => {
    const f = await fixture()
    await f.t.run(async (ctx) => {
      const { _id, _creationTime, ...template } = (await ctx.db.get(f.dayTwo))!
      for (const day of [1, 2, 3])
        await ctx.db.insert('program_templates', {
          ...template,
          week: 2,
          day,
          name: `Week two ${day}`,
        })
      await saveOverrides(ctx as MutationCtx, {
        dateOverrides: [{ ...slot(3, 2), dateISO: '2027-01-16' }],
      })
    })
    const choice = { clerkId, days: ['tuesday', 'thursday'], timezoneOffsetMinutes }
    const asked = await f.t.query(chatChanges.previewTrainingDays, choice)
    expect(asked).toMatchObject({
      valid: false,
      reason: 'unanswered',
      version: null,
      questions: [{ workouts: [{ name: 'Week two 3', movedTo: { weekday: 'saturday' } }] }],
    })
    const before = await stored(f)
    const yes = { version: 'x', accepted: true }
    expect(await f.t.mutation(chatChanges.commitTrainingDays, { ...choice, ...yes })).toEqual({
      written: false,
      reason: 'unanswered',
    })
    expect(await stored(f)).toEqual(before)

    const [question] = (asked as { questions: { id: string }[] }).questions
    const answered = { ...choice, answers: [{ id: question.id, answer: 'keep' as const }] }
    const { version, ...shown } = await f.t.query(chatChanges.previewTrainingDays, answered)
    expect(shown).toMatchObject({ valid: true, questions: [] })
    expect(JSON.stringify(shown)).toContain('Week two 3')
    expect(
      await f.t.mutation(chatChanges.commitTrainingDays, {
        ...answered,
        version: version!,
        accepted: true,
      })
    ).toEqual({ written: true, reason: 'ok' })
    // They start later, and the assistant can see the save worked
    const program = await f.t.query(chatHands.readProgram, { clerkId })
    expect(program?.newTrainingDays).toMatchObject([{ days: ['tuesday', 'thursday'] }])
  })

  it('moves a workout to another month, and the schedule says it can go on from today', async () => {
    const { t } = await fixture()
    const move = { clerkId, slot: slot(2), date: '2027-02-06', timezoneOffsetMinutes }
    const { version, reason } = await t.query(chatChanges.previewMove, move)
    expect(reason).toBe('ok')
    await t.mutation(chatChanges.commitMove, { ...move, version: version!, accepted: true })
    const month = { clerkId, from: '2027-02-01', to: '2027-02-07', timezoneOffsetMinutes }
    const schedule = await t.query(internal.chatPlan.readSchedule, month)
    expect(JSON.stringify(schedule)).toContain('Upper Body')
    expect(JSON.stringify(schedule)).toContain('"canMove":{"from":"2027-01-04"}')
  })

  it("does not use last night's yes to pick this morning's workout", async () => {
    const { t } = await fixture()
    await t.run((ctx) => endWorkout(ctx as MutationCtx))
    const pick = { clerkId, slot: slot(2), timezoneOffsetMinutes }
    const { version } = await t.query(chatChanges.previewToday, pick)
    jest.setSystemTime(new Date('2027-01-05T09:00:00Z'))
    const yes = { ...pick, version: version!, accepted: true }
    expect(await t.mutation(chatChanges.commitToday, yes)).toEqual({
      written: false,
      reason: 'stale',
    })
  })

  it('shows the app an order set before starting, and leaves the start to the app', async () => {
    const { t, asAthlete, dayTwo } = await fixture()
    await t.run((ctx) => endWorkout(ctx as MutationCtx))
    const change = { clerkId, slot: slot(2), exerciseOrder: [1, 0] }
    const { version } = await t.query(chatHands.previewReorder, change)
    await t.mutation(chatHands.commitReorder, { ...change, version: version!, accepted: true })

    const page = { templateId: dayTwo, slot: slot(2) }
    const opened = () => asAthlete.query(api.programTemplates.getWorkoutWithScaling, page)
    expect((await opened())?.plannedOrder).toEqual([1, 0])
    const day = await t.query(chatHands.readDay, { clerkId, slot: slot(2) })
    expect(day.main.map(({ index }) => index)).toEqual([1, 0])

    // The athlete dragged it back, so the app sends no order. Started ahead of
    // its day, it also moves to today's slot
    const { sessionId, cascadeApplied } = await asAthlete.mutation(
      api.gppWorkoutSessions.startSession,
      { ...page, today: '2027-01-04', timezoneOffsetMinutes }
    )
    expect(cascadeApplied).toBe(true)
    const [session, overrides] = await t.run(async (ctx) => [
      await ctx.db.get(sessionId),
      await ctx.db.query('user_schedule_overrides').first(),
    ])
    expect(session).not.toHaveProperty('exerciseOrder')
    expect(overrides).toMatchObject({ plannedOrders: [] })
  })

  it('refuses a dated change without a time zone, and gear the app does not know', async () => {
    const { t } = await fixture()
    for (const offset of [undefined, 9999]) {
      const move = { clerkId, slot: slot(2), date: '2027-01-08', timezoneOffsetMinutes: offset }
      expect((await t.query(chatChanges.previewMove, move)).reason).toBe('no_timezone')
    }
    const gear = { clerkId, setup: 'home' as const, gear: ['dumbbell', 'rowing machine'] }
    expect((await t.query(chatChanges.previewEquipment, gear)).reason).toBe('unknown_gear')
  })
})
