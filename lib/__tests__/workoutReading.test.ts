import {
  lockedLine,
  minutesLeft,
  plannedWarmupText,
  readingRows,
  type Progress,
} from '../workoutReading'

type Row = Parameters<typeof readingRows>[0][number]
const row = (name: string, over: Partial<Row> = {}): Row =>
  ({
    exerciseId: name,
    exercise: { name, slug: name.toLowerCase().replace(/ /g, '_') },
    sets: 4,
    reps: '8',
    restSeconds: 120,
    section: 'main',
    ...over,
  }) as Row

const warmup = row('Leg Swing', { sets: 2, reps: '10', restSeconds: 0, section: 'warmup' })
const squat = row('Back Squat')
const press = row('Bench Press', { sets: 3, scaledSets: 2 })
const over: Progress = { sets: 4, isOver: true }

describe('a workout that can only be read', () => {
  it('lists what to do, what is done and what was left out', () => {
    const rows = readingRows(
      [squat, press, row('Row', { equipmentSkipped: true })],
      [over, undefined, undefined]
    )
    expect(rows.map(({ dose, line, isDone }) => [dose, line, isDone])).toEqual([
      ['4 × 8', '2:00 rest', true],
      ['2 × 8', '2:00 rest', false],
      ['Skipped', '', false],
    ])
    expect(rows[0].spoken).toMatch(/^Back Squat\. Done/)
    expect(rows[2].spoken).toMatch(/^Row\. Skipped/)
  })

  it('counts the minutes still to do, without the warm-up once lifting has begun', () => {
    const all = [warmup, squat, press]
    const none = minutesLeft(all, [], false)
    const begun = minutesLeft(all, [undefined, { sets: 1, isOver: false }], true)
    const nearly = minutesLeft(all, [undefined, over], true)
    expect(none).toBeGreaterThan(begun)
    expect(begun).toBeGreaterThan(nearly)
    expect(minutesLeft(all, [over, over, over], true)).toBe(5)
  })

  it('says how long the warm-up is, or that it is left out', () => {
    expect(plannedWarmupText([warmup, warmup, squat])).toMatch(/^\d+ min$/)
    expect(plannedWarmupText([squat])).toBe('Skipped')
  })

  it('leaves drills taken out before Start out of the warm-up’s time (regression)', () => {
    const out = { ...warmup, dropped: true }
    expect(plannedWarmupText([warmup, out, squat])).toBe(plannedWarmupText([warmup, squat]))
    expect(plannedWarmupText([warmup, out, squat])).not.toBe(
      plannedWarmupText([warmup, warmup, squat])
    )
    expect(plannedWarmupText([out, squat])).toBe('Skipped')
  })

  it('says what unlocks a later phase', () => {
    expect(lockedLine(55, 'SPP', false)).toBe('55 min · Unlocks after your Build phase')
    expect(lockedLine(55, 'SPP', true)).toBe('55 min · Your check-in unlocks this workout')
    expect(lockedLine(null, 'SSP', true)).toBe('Your check-in unlocks this workout')
  })
})
