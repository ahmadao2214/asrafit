import { hasUnsaved, takeLateSets } from '../lateSets'
import type { ExerciseCompletion, SetData } from '../workoutExecution'

const open: SetData = { completed: false, skipped: false }
const skip: SetData = { completed: false, skipped: true }
const done = (weight: number): SetData => ({
  completed: true,
  skipped: false,
  weight,
  repsCompleted: 8,
})
const row = (sets: SetData[], exerciseId = 'squat'): ExerciseCompletion => ({
  exerciseId,
  sets,
  skipped: false,
  completed: sets.every((set) => set.completed || set.skipped),
})
const take = (
  stored: SetData[],
  log: SetData[],
  base: SetData[] | undefined,
  {
    isFinished = true,
    dropped = false,
    count = 2,
    mayRepeat = true,
    mayCorrect = true,
    most = undefined as number | undefined,
    sent = [] as SetData[][],
  } = {}
) => {
  const { exercises, changed, notKept } = takeLateSets({
    stored: [row(stored)],
    log: [row(log)],
    base: base && [row(base)],
    sent: sent.map((sets) => [row(sets)]),
    rows: [{ exerciseId: 'squat', count, most, dropped }],
    isFinished,
    mayRepeat,
    mayCorrect,
  })
  return { sets: exercises[0].sets, record: exercises[0], changed, notKept }
}

