import { api } from '../_generated/api'
import type { Phase, WorkoutSlot } from '../trainingDays'
import {
  at,
  clock,
  dayOf,
  FOUR_FROM_WEEK_3,
  iso,
  setup,
  useClock,
} from '../../jest/trainingDaysFixture'

useClock()

/**
 * Where a workout can move, and what the calendar shows then
 * (docs/training-calendar/SPEC.md). The athlete trains Monday, Wednesday and
 * Friday from January 7; Train's first day is February 4, the 35th from January.
 */
type Athlete = Awaited<ReturnType<typeof setup>>

const row = async (s: Athlete, name: string, on: number) =>
  (await s.shown(on)).find((w) => w.name === name)!
const where = async (s: Athlete, name: string, on: number) => (await row(s, name, on)).on

const moveSlot = (s: Athlete, slot: WorkoutSlot, targetDateISO: string, on: number) =>
  s.me.mutation(api.workoutCalendar.moveWorkoutToDate, {
    ...dayOf(on),
    sourcePhase: slot.phase,
    sourceWeek: slot.week,
    sourceDay: slot.day,
    targetDateISO,
  })

/** What the app reads from a refusal: production hides a plain Error's text, never this. */
const refusal = (move: Promise<unknown>) =>
  move.then(
    () => 'saved',
    (error: { data?: unknown }) => error.data
  )

describe('a workout moves to any day from today on', () => {
  it.each([
    ['its own week', 8, 7],
    ['another week', 24, 7],
    ['another month', 33, 7],
    ['the end of the program and past it', 200, 7],
    ['today', 8, 8],
  ])('to a free day in %s', async (_, to, on) => {
    const s = await setup(undefined)
    expect(await where(s, 'W1D2', on)).toBe(9)
    expect(await s.move(1, 2, to, on)).toMatchObject({ success: true })
    expect(await where(s, 'W1D2', on)).toBe(to)
  })

  it.each([
    ['its own week', 'W1D3', 11],
    ['another week', 'W3D2', 23],
    ['another month', 'W4D3', 32],
  ])('and trades places with the workout there: %s', async (_, other, to) => {
    const s = await setup(undefined)
    const { moved } = await s.move(1, 2, to, 7)
    expect(moved?.swappedWith).toEqual({
      phase: 'GPP',
      week: Number(other[1]),
      day: 3 - (to === 23 ? 1 : 0),
    })
    expect([await where(s, 'W1D2', 7), await where(s, other, 7)]).toEqual([to, 9])
  })

  it('a missed workout goes to a free day, in any later week', async () => {
    const s = await setup(undefined)
    await s.move(1, 1, 24, 10)
    expect(await where(s, 'W1D1', 10)).toBe(24)
  })
})

describe('what stays where it is, and why, in words that reach the phone', () => {
  it.each<[string, RegExp, (s: Athlete) => Promise<unknown>]>([
    [
      'a finished workout',
      /completed workout/,
      async (s) => {
        await s.train('W1D1', 7)
        return s.move(1, 1, 24, 8)
      },
    ],
    [
      'a workout in progress',
      /in progress/,
      async (s) => {
        await s.start('W1D1', 7)
        return s.move(1, 1, 24, 7)
      },
    ],
    [
      'a trade with the workout in progress',
      /in progress/,
      async (s) => {
        await s.start('W1D1', 7)
        return s.move(2, 1, 7, 7)
      },
    ],
    [
      'a workout of a locked phase',
      /locked/,
      (s) => moveSlot(s, { phase: 'SPP', week: 1, day: 1 }, iso(8), 7),
    ],
    ['a day that has passed', /past date/, (s) => s.move(2, 1, 9, 10)],
    [
      'a day that does not exist',
      /exists/,
      (s) => moveSlot(s, { phase: 'GPP', week: 1, day: 1 }, '2030-02-31', 7),
    ],
    [
      'a day with a finished workout',
      /completed workout/,
      async (s) => {
        // Wednesday's, done on the Tuesday
        await s.train('W1D1', 7)
        await s.train('W1D2', 8)
        return s.move(2, 1, 8, 8)
      },
    ],
    [
      'a trade that puts a workout on the day another was finished',
      /completed workout/,
      async (s) => {
        // Monday's, done on Wednesday, beside Wednesday's own
        await s.train('W1D1', 9)
        return s.move(1, 2, 11, 9)
      },
    ],
    ['a missed workout onto a day with another', /past date/, (s) => s.move(1, 1, 23, 10)],
    [
      'a trade with an open workout of another phase',
      /same phase/,
      async (s) => {
        await s.endPhase('GPP')
        await s.checkIn(32)
        // Build's last workout was left open, and Train is open now
        return moveSlot(s, { phase: 'GPP', week: 4, day: 3 }, iso(35), 32)
      },
    ],
  ])('%s', async (_, words, act) => {
    const s = await setup(undefined)
    const before = async () => s.t.run((ctx) => ctx.db.query('user_schedule_overrides').first())
    const said = await refusal(act(s))
    expect(said).toMatch(words)
    expect((await before())?.dateOverrides ?? []).toEqual([])
  })
})

