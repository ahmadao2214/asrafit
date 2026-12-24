import { api } from '../_generated/api'
import { holdsAfter } from '../streak'
import { clock, at, dayOf, iso, setup, useClock } from '../../jest/trainingDaysFixture'

useClock()

describe('holdsAfter', () => {
  const past = { from: '2030-01-02', until: '2030-01-05' }
  const open = { from: '2030-01-10' }

  it('opens a hold today and closes it on the day back', () => {
    expect(holdsAfter([past], true, '2030-01-10')).toEqual([past, open])
    expect(holdsAfter([past, open], false, '2030-01-14')).toEqual([
      past,
      { from: '2030-01-10', until: '2030-01-14' },
    ])
  })

  it('changes nothing when it is already so', () => {
    expect(holdsAfter([past, open], true, '2030-01-12')).toEqual([past, open])
    expect(holdsAfter([past], false, '2030-01-12')).toEqual([past])
  })

  it('drops a hold taken off the day it began', () => {
    expect(holdsAfter([past, open], false, '2030-01-10')).toEqual([past])
    expect(holdsAfter([open], false, '2030-01-09')).toEqual([])
  })

  it('leaves a newer hold, or a newer day back, to a tap that arrives late', () => {
    expect(holdsAfter([past, open], false, '2030-01-07')).toEqual([past, open])
    expect(holdsAfter([past], true, '2030-01-03')).toEqual([past])
    // Further west, the same day can still be yesterday
    expect(holdsAfter([past], true, '2030-01-04')).toEqual([past, { from: '2030-01-04' }])
  })
})

describe('setHold', () => {
  /** An athlete who kept their first week, and a hold set on a day of January */
  const athlete = async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    await s.train('W1D2', 9)
    const hold = (
      held: boolean,
      day: number,
      { arrives = day, expectedClerkId = 'clerk_d' } = {}
    ) => {
      clock.now = at(arrives)
      return s.me.mutation(api.streak.setHold, { held, ...dayOf(day), expectedClerkId })
    }
    /** This week's days have a test of their own. */
    const onToday = async (day: number) => {
      const { weeks, fire } = (await s.calendar(day)).streak
      return { weeks, fire }
    }
    return { ...s, hold, onToday }
  }

  it('holds the fire on Today, and leaves the workouts where they are', async () => {
    const s = await athlete()
    expect(await s.onToday(14)).toEqual({ weeks: 1, fire: 'burning' })
    const before = await s.lines(14)
    await s.hold(true, 14)
    expect(await s.onToday(14)).toEqual({ weeks: 1, fire: 'held' })
    expect(await s.lines(14)).toEqual(before)
  })

  it('loses nothing over the weeks away, and counts again after them', async () => {
    const s = await athlete()
    await s.hold(true, 14)
    await s.hold(false, 28)
    expect((await s.program()).streakHolds).toEqual([{ from: iso(14), until: iso(28) }])
    expect(await s.onToday(34)).toEqual({ weeks: 1, fire: 'burning' })
    // The first whole week back
    expect(await s.onToday(41)).toEqual({ weeks: 1, fire: 'low' })
  })

  it('without one, the same weeks put the fire out', async () => {
    const s = await athlete()
    expect(await s.onToday(28)).toEqual({ weeks: 0, fire: 'out' })
  })

  it('keeps the day of a tap that arrives late, within two weeks', async () => {
    const s = await athlete()
    await s.hold(true, 19, { arrives: 20 })
    expect((await s.program()).streakHolds).toEqual([{ from: iso(19) }])
    await s.hold(false, 20, { arrives: 40 })
    expect((await s.program()).streakHolds).toEqual([{ from: iso(19), until: iso(40) }])
  })

  it('does not take a day that is still to come', async () => {
    const s = await athlete()
    await s.hold(true, 25, { arrives: 14 })
    expect((await s.program()).streakHolds).toEqual([{ from: iso(14) }])
  })

  it('refuses a tap meant for another account', async () => {
    const s = await athlete()
    await expect(s.hold(true, 14, { expectedClerkId: 'clerk_other' })).rejects.toThrow()
    expect(await s.program()).not.toHaveProperty('streakHolds')
  })
})

describe('answerAway', () => {
  /** An athlete who kept their first week and then stopped: out on the 27th. */
  const athlete = async () => {
    const s = await setup(undefined)
    await s.train('W1D1', 7)
    await s.train('W1D2', 9)
    const answer = (
      away: boolean,
      day: number,
      { arrives = day, expectedClerkId = 'clerk_d' } = {}
    ) => {
      clock.now = at(arrives)
      const about = iso(13)
      return s.me.mutation(api.streak.answerAway, { away, about, ...dayOf(day), expectedClerkId })
    }
    const onToday = async (day: number) => {
      const { streak, askAway } = await s.calendar(day)
      return { weeks: streak.weeks, fire: streak.fire, askAway }
    }
    return { ...s, answer, onToday }
  }

  it('asks once the fire is out, not while it is low', async () => {
    const s = await athlete()
    expect(await s.onToday(21)).toEqual({ weeks: 1, fire: 'low', askAway: null })
    expect(await s.onToday(28)).toEqual({ weeks: 0, fire: 'out', askAway: iso(13) })
  })

  it('yes gives the number back, and this week can still be kept or lost', async () => {
    const s = await athlete()
    await s.answer(true, 30)
    expect(await s.onToday(30)).toEqual({ weeks: 1, fire: 'burning', askAway: null })
    expect((await s.program()).streakHolds).toEqual([{ from: iso(13), until: iso(30) }])
  })

  it('no leaves it out, and is not asked again about that fire', async () => {
    const s = await athlete()
    await s.answer(false, 28)
    expect(await s.onToday(28)).toEqual({ weeks: 0, fire: 'out', askAway: null })
    expect(await s.onToday(60)).toEqual({ weeks: 0, fire: 'out', askAway: null })
    expect(await s.program()).not.toHaveProperty('streakHolds')
  })

  it('a second answer changes nothing', async () => {
    const s = await athlete()
    await s.answer(false, 28)
    await s.answer(true, 29)
    expect((await s.onToday(29)).weeks).toBe(0)
  })

  it('does nothing while there is no fire to ask about', async () => {
    const s = await athlete()
    await s.answer(true, 14)
    expect(await s.program()).not.toHaveProperty('streakHolds')
    expect(await s.program()).not.toHaveProperty('streakAwayAnsweredOn')
  })

  it('asks again when a later fire goes out', async () => {
    const s = await athlete()
    await s.answer(false, 28)
    await s.train('W2D1', 28)
    await s.train('W2D2', 29)
    expect(await s.onToday(30)).toEqual({ weeks: 1, fire: 'burning', askAway: null })
    expect(await s.onToday(55)).toEqual({ weeks: 0, fire: 'out', askAway: iso(34) })
  })

  it('leaves a later fire alone when an old answer arrives late', async () => {
    const s = await athlete()
    await s.train('W2D1', 28)
    await s.train('W2D2', 29)
    for (const away of [true, false]) await s.answer(away, 27, { arrives: 55 })
    expect(await s.onToday(55)).toEqual({ weeks: 0, fire: 'out', askAway: iso(34) })
    expect(await s.program()).not.toHaveProperty('streakHolds')
  })

  it('refuses an answer meant for another account', async () => {
    const s = await athlete()
    await expect(s.answer(true, 28, { expectedClerkId: 'clerk_other' })).rejects.toThrow()
    expect(await s.program()).not.toHaveProperty('streakHolds')
  })
})