describe('late sets', () => {
  it.each<[string, SetData[], SetData[], SetData[] | undefined, SetData[], string[]]>([
    [
      'fills a set still open',
      [done(100), open],
      [done(100), done(105)],
      [done(100), open],
      [done(100), done(105)],
      [],
    ],
    [
      'fills a set the other phone skipped',
      [done(100), skip],
      [done(100), done(105)],
      [done(100), open],
      [done(100), done(105)],
      [],
    ],
    [
      'never writes over the other phone',
      [done(100), done(90)],
      [done(100), done(105)],
      [done(100), open],
      [done(100), done(90)],
      ['0.1'],
    ],
    [
      'corrects a set only this phone changed',
      [done(100), open],
      [done(110), open],
      [done(100), open],
      [done(110), open],
      [],
    ],
    [
      'leaves a set both corrected',
      [done(120), open],
      [done(110), open],
      [done(100), open],
      [done(120), open],
      ['0.0'],
    ],
    [
      'takes back a set this phone un-logged',
      [done(100), done(105)],
      [done(100), open],
      [done(100), done(105)],
      [done(100), open],
      [],
    ],
    [
      'doesn’t un-log what the other phone logged',
      [done(100), done(90)],
      [done(100), open],
      [done(100), open],
      [done(100), done(90)],
      [],
    ],
    [
      'leaves a skip and a plan out of a finished workout',
      [open, open],
      [skip, { ...open, weight: 90 }],
      [open, open],
      [open, open],
      [],
    ],
    [
      'an old app that sends no base only fills',
      [done(100), open],
      [open, done(105)],
      undefined,
      [done(100), done(105)],
      [],
    ],
    [
      'keeps an added set',
      [done(1), done(2)],
      [done(1), done(2), done(3)],
      [done(1), done(2)],
      [done(1), done(2), done(3)],
      [],
    ],
    [
      'keeps an added set beside the other phone’s',
      [done(1), done(2), done(9)],
      [done(1), done(2), done(3)],
      [done(1), done(2)],
      [done(1), done(2), done(9), done(3)],
      [],
    ],
    [
      'adds a set once when it is sent again',
      [done(1), done(2), done(9), done(3)],
      [done(1), done(2), done(3)],
      [done(1), done(2)],
      [done(1), done(2), done(9), done(3)],
      [],
    ],
    [
      'keeps a second added set like the first',
      [done(1), done(2), done(3)],
      [done(1), done(2), done(3), done(3)],
      [done(1), done(2), done(3)],
      [done(1), done(2), done(3), done(3)],
      [],
    ],
    [
      'leaves no gap for an added set un-logged',
      [done(1), done(2), done(3)],
      [done(1), done(2), open],
      [done(1), done(2), done(3)],
      [done(1), done(2)],
      [],
    ],
  ])('%s', (_, stored, log, base, sets, notKept) => {
    expect(take(stored, log, base)).toMatchObject({ sets, notKept })
  })

  it.each<[string, SetData[], SetData[], SetData[], SetData[]]>([
    ['a planned set', [done(100), open], [done(105), open], [done(100), open], [done(105), open]],
    ['a set un-logged', [done(100), open], [open, open], [done(100), open], [open, open]],
    [
      'an added set',
      [done(1), done(2), done(100)],
      [done(1), done(2), done(105)],
      [done(1), done(2), done(100)],
      [done(1), done(2), done(105)],
    ],
    [
      'an added set that has another place there',
      [done(1), done(2), done(9), done(100)],
      [done(1), done(2), done(105)],
      [done(1), done(2), done(100)],
      [done(1), done(2), done(9), done(105)],
    ],
    [
      'an added set, and not the other phone’s just like it',
      [done(1), done(2), done(100), done(100)],
      [done(1), done(2), done(105)],
      [done(1), done(2), done(100)],
      [done(1), done(2), done(105), done(100)],
    ],
  ])('corrects as its own what it sent without an answer: %s', (_, stored, log, sent, sets) => {
    const base = [stored.length > 2 ? done(1) : open, stored.length > 2 ? done(2) : open]
    for (const isFinished of [true, false]) {
      const once = take(stored, log, base, { sent: [sent], isFinished })
      expect(once).toMatchObject({ sets, notKept: [] })
      // Sent again, because the answer never came
      expect(take(once.sets, log, base, { sent: [sent], isFinished }).changed).toBe(false)
      // It never got there: nothing to correct
      const missed = take(base, log, base, { sent: [sent], isFinished })
      expect(missed).toMatchObject({ sets: log, notKept: [] })
    }
  })

  it('keeps an added set that was removed, sent like that, and logged again', () => {
    const base = [done(1), done(2), done(3)]
    const sent = [[done(1), done(2)]]
    const late = take([done(1), done(2)], base, base, { sent })
    expect(late).toMatchObject({ sets: base, notKept: [] })
  })

  it('says nothing about a corrected added set that is already there, one place up', () => {
    const base = [done(1), done(2), done(3), done(3)]
    const log = [done(1), done(2), open, done(4)]
    const once = take(base, log, base)
    expect(once).toMatchObject({ sets: [done(1), done(2), done(4)], notKept: [] })
    expect(take(once.sets, log, base)).toMatchObject({ changed: false, notKept: [] })
  })

  it('leaves a logged set as it is once corrections are over, and still fills an empty one', () => {
    const base = [done(100), open]
    const late = take(base, [done(110), done(105)], base, { mayCorrect: false })
    expect(late).toMatchObject({ sets: [done(100), done(105)], notKept: ['0.0'] })
    // Un-logged here and still there is said as well
    expect(take(base, [open, open], base, { mayCorrect: false })).toMatchObject({
      changed: false,
      notKept: ['0.0'],
    })
  })

  it('takes an added set after one that was un-logged, and stops when the exercise is full', () => {
    const base = [done(1), done(2), open]
    for (const isFinished of [true, false]) {
      const late = take(base, [done(1), done(2), open, done(35)], base, { most: 3, isFinished })
      expect(late.notKept).toEqual([])
      expect(late.sets.filter((set) => set.completed)).toEqual([done(1), done(2), done(35)])
      const more = take(late.sets, [...late.sets, done(40)], late.sets, { most: 3, isFinished })
      expect(more).toMatchObject({ changed: false, notKept: [`0.${late.sets.length}`] })
    }
  })

  it('un-logs an added set whose place closed up after the finish', () => {
    const stored = [done(1), done(2), done(3), done(4)]
    const base = [done(1), done(2), done(3), open, done(4)]
    expect(take(stored, [done(1), done(2), done(3), open, open], base).sets).toEqual(
      stored.slice(0, 3)
    )
  })

  it('takes no more sets than the app allows, wherever they are put', () => {
    const base = [done(1), done(2)]
    const many = [...base, ...Array.from({ length: 50 }, (_, i) => done(i + 3))]
    const { sets, notKept } = take(base, many, base, { most: 4 })
    expect(sets).toEqual([1, 2, 3, 4].map(done))
    expect(notKept).toHaveLength(48)
    const far = [...base, ...Array.from({ length: 900 }, () => open), done(3)]
    expect(take(base, far, base, { most: 4, isFinished: false }).sets.length).toBeLessThan(5)
  })

  it.each([
    { weight: -5 },
    { weight: 1e9 },
    { repsCompleted: -1 },
    { repsCompleted: 1e9 },
    { rpe: 11 },
    { durationSeconds: 1e9 },
    { weight: NaN },
  ])('refuses %p', (values) => {
    const late = take([open, open], [{ ...done(100), ...values }, done(105)], [open, open])
    expect(late).toMatchObject({ sets: [open, done(105)], notKept: ['0.0'] })
  })

  it('names the sets of an exercise that was taken out, and only the logged ones', () => {
    const late = take([open, open], [done(100), skip], [open, open], { dropped: true })
    expect(late).toMatchObject({ sets: [open, open], changed: false, notKept: ['0.0'] })
    const gone = takeLateSets({
      stored: [row([open], 'bench')],
      log: [row([done(100)])],
      base: undefined,
      rows: [{ exerciseId: 'bench', count: 1 }],
      isFinished: true,
      mayRepeat: true,
    })
    expect(gone).toMatchObject({ changed: false, notKept: ['0.0'] })
  })

  it('makes an exercise with its last set complete, and no longer skipped', () => {
    const { exercises } = takeLateSets({
      stored: [{ ...row([done(1), open]), skipped: true }],
      log: [row([done(1), done(2)])],
      base: [row([done(1), open])],
      rows: [{ exerciseId: 'squat', count: 2 }],
      isFinished: true,
      mayRepeat: true,
    })
    expect(exercises[0]).toMatchObject({ completed: true, skipped: false })
  })

  it('keeps an added set just like the other phone’s, unless it may be the same one again', () => {
    const [base, stored] = [
      [done(1), done(2)],
      [done(1), done(2), done(3)],
    ]
    expect(take(stored, stored, base, { mayRepeat: false }).sets).toEqual([...stored, done(3)])
    expect(take(stored, stored, base).changed).toBe(false)
  })

  it('keeps a skip and a plan while the workout still runs', () => {
    const plan = { ...open, weight: 90 }
    expect(take([open, open], [skip, plan], [open, open], { isFinished: false }).sets).toEqual([
      skip,
      plan,
    ])
  })

  it('tells a log with something of its own from one without', () => {
    expect(hasUnsaved([row([done(1), open])], [row([done(1), open])])).toBe(false)
    expect(hasUnsaved([row([done(1), done(2)])], [row([done(1), open])])).toBe(true)
    expect(hasUnsaved([row([done(1)])], [row([done(1), done(2)])])).toBe(true)
    // Back to what the server had, with another value on its way
    expect(hasUnsaved([row([done(1)])], [row([done(1)])], [[row([done(2)])]])).toBe(true)
  })
})
