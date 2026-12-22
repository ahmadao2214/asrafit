import { api } from '../../convex/_generated/api'
import {
  WEEKS_1_AND_2,
  at,
  clock,
  dayOf,
  set,
  setup,
  useClock,
} from '../../jest/trainingDaysFixture'
import {
  chosenDays,
  dayOrder,
  questionToShow,
  questionWords,
  rowCaption,
  sheetWords,
  toggleDay,
  trainingDaysFacts,
  withAnswer,
  type AnsweredConflict,
  type TrainingDaysPreview,
} from '../trainingDaysSheet'

// The words are tested on the server's own previews, not on made-up ones.
useClock()

type Athlete = Awaited<ReturnType<typeof setup>>

async function previewOf(
  { me }: Athlete,
  day: number,
  days: number[],
  answered: readonly AnsweredConflict[] = []
): Promise<TrainingDaysPreview> {
  const answers = answered.map(({ conflict, answer }) => ({ id: conflict.id, answer }))
  const args = { ...dayOf(day), days, answers }
  const result = await me.query(api.trainingDaysChange.previewTrainingDays, args)
  if (result.status !== 'ready') throw new Error(result.status)
  return result.preview
}

/** What the sheet says when the athlete picks `days` on this day of January. */
async function sheet(athlete: Athlete, day: number, days: number[], answered?: AnsweredConflict[]) {
  const now = (await athlete.me.query(api.trainingDaysChange.getTrainingDays, dayOf(day)))!
  const saved = await previewOf(athlete, day, chosenDays(now))
  const preview = await previewOf(athlete, day, days, answered)
  const everyDay = await previewOf(athlete, day, [0, 1, 2, 3, 4, 5, 6])
  const order = dayOrder(saved, everyDay)
  const { today } = dayOf(day)
  const words = sheetWords({ days, order, preview, saved, pending: false, today })
  return { words, preview, order, saved, today }
}
const list = (words: Awaited<ReturnType<typeof sheet>>['words']) =>
  words.rows.flatMap((row) =>
    row.workout ? [`${row.day} ${row.workout.name}: ${rowCaption(row.workout)}`] : []
  )

