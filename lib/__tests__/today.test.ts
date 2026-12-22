import {
  todayHeading,
  phaseWeekSegments,
  countMainExercises,
  msUntilNextMidnight,
  pregameTicker,
  pregameWord,
} from '../today'

describe('todayHeading', () => {
  it('names the weekday, short month and day', () => {
    expect(todayHeading(new Date(2026, 10, 14))).toBe('Saturday, Nov 14')
    expect(todayHeading(new Date(2027, 0, 4))).toBe('Monday, Jan 4')
  })
})

describe('phaseWeekSegments', () => {
  it('marks earlier weeks done, this week current, later weeks upcoming', () => {
    expect(phaseWeekSegments(2, 4)).toEqual(['done', 'current', 'upcoming', 'upcoming'])
  })

  it('starts a phase with the first week current', () => {
    expect(phaseWeekSegments(1, 4)).toEqual(['current', 'upcoming', 'upcoming', 'upcoming'])
  })

  it('clamps a week past the end of the phase to the last segment', () => {
    expect(phaseWeekSegments(6, 3)).toEqual(['done', 'done', 'current'])
  })

  it('always returns at least one segment', () => {
    expect(phaseWeekSegments(1, 0)).toEqual(['current'])
  })
})

describe('countMainExercises', () => {
  it('leaves out warmup exercises, marked by section or by the older notes field', () => {
    expect(
      countMainExercises([
        { section: 'warmup' },
        { notes: 'Warmup' },
        { section: 'main' },
        {},
        { section: 'main', notes: 'Warmup' },
      ])
    ).toBe(3)
  })

  it('handles a missing list', () => {
    expect(countMainExercises(undefined)).toBe(0)
  })
})

describe('msUntilNextMidnight', () => {
  it('counts to the next local midnight', () => {
    expect(msUntilNextMidnight(new Date(2026, 10, 14, 23, 59, 0))).toBe(60 * 1000)
    expect(msUntilNextMidnight(new Date(2026, 10, 14, 0, 0, 0))).toBe(24 * 60 * 60 * 1000)
  })
})

describe('the PRE-GAME ticker', () => {
  it("uses the sport's own word for the start where it reads naturally", () => {
    expect(pregameTicker('basketball', 'Back Squat')).toEqual({
      key: 'Tip-off',
      text: 'Back Squat first',
    })
    expect(pregameTicker('soccer', 'Back Squat')).toEqual({
      key: 'Kickoff',
      text: 'Back Squat first',
    })
    expect(pregameTicker('track-sprints-jumps', 'Box Jump')).toEqual({
      key: 'On your marks',
      text: 'Box Jump first',
    })
    expect(pregameWord('baseball')).toBe('First pitch')
  })

  it('says "First up" for every other sport, and nothing without a lift', () => {
    expect(pregameTicker('weightlifting', 'Back Squat')).toEqual({
      key: 'First up',
      text: 'Back Squat',
    })
    expect(pregameTicker('basketball', null)).toBeNull()
  })
})
