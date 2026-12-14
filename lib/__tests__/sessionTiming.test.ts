import {
  ABANDONED_AFTER_MS,
  abandonedPause,
  activeSeconds,
  pausedLabel,
  pausedSecondsAfterResume,
} from '../sessionTiming'

const MIN = 60_000
const start = new Date(2026, 10, 14, 9, 0, 0).getTime()

describe('activeSeconds', () => {
  it('counts from the start when the session was never paused', () => {
    expect(activeSeconds({ startedAt: start }, start + 10 * MIN)).toBe(600)
  })

  it('leaves out time spent paused before a resume', () => {
    expect(activeSeconds({ startedAt: start, pausedSeconds: 3600 }, start + 70 * MIN)).toBe(600)
  })

  it('stops at the pause while the session is still paused', () => {
    expect(
      activeSeconds({ startedAt: start, pausedAt: start + 5 * MIN }, start + 24 * 60 * MIN)
    ).toBe(300)
  })

  // Founder, iPhone 17: a workout finished ~15 days after its start read about
  // 21,000 minutes. Back from the warm-up left without pausing, so the clock
  // ran the whole time away. Leaving pauses now; resuming adds the time away.
  it('counts only the workout when the athlete left at the warm-up and came back days later', () => {
    const DAY = 24 * 60 * MIN
    const leftAt = start + 2 * MIN
    const back = start + 15 * DAY
    const resumed = {
      startedAt: start,
      pausedSeconds: pausedSecondsAfterResume({ startedAt: start, pausedAt: leftAt }, back),
    }
    expect(Math.round(activeSeconds(resumed, back + 40 * MIN) / 60)).toBe(42)
    // The same session never paused: the bad duration
    expect(Math.round(activeSeconds({ startedAt: start }, back + 40 * MIN) / 60)).toBe(21_640)
  })

  it('never goes negative', () => {
    expect(activeSeconds({ startedAt: start, pausedSeconds: 999 }, start)).toBe(0)
  })
})

describe('pausedSecondsAfterResume', () => {
  it('adds the length of the pause that just ended', () => {
    expect(
      pausedSecondsAfterResume(
        { startedAt: start, pausedAt: start + MIN, pausedSeconds: 30 },
        start + 3 * MIN
      )
    ).toBe(150)
  })

  it('keeps the total when the session is not paused', () => {
    expect(pausedSecondsAfterResume({ startedAt: start, pausedSeconds: 30 }, start + 3 * MIN)).toBe(
      30
    )
  })
})

describe('pausedLabel', () => {
  const now = new Date(2026, 10, 14, 18, 0, 0)

  it('says today for a pause earlier the same day', () => {
    expect(pausedLabel(new Date(2026, 10, 14, 7, 0, 0).getTime(), now)).toBe('Paused earlier today')
  })

  it('says yesterday across midnight', () => {
    expect(pausedLabel(new Date(2026, 10, 13, 23, 30, 0).getTime(), now)).toBe('Paused yesterday')
  })

  it('names the date for an older pause', () => {
    expect(pausedLabel(new Date(2026, 10, 10, 12, 0, 0).getTime(), now)).toBe(
      'Paused Tuesday, Nov 10'
    )
  })
})

describe('abandonedPause', () => {
  it('pauses a session left open at its last save', () => {
    const clock = { startedAt: start, lastActiveAt: start + 20 * MIN }
    const decision = abandonedPause(clock, start + 3 * 60 * MIN)
    expect(decision).toEqual({ pausedAt: start + 20 * MIN })
    // The clock then stands at the last save
    expect(activeSeconds({ ...clock, pausedAt: start + 20 * MIN }, start + 5 * 60 * MIN)).toBe(1200)
  })

  it('waits while the last save or heartbeat is under ABANDONED_AFTER_MS old', () => {
    const clock = { startedAt: start, lastActiveAt: start + 20 * MIN }
    expect(abandonedPause(clock, start + 20 * MIN + 15_000)).toEqual({
      waitMs: ABANDONED_AFTER_MS - 15_000,
    })
    expect(abandonedPause(clock, start + 20 * MIN + ABANDONED_AFTER_MS)).toEqual({
      pausedAt: start + 20 * MIN,
    })
  })

  it('leaves a paused session alone', () => {
    expect(abandonedPause({ startedAt: start, pausedAt: start + MIN }, start + 60 * MIN)).toBeNull()
  })

  it('pauses a session with no saved activity at now', () => {
    expect(abandonedPause({ startedAt: start }, start + 90 * MIN)).toEqual({
      pausedAt: start + 90 * MIN,
    })
  })

  it('keeps the pause between the start and now', () => {
    expect(
      abandonedPause({ startedAt: start, lastActiveAt: start - 5 * MIN }, start + 60 * MIN)
    ).toEqual({ pausedAt: start })
  })
})
