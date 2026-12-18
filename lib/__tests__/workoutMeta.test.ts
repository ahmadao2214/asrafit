import { warmupSummary, workoutMetaLine } from '../workoutMeta'

describe('warmupSummary', () => {
  it('reads a warmup as its duration and exercise count, with no phase count', () => {
    expect(warmupSummary({ durationMin: 8, exerciseCount: 9 })).toBe('~8 min · 9 exercises')
  })

  it('leaves out a zero duration and uses the singular for one exercise', () => {
    expect(warmupSummary({ durationMin: 0, exerciseCount: 1 })).toBe('1 exercise')
  })

  it('is empty when there is nothing to say', () => {
    expect(warmupSummary({ durationMin: 0, exerciseCount: 0 })).toBe('')
  })
})

describe('workoutMetaLine', () => {
  it('joins minutes, exercise count and intensity', () => {
    expect(workoutMetaLine({ minutes: 40, exerciseCount: 7, intensity: 'Moderate' })).toBe(
      '~40 min · 7 exercises · Moderate'
    )
  })

  it('skips parts that are missing or zero', () => {
    expect(workoutMetaLine({ minutes: 0, exerciseCount: 1 })).toBe('1 exercise')
    expect(workoutMetaLine({ minutes: 35 })).toBe('~35 min')
  })
})