it('a workout beside a finished one still moves to a free day', async () => {
  const s = await setup(undefined)
  await s.train('W1D1', 9)
  await s.move(1, 2, 10, 9)
  expect((await s.lines(9)).slice(0, 3)).toEqual(['9 W1D1 done', '10 W1D2', '11 W1D3'])
})

describe('a workout moved into a locked phase', () => {
  const first = async (s: Athlete, phase: Phase, on = 7) => (await s.lines(on, phase))[0]

  it.each([
    ['before its first day: it stays', 33, ['35 SPP W1D1', '37 SPP W1D2']],
    ['onto its first day', 35, ['37 SPP W1D1', '39 SPP W1D2']],
    ['onto a later one', 37, ['39 SPP W1D1', '42 SPP W1D2']],
    ['onto a rest day after it', 38, ['39 SPP W1D1', '42 SPP W1D2']],
  ])('%s', async (_, to, train) => {
    const s = await setup(undefined)
    const { moved } = await s.move(4, 3, to, 7)
    expect(moved?.swappedWith).toBeNull()
    expect((await s.lines(7, 'SPP')).slice(0, 2)).toEqual(train)
    // No two workouts share a day
    const days = (await s.shown(7)).map((w) => w.on)
    expect(new Set(days).size).toBe(days.length)
  })

  it('pushes the later phase, the week starts and the end with it, and stores nothing', async () => {
    const s = await setup(undefined)
    const program = await s.program()
    await s.move(4, 3, 37, 7)
    expect((await s.lines(7, 'SPP')).at(-1)).toBe('65 SPP W4D3')
    expect(await first(s, 'SSP')).toBe('67 SSP W1D1')
    const { weekStarts, programEndDate } = await s.calendar(7)
    // Build keeps its weeks; Train runs from the 39th, Sharpen from the 67th
    expect(weekStarts).toEqual([7, 14, 21, 28, 39, 46, 53, 60, 67, 74, 81, 88].map(iso))
    expect((await s.lines(7, 'SSP')).at(-1)).toBe('93 SSP W4D3')
    expect(programEndDate).toBe(iso(93))
    expect(await s.program()).toEqual(program)
    // Moved back, Train is where it was
    await s.move(4, 3, 32, 7)
    expect(await first(s, 'SPP')).toBe('35 SPP W1D1')
  })

  it.each([
    [
      'with days that changed',
      [FOUR_FROM_WEEK_3],
      undefined,
      ['38 SPP W1D1', '40 SPP W1D2', '42 SPP W1D3'],
    ],
    [
      'with days chosen for the next phase',
      undefined,
      [0, 6],
      ['40 SPP W1D1', '41 SPP W1D2', '47 SPP W2D1'],
    ],
  ])('%s', async (_, sets, nextPhaseDays, train) => {
    const s = await setup(sets, { nextPhaseDays })
    await s.move(4, 3, 37, 7)
    expect((await s.lines(7, 'SPP')).slice(0, 3)).toEqual(train)
    expect((await s.calendar(7)).weekStarts[4]).toBe(sets ? iso(38) : iso(40))
  })

  it('done there, Train waits after it until the check-in, which sets the real dates', async () => {
    const s = await setup(undefined)
    await s.move(4, 3, 37, 7)
    const early = ['W1D1', 'W1D2', 'W1D3', 'W2D1', 'W2D2', 'W2D3', 'W3D1', 'W3D2', 'W3D3']
    for (const [i, name] of [...early, 'W4D1', 'W4D2'].entries()) await s.train(name, 7 + 2 * i)
    expect((await s.status())?.reassessmentPending).toBe(false)
    await s.train('W4D3', 37)
    expect(await first(s, 'SPP', 37)).toBe('39 SPP W1D1')
    expect((await s.status())?.reassessmentPending).toBe(true)
    await s.checkIn(41)
    expect(await first(s, 'SPP', 41)).toBe('42 SPP W1D1')
  })

  it('a last workout done late pushes Train from the day it was done, not its planned one', async () => {
    const s = await setup(undefined, { weeksPerPhase: 1 })
    for (const [name, day] of [
      ['W1D1', 7],
      ['W1D2', 9],
      ['W1D3', 18],
    ] as const)
      await s.train(name, day)
    expect(await first(s, 'SPP', 18)).toBe('21 SPP W1D1')
  })
})

