import {
  PHASE_WORDS,
  phaseStep,
  phaseWord,
  programWeek,
  seasonSource,
  seasonStartsAt,
  sportSchemeFor,
} from '../sportScreen'

describe('sportSchemeFor', () => {
  it('maps dark to the chalkboard and everything else to the whiteboard', () => {
    expect([
      sportSchemeFor('dark'),
      sportSchemeFor('light'),
      sportSchemeFor(null),
      sportSchemeFor(undefined),
    ]).toEqual(['chalkboard', 'whiteboard', 'whiteboard', 'whiteboard'])
  })
})

describe('phase words', () => {
  it('names the phases Build, Train and Sharpen', () => {
    expect(PHASE_WORDS).toEqual({ GPP: 'Build', SPP: 'Train', SSP: 'Sharpen' })
    expect([phaseWord('GPP'), phaseWord('SPP'), phaseWord('SSP'), phaseWord(undefined)]).toEqual([
      'Build',
      'Train',
      'Sharpen',
      'Build',
    ])
  })

  it('steps the phases 1, 2, 3', () => {
    expect([phaseStep('GPP'), phaseStep('SPP'), phaseStep('SSP'), phaseStep(null)]).toEqual([
      1, 2, 3, 1,
    ])
  })
})

describe('programWeek', () => {
  it('counts weeks across the whole plan', () => {
    const weeks = { GPP: 4, SPP: 4, SSP: 4 }
    expect([
      programWeek('GPP', 1, weeks),
      programWeek('SPP', 2, weeks),
      programWeek('SSP', 4, weeks),
    ]).toEqual([1, 6, 12])
  })

  it('counts phases of different lengths, and none for one not in the plan', () => {
    const uneven = { GPP: 3, SPP: 4, SSP: 5 }
    expect([programWeek('SPP', 1, uneven), programWeek('SSP', 5, uneven)]).toEqual([4, 12])
    expect(programWeek('SPP', 2, { GPP: 0, SPP: 4, SSP: 4 })).toBe(2)
  })

  it('clamps a phase week into the phase', () => {
    const weeks = { GPP: 4, SPP: 4, SSP: 4 }
    expect([programWeek('GPP', 0, weeks), programWeek('SPP', 9, weeks)]).toEqual([1, 8])
  })
})

describe('seasonSource', () => {
  const initial = { intakeType: 'initial', completedAt: 1_000, weeksUntilSeason: 8 }
  const checkIn = { intakeType: 'reassessment', completedAt: 2_000, weeksUntilSeason: 8 }

  it('keeps the first game on the intake that set the season', () => {
    expect(seasonSource([checkIn, initial])).toEqual(initial)
  })

  it('uses the newest initial after intake is redone, even with no season', () => {
    const old = { intakeType: 'initial', completedAt: 1_000, weeksUntilSeason: 12 }
    const next = { intakeType: 'initial', completedAt: 5_000, weeksUntilSeason: null }
    expect(seasonSource([old, checkIn, next])).toEqual(next)
    expect(seasonStartsAt(next.completedAt, next.weeksUntilSeason)).toBeNull()
  })

  it('breaks equal-millisecond ties by _creationTime regardless of input order', () => {
    const earlier = {
      intakeType: 'initial',
      completedAt: 5_000,
      _creationTime: 10,
      weeksUntilSeason: 12,
    }
    const later = {
      intakeType: 'initial',
      completedAt: 5_000,
      _creationTime: 20,
      weeksUntilSeason: null,
    }
    expect(seasonSource([earlier, later])).toEqual(later)
    expect(seasonSource([later, earlier])).toEqual(later)
  })

  it('prefers the later array entry when both completedAt and _creationTime tie or omit creation time', () => {
    const first = { intakeType: 'initial', completedAt: 5_000, weeksUntilSeason: 12 }
    const second = { intakeType: 'initial', completedAt: 5_000, weeksUntilSeason: null }
    expect(seasonSource([first, second])).toEqual(second)
    expect(
      seasonSource([
        { ...first, _creationTime: 10 },
        { ...second, _creationTime: 10 },
      ])
    ).toEqual({
      ...second,
      _creationTime: 10,
    })
  })

  it('is null when there is no initial intake', () => {
    expect(seasonSource([checkIn])).toBeNull()
  })
})

describe('seasonStartsAt', () => {
  it('adds the intake weeks to when the intake was answered', () => {
    const answered = new Date(2026, 10, 1).getTime()
    expect(seasonStartsAt(answered, 8)).toBe(answered + 8 * 7 * 24 * 60 * 60 * 1000)
  })

  it('is null with no set season', () => {
    expect([seasonStartsAt(0, undefined), seasonStartsAt(0, null)]).toEqual([null, null])
  })
})