describe('Training days sheet', () => {
  it('opens on the plan as it is, with nothing to save', async () => {
    const { words } = await sheet(await setup(undefined), 7, [1, 3, 5])
    expect(words).toMatchObject({
      intro: 'Changes start Mon, Jan 14. This week stays as is.',
      leaving: null,
      notes: ['Tap a day to add it or take it off.'],
      totals: [
        { label: 'Each week', value: '3 workouts' },
        { label: 'Build, ends Feb 1', value: '12 workouts' },
      ],
      gist: '',
      save: 'Save',
      canSave: false,
    })
    expect(list(words)).toEqual(['1 W2D1: Jan 14', '3 W2D2: Jan 16', '5 W2D3: Jan 18'])
  })

  it('says what an added day does', async () => {
    const { words } = await sheet(await setup(undefined), 7, [1, 3, 5, 6])
    expect(words).toMatchObject({
      intro: 'First week: Jan 14 to Jan 20. This week stays as is.',
      leaving: null,
      notes: ['Later weeks use the same days. You can still move a workout in Program.'],
      gist: 'W2D4 added. Build: 12 to 15 workouts.',
      save: 'Save Mon, Wed, Fri, Sat',
      canSave: true,
    })
    expect(words.totals.map((t) => t.value)).toEqual(['3 to 4 workouts', '12 to 15 workouts'])
    expect(list(words).at(-1)).toBe('6 W2D4: Jan 19, added to your week')
    expect(words.rows.at(-2)?.spoken).toBe('Saturday, W2D4, Jan 19, added to your week')
  })

  it('names the workout that leaves and where the others went', async () => {
    const { words } = await sheet(await setup(undefined), 7, [1, 5])
    expect(list(words)).toEqual(['1 W2D1: Jan 14', '5 W2D2: Jan 18, was Wed'])
    expect(words.leaving).toEqual({ names: ['W2D3'], line: 'Leaves every week from Jan 14.' })
    expect(words.gist).toBe('W2D3 leaves from Jan 14. Build: 12 to 9 workouts.')
    expect(words.save).toBe('Save Mon, Fri')
    expect(words.rows.map((r) => r.spoken)).toContain('Friday, W2D2, Jan 18, was Wednesday')
  })

  it('counts the days on Save when their names would not fit', async () => {
    const athlete = await setup(undefined)
    expect((await sheet(athlete, 7, [1, 2, 3, 4, 5])).words.save).toBe('Save 5 days')
    const { words } = await sheet(athlete, 7, [0, 1, 2, 3, 4, 5, 6])
    expect(words.save).toBe('Save every day')
    expect(words.gist).toBe('4 workouts added. Build: 12 to 24 workouts.')
  })

  it('starts the list on the weekday the new week starts, so dates run down', async () => {
    // Joined on a Thursday: workout 1 is on Friday
    const { words, order } = await sheet(await setup(undefined, { start: 10 }), 10, [1, 3, 5])
    expect(order).toEqual([5, 6, 0, 1, 2, 3, 4])
    expect(list(words)).toEqual(['5 W1D1: Jan 11', '1 W1D2: Jan 14', '3 W1D3: Jan 16'])
    expect(words.intro).toBe('Changes start Fri, Jan 11.')
  })

  it('has no order for the days until the server gives the first one', async () => {
    const athlete = await setup(undefined)
    expect(dayOrder(undefined, undefined)).toEqual([])
    expect(dayOrder(await previewOf(athlete, 7, [1, 3, 5]))).toEqual([1, 2, 3, 4, 5, 6, 0])
    // A check-in sets the date, so the first day is still to come
    const waiting = await previewOf(await setup(undefined, { weeksPerPhase: 1 }), 7, [1, 3, 5])
    expect(waiting.firstWeek.startDate).toBeNull()
    expect(dayOrder(waiting)).toEqual([])
  })

  it('gives no date in a last week, where the check-in sets it', async () => {
    const athlete = await setup(undefined, { weeksPerPhase: 1 })
    const { words, order } = await sheet(athlete, 7, [1, 5])
    expect(words.intro).toBe(
      'First week: week 1 of Train, after your check-in. This week stays as is.'
    )
    expect(order[0]).toBe(1)
    expect(list(words)).toEqual(['1 SPP W1D1: ', '5 SPP W1D2: Was Wed'])
    expect(words.leaving?.line).toBe('Leaves every week from Train on.')
    expect(words.totals[1]).toEqual({ label: 'Train, 1 week', value: '3 to 2 workouts' })
  })

  it('does not call it this week when the first new week is further off', async () => {
    const athlete = await setup(undefined)
    for (const [name, day] of WEEKS_1_AND_2.slice(0, 3)) await athlete.train(name, day)
    await athlete.start('W2D1', 12)
    const { words } = await sheet(athlete, 12, [1, 5])
    expect(words.intro).toBe('First week: Jan 21 to Jan 27. The weeks before it stay as they are.')
  })

  it('shows the last list and holds Save while a new choice loads', async () => {
    const { preview, order, saved, today } = await sheet(await setup(undefined), 7, [1, 5])
    const words = sheetWords({ days: [1, 2, 5], order, preview, saved, pending: true, today })
    expect(words.canSave).toBe(false)
    expect(words.rows.filter((r) => r.selected).map((r) => r.day)).toEqual([1, 2, 5])
    expect(words.rows.find((r) => r.day === 2)?.workout).toBeNull()
  })

  it('asks about a moved workout and then says what the answer did', async () => {
    const athlete = await setup(undefined)
    await athlete.move(3, 3, 26, 7)
    const { words, preview } = await sheet(athlete, 7, [1, 5])
    expect(words.gist).toBe('Choose what happens in week 3.')
    expect(words.canSave).toBe(false)
    const { conflict, answer } = questionToShow(preview, [])!
    expect(answer).toBeNull()
    expect(questionWords(conflict)).toEqual({
      text: 'In week 3 you moved W3D3 to Sat, Jan 26, and your new days have no place for it.',
      options: [
        { answer: 'keep', label: 'Keep my change', detail: 'W3D3 on Sat, Jan 26.' },
        { answer: 'plan', label: 'Follow the new days', detail: 'W3D2 on Fri, Jan 25.' },
      ],
    })
    const answered = withAnswer([], conflict, 'keep')
    const after = await sheet(athlete, 7, [1, 5], answered)
    expect(after.words.canSave).toBe(true)
    expect(after.words.notes[0]).toBe('In week 3, W3D3 is on Sat, Jan 26.')
    // The answer stays on screen, so it can be changed
    expect(questionToShow(after.preview, answered)).toEqual({ conflict, answer: 'keep' })
  })

  it('names the workout that takes a moved one’s date', async () => {
    const athlete = await setup(undefined)
    await athlete.move(3, 1, 22, 7)
    const { preview } = await sheet(athlete, 7, [1, 2, 5])
    expect(questionWords(preview.conflicts[0]).text).toBe(
      'In week 3 you moved W3D1 to Tue, Jan 22, and your new days put W3D2 there.'
    )
  })

  it('asks later weeks again when an earlier answer changes', async () => {
    const athlete = await setup(undefined)
    await athlete.move(3, 3, 26, 7)
    await athlete.move(4, 3, 2 + 31, 7)
    const [first, second] = (await previewOf(athlete, 7, [1, 5])).conflicts
    const both = withAnswer(withAnswer([], first, 'keep'), second, 'plan')
    expect(both).toHaveLength(2)
    expect(withAnswer(both, first, 'plan')).toEqual([{ conflict: first, answer: 'plan' }])
  })

  it('keeps at least one day', () => {
    expect(toggleDay([1, 5], 3)).toEqual([1, 3, 5])
    expect(toggleDay([1, 5], 5)).toEqual([1])
    expect(toggleDay([1], 1)).toBeNull()
  })
})

