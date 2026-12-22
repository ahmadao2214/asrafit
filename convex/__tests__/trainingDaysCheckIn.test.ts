import { api } from '../_generated/api'
import { isoDate } from '../athleteClock'
import { slotKey } from '../blockCompletion'
import { daysAfterCheckIn, trainingSchedule, type Phase } from '../trainingDays'
import { clearOfMoves } from '../trainingDaysChange'
import { at, clock, dayOf, iso, setup, useClock } from '../../jest/trainingDaysFixture'

useClock()

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

/**
 * Two-week phases from Thursday, January 10: Build runs to the 23rd, so a
 * check-in before then starts Strength on the 24th. The last workouts of Build
 * can move up to Saturday the 26th, inside Strength's first week (#462).
 */
async function athlete(options: { days?: number[]; nextPhaseDays?: number[] } = {}) {
  const s = await setup(undefined, { weeksPerPhase: 2, start: 10, days: [1, 5], ...options })
  const open = async (day: number) => (await s.shown(day)).filter((w) => !w.isCompleted)
  return {
    ...s,
    /** Finish Build with its last workout still open, a catalog extra in its place. */
    async trainBuild() {
      await s.train('W1D1', 11)
      await s.train('W1D2', 14)
      await s.train('W4D1', 18)
      await s.train('W4D3', 19)
    },
    open,
    /** "25 SPP W1D1" for what is left of a phase. */
    left: async (day: number, phase: Phase) =>
      (await open(day)).filter((w) => w.phase === phase).map((w) => `${w.on} ${w.name}`),
    /** Dates with more than one open workout. */
    shared: async (day: number) => {
      const dates = (await open(day)).map((w) => w.on)
      return dates.filter((date, i) => dates.indexOf(date) !== i)
    },
    dateOverrides: () =>
      s.t.run(
        async (ctx) =>
          (await ctx.db.query('user_schedule_overrides').first())?.dateOverrides ?? null
      ),
    moveSlot: (phase: Phase, week: number, day: number, to: number, on: number) =>
      s.me.mutation(api.workoutCalendar.moveWorkoutToDate, {
        ...dayOf(on),
        sourcePhase: phase,
        sourceWeek: week,
        sourceDay: day,
        targetDateISO: iso(to),
      }),
  }
}

const STRENGTH = ['25 SPP W1D1', '28 SPP W1D2', '32 SPP W4D1', '35 SPP W4D2']

describe('a check-in with a workout moved into the next phase', () => {
  it('keeps the move, and the workout it meets gets a free date in its week', async () => {
    const s = await athlete()
    await s.trainBuild()
    await s.move(2, 2, 25, 19)
    await s.checkIn(19)
    expect(await s.left(19, 'GPP')).toEqual(['25 W4D2'])
    expect(await s.left(19, 'SPP')).toEqual(['26 SPP W1D1', ...STRENGTH.slice(1)])
    expect(await s.shared(19)).toEqual([])
    // Saved as a save of training days does, beside the athlete's own move
    expect(await s.dateOverrides()).toEqual([
      { phase: 'GPP', week: 2, day: 2, dateISO: iso(25) },
      { phase: 'SPP', week: 1, day: 1, dateISO: iso(26) },
    ])
    // The calendar, Today and Start name the same workout that day
    clock.now = at(26)
    expect((await s.open(26)).filter((w) => w.isToday).map((w) => w.name)).toEqual(['SPP W1D1'])
    expect(await s.today(26)).toMatchObject({
      name: 'SPP W1D1',
      slot: { phase: 'SPP', week: 1, day: 1 },
    })
    const started = await s.start('SPP W1D1', 26)
    expect(started.cascadeApplied).toBe(false)
    await s.finish(started.sessionId)
    expect(await s.cursor()).toBe('SPP 1.2')
    expect(await s.left(26, 'SPP')).toEqual(STRENGTH.slice(1))
  })

  it.each([
    ['chosen before the move', true],
    ['chosen after it', false],
  ])('new days waiting for the check-in, %s', async (_, daysFirst) => {
    const s = await athlete()
    await s.trainBuild()
    if (daysFirst) await s.change({ nextPhaseDays: [5, 6] })
    await s.move(2, 2, 26, 19)
    if (!daysFirst) await s.change({ nextPhaseDays: [5, 6] })
    await s.checkIn(19)
    expect(await s.left(19, 'GPP')).toEqual(['26 W4D2'])
    expect(await s.left(19, 'SPP')).toEqual([
      '25 SPP W1D1',
      '27 SPP W1D2',
      '32 SPP W4D1',
      '33 SPP W4D2',
    ])
  })

  it('a later save of training days leaves both where they are', async () => {
    const s = await athlete()
    await s.trainBuild()
    await s.move(2, 2, 25, 19)
    await s.checkIn(19)
    const args = { days: [1, 5, 6], ...dayOf(19) }
    const shown = await s.me.query(api.trainingDaysChange.previewTrainingDays, args)
    if (shown.status !== 'ready') throw new Error(shown.status)
    // The new Saturday workout wants the date Friday's was given
    const { conflicts } = shown.preview
    const answers = conflicts.map(({ id }) => ({ id, answer: 'keep' as const }))
    const { fingerprint } = shown.preview
    expect(
      await s.me.mutation(api.trainingDaysChange.saveTrainingDays, {
        ...args,
        answers,
        fingerprint,
      })
    ).toMatchObject({ status: 'saved' })
    expect(await s.left(19, 'GPP')).toEqual(['25 W4D2'])
    expect((await s.left(19, 'SPP'))[0]).toBe('26 SPP W1D1')
    expect(await s.shared(19)).toEqual([])
  })
})

