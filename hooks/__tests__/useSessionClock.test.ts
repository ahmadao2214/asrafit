import { formatWorkoutClock, workoutClockLabel } from '../useSessionClock'

describe('formatWorkoutClock', () => {
  it('reads m:ss under an hour', () => {
    expect([0, 5, 59, 60, 61, 9 * 60 + 59, 10 * 60, 59 * 60 + 59].map(formatWorkoutClock)).toEqual([
      '0:00',
      '0:05',
      '0:59',
      '1:00',
      '1:01',
      '9:59',
      '10:00',
      '59:59',
    ])
  })

  it('reads h:mm:ss from an hour on', () => {
    expect([3600, 62 * 60 + 9, 2 * 3600 + 5 * 60 + 3].map(formatWorkoutClock)).toEqual([
      '1:00:00',
      '1:02:09',
      '2:05:03',
    ])
  })

  it('drops fractions and never reads below zero', () => {
    expect([12.9, -4].map(formatWorkoutClock)).toEqual(['0:12', '0:00'])
  })
})

describe('workoutClockLabel', () => {
  it('reads whole minutes and hours aloud, not the ticking seconds', () => {
    expect(
      [0, 59, 60, 61, 12 * 60 + 40, 3600, 3600 + 60, 2 * 3600 + 5 * 60].map(workoutClockLabel)
    ).toEqual([
      'Workout time under a minute',
      'Workout time under a minute',
      'Workout time 1 minute',
      'Workout time 1 minute',
      'Workout time 12 minutes',
      'Workout time 1 hour',
      'Workout time 1 hour 1 minute',
      'Workout time 2 hours 5 minutes',
    ])
  })
})