describe('Training days on Profile', () => {
  const now = async (athlete: Athlete, day: number) =>
    (await athlete.me.query(api.trainingDaysChange.getTrainingDays, dayOf(day)))!

  it('names the days', async () => {
    expect(trainingDaysFacts(await now(await setup(undefined), 7))).toEqual({
      value: '3 a week',
      lines: ['Your plan schedules 3 workouts a week: Mon, Wed and Fri.'],
    })
    expect(trainingDaysFacts({ days: [2], waiting: [] }).lines).toEqual([
      'Your plan schedules 1 workout a week: Tue.',
    ])
  })

  it('repeats when a change starts, and every exception', async () => {
    const athlete = await setup(undefined)
    await athlete.move(3, 2, 24, 7)
    const { preview } = await sheet(athlete, 7, [1, 5])
    const saved = await athlete.me.mutation(api.trainingDaysChange.saveTrainingDays, {
      ...dayOf(7),
      days: [1, 5],
      fingerprint: preview.fingerprint,
    })
    if (saved.status !== 'saved') throw new Error(saved.status)
    const { exceptions } = await previewOf(athlete, 7, [1, 5])
    expect(trainingDaysFacts(await now(athlete, 7), exceptions)).toEqual({
      value: '2 a week from Jan 14',
      lines: [
        'Your plan schedules 3 workouts a week: Mon, Wed and Fri.',
        'New days start Mon, Jan 14: Mon and Fri. Until then nothing changes.',
        'In week 3, W3D2 is on Thu, Jan 24.',
      ],
    })
    clock.now = at(14)
    expect(trainingDaysFacts(await now(athlete, 14)).value).toBe('2 a week')
  })

  it('waits for the check-in without a date', async () => {
    const athlete = await setup([set('GPP', 1, 7, [1, 3])], { nextPhaseDays: [1, 5] })
    expect(trainingDaysFacts(await now(athlete, 8))).toEqual({
      value: '2 a week after check-in',
      lines: [
        'Your plan schedules 2 workouts a week: Mon and Wed.',
        'New days start after your check-in: Mon and Fri. Until then nothing changes.',
      ],
    })
  })
})