describe('a week with no free date', () => {
  it('six days a week still has one for a single moved workout', async () => {
    const s = await athlete({ days: [1, 2, 3, 4, 5, 6] })
    await s.endPhase('GPP')
    await s.move(2, 6, 26, 20)
    await s.checkIn(20)
    expect(await s.shared(20)).toEqual([])
    expect((await s.left(20, 'SPP')).slice(0, 6)).toEqual([
      '24 SPP W1D1',
      '25 SPP W1D2',
      '27 SPP W1D3',
      '28 SPP W1D4',
      '29 SPP W1D5',
      '30 SPP W1D6',
    ])
  })

  it('six days a week with two moved workouts does not', async () => {
    const s = await athlete({ days: [1, 2, 3, 4, 5, 6] })
    await s.endPhase('GPP')
    await s.move(2, 5, 25, 20)
    await s.move(2, 6, 26, 20)
    await s.checkIn(20)
    expect(await s.shared(20)).toEqual([])
    // From the 27th, a Sunday
    expect((await s.left(20, 'SPP')).slice(0, 2)).toEqual(['28 SPP W1D1', '29 SPP W1D2'])
    expect(await s.left(20, 'SPP')).toHaveLength(12)
    expect(await s.dateOverrides()).toHaveLength(2)
  })

  it('every choice of days keeps each workout on a date of its own', () => {
    const wrong: string[] = []
    const intake = { preferredTrainingDaysPerWeek: 2, selectedTrainingDays: [1, 5] }
    for (let choice = 1; choice < 128; choice++) {
      const days = EVERY_DAY.filter((day) => choice & (1 << day))
      const build = {
        currentPhase: 'GPP' as Phase,
        createdAt: at(10, 9),
        weeksPerPhase: 2,
        nextPhaseDays: days,
      }
      const strength = (notBefore?: Date) => ({
        ...build,
        ...daysAfterCheckIn(build, intake, 'SPP', at(19), notBefore),
        currentPhase: 'SPP' as Phase,
      })
      for (const to of [[25], [25, 26]]) {
        const dateOverrides = to.map((date, i) => ({
          phase: 'GPP' as const,
          week: 2,
          day: i + 1,
          dateISO: iso(date),
        }))
        const clear = clearOfMoves(strength(), intake, { dateOverrides, isDone: () => false })
        const schedule = trainingSchedule(strength(clear.startOn), intake)
        const moved = new Map(clear.moved?.map((o) => [slotKey(o), o.dateISO]))
        const dates = schedule.slots
          .filter((slot) => slot.phase !== 'GPP')
          .map((slot) => moved.get(slotKey(slot)) ?? isoDate(schedule.dateOf(slot)))
        const all = [...dates, ...to.map(iso)]
        if (dates.length !== days.length * 4 || new Set(all).size !== all.length)
          wrong.push(`${days} with ${to}`)
      }
    }
    expect(wrong).toEqual([])
  })

  it.each([
    ['the days the athlete has', { days: EVERY_DAY }],
    ['days waiting for the check-in', { days: [1, 5], nextPhaseDays: EVERY_DAY }],
  ])('the phase starts the day after the moved workout: %s', async (_, options) => {
    const s = await athlete(options)
    await s.endPhase('GPP')
    const last = options.days.length
    await s.move(2, last, 25, 20)
    await s.checkIn(20)
    expect(await s.left(20, 'GPP')).toContain(`25 W4D${last}`)
    expect(await s.shared(20)).toEqual([])
    // All fourteen, a day each from the 26th
    const strength = await s.left(20, 'SPP')
    expect(strength.map((line) => Number(line.split(' ')[0]))).toEqual(
      Array.from({ length: 14 }, (_, i) => 26 + i)
    )
    // Nothing of the new phase had to move, and the last phase follows on
    expect(await s.dateOverrides()).toHaveLength(1)
    expect((await s.left(20, 'SSP'))[0]).toBe('40 SSP W1D1')
    if ('nextPhaseDays' in options)
      expect((await s.program()).trainingDaySets).toEqual([
        { phase: 'SPP', week: 1, startDate: iso(26), days: EVERY_DAY, checkInAt: at(20, 18) },
      ])
  })
})

