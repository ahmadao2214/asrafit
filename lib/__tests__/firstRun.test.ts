import {
  AGE_GROUP_CHOICES,
  DEFAULT_TRAINING_DAYS,
  intakeArgs,
  isComplete,
  normalizeTrainingDays,
  seasonWeeksArg,
  seasonStartForWeeks,
  formatSeasonDate,
  firstTrainingDate,
  checkMonth,
  dayLabel,
  weeksUntilSeason,
  type CompleteFirstRunAnswers,
} from '../firstRun'

const NOW = new Date(2026, 10, 15, 9, 30) // Sun 15 Nov 2026, 9:30 local

function isoDaysFrom(base: Date, days: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

const complete: CompleteFirstRunAnswers = {
  sportId: 'sport_1',
  seasonStart: null,
  trainingDays: [1, 3, 5],
  ageGroup: '14-17',
  ageCheck: 1,
  ageCheckedMonth: checkMonth(),
  years: 'new',
}

it('requires a new youth check in a later calendar month', () => {
  const may = new Date(2026, 4, 31)
  const draft = { ...complete, ageCheckedMonth: checkMonth(may) }
  expect(isComplete(draft, may)).toBe(true)
  expect(isComplete(draft, new Date(2026, 5, 1))).toBe(false)
  expect(isComplete({ ...draft, ageGroup: '18-35' }, new Date(2026, 5, 1))).toBe(true)
})

describe('age groups', () => {
  it('offers exactly the groups completeIntake accepts', () => {
    expect(AGE_GROUP_CHOICES.map((c) => c.value)).toEqual(['14-17', '18-35', '36+'])
  })
})

describe('weeksUntilSeason', () => {
  it('rounds part weeks up', () => {
    expect(weeksUntilSeason(isoDaysFrom(NOW, 7), NOW)).toBe(1)
    expect(weeksUntilSeason(isoDaysFrom(NOW, 8), NOW)).toBe(2)
    expect(weeksUntilSeason(isoDaysFrom(NOW, 84), NOW)).toBe(12)
  })

  it('ignores the time of day', () => {
    const late = new Date(2026, 10, 15, 23, 59)
    expect(weeksUntilSeason(isoDaysFrom(NOW, 14), late)).toBe(2)
  })

  it('never goes below 1 or above 52', () => {
    expect(weeksUntilSeason(isoDaysFrom(NOW, 0), NOW)).toBe(1)
    expect(weeksUntilSeason(isoDaysFrom(NOW, -10), NOW)).toBe(1)
    expect(weeksUntilSeason(isoDaysFrom(NOW, 400), NOW)).toBe(52)
  })

  it('treats "No set season" as no weeks, so completeIntake uses its default', () => {
    expect(seasonWeeksArg(null, NOW)).toBeUndefined()
  })
})

describe('training days', () => {
  it('defaults to Mon, Wed, Fri', () => {
    expect(DEFAULT_TRAINING_DAYS).toEqual([1, 3, 5])
    expect(normalizeTrainingDays(undefined)).toEqual([1, 3, 5])
    expect(normalizeTrainingDays([])).toEqual([1, 3, 5])
  })

  it('sorts, de-duplicates and drops invalid days', () => {
    expect(normalizeTrainingDays([5, 1, 5, 9, -1, 0])).toEqual([0, 1, 5])
  })
})

describe('isComplete', () => {
  it('needs every answer, with "No set season" counting as answered', () => {
    expect(isComplete(complete)).toBe(true)
    expect(
      isComplete({
        ...complete,
        equipmentPreset: 'home',
        equipmentSetup: { mode: 'home', gear: [] },
      })
    ).toBe(false)
    expect(
      isComplete({
        ...complete,
        equipmentPreset: 'bodyweight',
        equipmentSetup: { mode: 'home', gear: [] },
      })
    ).toBe(true)
    expect(isComplete({ ...complete, seasonStart: undefined })).toBe(false)
    expect(isComplete({ ...complete, sportId: undefined })).toBe(false)
    expect(isComplete({ ...complete, trainingDays: [] })).toBe(false)
    expect(isComplete({ ...complete, ageGroup: undefined })).toBe(false)
    expect(isComplete({ ...complete, years: undefined })).toBe(false)
  })
})

describe('intakeArgs', () => {
  it('builds completeIntake arguments from the answers', () => {
    expect(
      intakeArgs(
        { ...complete, seasonStart: isoDaysFrom(NOW, 63), trainingDays: [5, 1], years: '1-2' },
        NOW
      )
    ).toEqual({
      sportId: 'sport_1',
      yearsOfExperience: 1,
      preferredTrainingDaysPerWeek: 2,
      selectedTrainingDays: [1, 5],
      weeksUntilSeason: 9,
      targetDate: isoDaysFrom(NOW, 63),
      ageGroup: '14-17',
    })
  })

  it('leaves the weeks and the date out for No date yet', () => {
    const args = intakeArgs(complete, NOW)
    expect(args.weeksUntilSeason).toBeUndefined()
    expect('targetDate' in args).toBe(false)
  })

  it('sends the strength answer once it is given', () => {
    expect(intakeArgs({ ...complete, strengthTrainingExperience: '3+' }, NOW)).toEqual({
      ...intakeArgs(complete, NOW),
      strengthTrainingExperience: '3+',
    })
    expect('strengthTrainingExperience' in intakeArgs(complete, NOW)).toBe(false)
  })
})

describe('a saved date that has passed', () => {
  // An adult, whose age check doesn't run out with the month
  const adult = { ...complete, ageGroup: '18-35' as const }
  const dated = { ...adult, seasonStart: '2027-03-29' }

  it('counts as unanswered from the day itself', () => {
    expect(isComplete(dated, new Date(2027, 2, 28, 23, 59))).toBe(true)
    expect(isComplete(dated, new Date(2027, 2, 29))).toBe(false)
    expect(isComplete(dated, new Date(2027, 3, 2))).toBe(false)
  })

  it('never happens to No date yet', () => {
    expect(isComplete(adult, new Date(2030, 0, 1))).toBe(true)
  })

  it('keeps every date the calendar offers, to its last day', () => {
    const last = seasonStartForWeeks(52, NOW)
    expect(isComplete({ ...adult, seasonStart: last }, NOW)).toBe(true)
  })
})

describe('seasonStartForWeeks', () => {
  it('round-trips with weeksUntilSeason for every slider position', () => {
    const off: number[] = []
    for (let w = 1; w <= 52; w++)
      if (weeksUntilSeason(seasonStartForWeeks(w, NOW), NOW) !== w) off.push(w)
    expect(off).toEqual([])
  })

  it('formats the date for display', () => {
    expect(formatSeasonDate('2027-03-06')).toBe('Sat, Mar 6')
  })
})

describe('first training day', () => {
  // NOW is Sunday 15 Nov 2026.
  it('is today when today is a training day', () => {
    expect(dayLabel(firstTrainingDate([0, 3], NOW), NOW)).toBe('Today')
  })

  it('is the next training day otherwise', () => {
    expect(dayLabel(firstTrainingDate([1, 3, 5], NOW), NOW)).toBe('Tomorrow')
    expect(dayLabel(firstTrainingDate([3], NOW), NOW)).toBe('Wed, Nov 18')
  })
})

describe('intakeArgs and the equipment step', () => {
  it('sends the setup, never the step\u2019s own choice or remembered gear', () => {
    const args = intakeArgs(
      {
        sportId: 's',
        seasonStart: null,
        trainingDays: [1, 3, 5],
        equipmentSetup: { mode: 'gym', gear: [] },
        equipmentPreset: 'gym',
        homeGear: ['band'],
        ageGroup: '18-35',
        ageCheck: 1,
        years: 'new',
      },
      NOW
    )
    expect(args.equipmentSetup).toEqual({ mode: 'gym', gear: [] })
    expect(args).not.toHaveProperty('equipmentPreset')
    expect(args).not.toHaveProperty('homeGear')
  })
})
