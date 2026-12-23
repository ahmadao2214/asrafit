import { api } from '../../convex/_generated/api'
import { clock, at, dayOf, iso, set, setup, useClock } from '../../jest/trainingDaysFixture'
import {
  chosenDays,
  keepMoves,
  startsLine,
  toggleDay,
  trainingDaysValue,
  type TrainingDaysPreview,
} from '../trainingDaysSheet'

// Tested on the server's own previews and saves, not on made-up ones.
useClock()

type Athlete = Awaited<ReturnType<typeof setup>>
type Answers = ReturnType<typeof keepMoves>

async function previewOf({ me }: Athlete, days: number[], answers: Answers = []) {
  const args = { ...dayOf(7), days, answers }
  const result = await me.query(api.trainingDaysChange.previewTrainingDays, args)
  if (result.status !== 'ready') throw new Error(result.status)
  return result.preview as TrainingDaysPreview
}
const save = ({ me }: Athlete, days: number[], { fingerprint }: TrainingDaysPreview, a: Answers) =>
  me.mutation(api.trainingDaysChange.saveTrainingDays, {
    ...dayOf(7),
    days,
    answers: a,
    fingerprint,
  })
const now = async ({ me }: Athlete, day: number) =>
  (await me.query(api.trainingDaysChange.getTrainingDays, dayOf(day)))!

describe('Training days sheet', () => {
  it('says when the new days start', () => {
    expect(startsLine('2030-01-14')).toBe('Starts Jan 14')
    expect(startsLine(null)).toBe('Starts after check-in')
  })

  it('keeps the last day on', () => {
    expect(toggleDay([1, 5], 3)).toEqual([1, 3, 5])
    expect(toggleDay([1, 5], 5)).toEqual([1])
    expect(toggleDay([1], 1)).toEqual([1])
  })

  it('keeps every workout the athlete moved, in one save and without asking', async () => {
    const athlete = await setup(undefined)
    // Two have no place in the new days, and one is on another's date
    await athlete.move(2, 1, 15, 7)
    await athlete.move(3, 3, 26, 7)
    await athlete.move(4, 3, 31 + 2, 7)
    const days = [1, 2]
    const preview = await previewOf(athlete, days)
    expect(preview.conflicts.map((c) => c.week)).toEqual([2, 3, 4])
    expect(await save(athlete, days, preview, [])).toMatchObject({ status: 'unanswered' })

    const answers = keepMoves(preview)
    expect((await previewOf(athlete, days, answers)).conflicts).toEqual([])
    const saved = await save(athlete, days, preview, answers)
    if (saved.status !== 'saved') throw new Error(saved.status)
    expect(saved.exceptions.map(({ name, date }) => `${name} ${date}`)).toEqual(
      expect.arrayContaining([`W2D1 ${iso(15)}`, `W3D3 ${iso(26)}`, `W4D3 ${iso(33)}`])
    )
  })
})

describe('Training days on Profile', () => {
  it('says when a change starts, until it has', async () => {
    const athlete = await setup(undefined)
    expect(trainingDaysValue(await now(athlete, 7))).toBe('3 a week')
    await save(athlete, [1, 5], await previewOf(athlete, [1, 5]), [])
    expect(trainingDaysValue(await now(athlete, 7))).toBe('2 a week from Jan 14')
    expect(chosenDays(await now(athlete, 7))).toEqual([1, 5])
    clock.now = at(14)
    expect(trainingDaysValue(await now(athlete, 14))).toBe('2 a week')
  })

  it('names the days chosen last when two changes wait', () => {
    const now = {
      days: [1, 3, 5],
      waiting: [
        { days: [1, 2, 4, 6], phase: 'GPP' as const, week: 3, startDate: iso(21) },
        { days: [1, 5], phase: 'GPP' as const, week: 4, startDate: iso(28) },
      ],
    }
    expect(trainingDaysValue(now)).toBe('2 a week from Jan 28')
    expect(chosenDays(now)).toEqual([1, 5])
  })

  it('waits for the check-in without a date', async () => {
    const athlete = await setup([set('GPP', 1, 7, [1, 3])], { nextPhaseDays: [1, 5] })
    expect(trainingDaysValue(await now(athlete, 8))).toBe('2 a week after check-in')
  })
})