describe('a check-in that changes nothing', () => {
  it('without a move', async () => {
    const s = await athlete()
    await s.trainBuild()
    await s.checkIn(19)
    expect(await s.left(19, 'SPP')).toEqual(STRENGTH)
    expect(await s.dateOverrides()).toBeNull()
  })

  it.each([
    ['moved within its own phase', 22],
    ['moved to a date the next phase leaves free', 26],
  ])('with a workout %s', async (_, to) => {
    const s = await athlete()
    await s.trainBuild()
    await s.move(2, 2, to, 19)
    await s.checkIn(19)
    expect(await s.left(19, 'SPP')).toEqual(STRENGTH)
    expect(await s.dateOverrides()).toEqual([{ phase: 'GPP', week: 2, day: 2, dateISO: iso(to) }])
  })

  it('with a moved workout that was done after all', async () => {
    const s = await athlete()
    await s.train('W1D1', 11)
    await s.train('W1D2', 14)
    await s.train('W4D1', 18)
    await s.move(2, 2, 25, 18)
    await s.train('W4D2', 19)
    await s.checkIn(19)
    expect(await s.left(19, 'SPP')).toEqual(STRENGTH)
  })

  it('after the moved date has passed', async () => {
    const s = await athlete()
    await s.trainBuild()
    await s.move(2, 2, 25, 19)
    await s.checkIn(27)
    expect(await s.left(27, 'SPP')).toEqual([
      '28 SPP W1D1',
      '32 SPP W1D2',
      '35 SPP W4D1',
      '39 SPP W4D2',
    ])
    expect(await s.dateOverrides()).toHaveLength(1)
  })

  it('when the phase is repeated, which drops its moves', async () => {
    const s = await athlete()
    await s.trainBuild()
    await s.move(2, 2, 25, 19)
    await s.checkIn(19, 'repeat')
    expect(await s.left(19, 'GPP')).toEqual(['21 W1D1', '25 W1D2', '28 W4D1', '32 W4D2'])
    expect(await s.dateOverrides()).toEqual([])
  })
})

it('a repeat that starts back on the moved date keeps clear of it too', async () => {
  const s = await athlete()
  await s.trainBuild()
  await s.move(2, 2, 25, 19)
  await s.checkIn(19)
  await s.endPhase('SPP')
  await s.checkIn(20, 'repeat')
  expect(await s.left(20, 'GPP')).toEqual(['25 W4D2'])
  expect(await s.shared(20)).toEqual([])
  expect(await s.left(20, 'SPP')).toHaveLength(4)
})

it('a move after the check-in never lands on a date of the other phase', async () => {
  const s = await athlete()
  await s.trainBuild()
  await s.move(2, 2, 26, 19)
  await s.checkIn(19)
  await expect(s.move(2, 2, 25, 19)).rejects.toThrow('within the same phase')
  await expect(s.moveSlot('SPP', 1, 1, 26, 19)).rejects.toThrow('within the same phase')
  expect(await s.shared(19)).toEqual([])
})