describe("a moved workout's own date", () => {
  it('is on its row until it is done, and its plan week keeps its seven dates', async () => {
    const s = await setup(undefined)
    const { weekStarts } = await s.calendar(7)
    expect(await row(s, 'W1D1', 7)).not.toHaveProperty('movedFrom')
    await s.move(1, 1, 24, 7)
    expect(await row(s, 'W1D1', 7)).toMatchObject({ on: 24, movedFrom: iso(7) })
    expect((await row(s, 'W1D1', 7)).plannedDate).toBeUndefined()
    // Done where it was moved to: its week is still found by its first date
    await s.train('W1D1', 24)
    const done = await row(s, 'W1D1', 24)
    expect([done.on, done.movedFrom, done.plannedDate]).toEqual([24, undefined, undefined])
    expect((await s.calendar(24)).weekStarts).toEqual(weekStarts)
    // Done on yet another day, `plannedDate` still says where it was planned
    await s.move(1, 2, 26, 24)
    await s.train('W1D2', 27)
    expect(await row(s, 'W1D2', 27)).toMatchObject({ on: 27, plannedDate: iso(26) })
    expect((await row(s, 'W1D2', 27)).movedFrom).toBeUndefined()
  })

  it('is gone once the workout is back on it', async () => {
    const s = await setup(undefined)
    await s.move(1, 2, 24, 7)
    await s.move(1, 2, 9, 7)
    expect((await row(s, 'W1D2', 7)).movedFrom).toBeUndefined()
  })
})

describe('a phase finished out of order', () => {
  const REST = [
    'W1D2',
    'W1D3',
    'W2D1',
    'W2D2',
    'W2D3',
    'W3D1',
    'W3D2',
    'W3D3',
    'W4D1',
    'W4D2',
    'W4D3',
  ]

  it.each([
    ['Finish moves the program on by itself', false],
    ['an installed app sends its second request too', true],
  ])('reaches its check-in with its last workout, not before: %s', async (_, legacy) => {
    const s = await setup(undefined)
    await s.move(1, 1, 33, 7)
    const finish = async (name: string, on: number) => {
      const { sessionId } = await s.start(name, on)
      await s.finish(sessionId)
      if (legacy)
        await s.me.mutation(api.userPrograms.advanceToNextDay, {
          programId: s.programId,
          sessionId,
        })
    }
    for (const [i, name] of REST.entries()) await finish(name, 9 + 2 * i)
    // The cursor counts finished workouts, so it waits on the last one
    expect(await s.cursor()).toBe('GPP 4.3')
    expect((await s.status())?.reassessmentPending).toBe(false)
    clock.now = at(33)
    expect((await s.today(33))?.name).toBe('W1D1')
    await finish('W1D1', 33)
    expect(await s.cursor()).toBe('GPP 4.3')
    expect((await s.status())?.reassessmentPending).toBe(true)
    await s.checkIn(33)
    expect(await s.cursor()).toBe('SPP 1.1')
  })
})
