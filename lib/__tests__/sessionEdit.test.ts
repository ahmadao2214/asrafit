import {
  followRows,
  losesLog,
  ontoRows,
  rowChanges,
  startedDraft,
  touchedSets,
} from '../sessionEdit'
import type { StartedRow } from '../sessionEdit'
import {
  edit,
  mainRows,
  placeKey,
  rowsOf,
  type Choice,
  type Draft,
  type Edit,
} from '../workoutDraft'
import type { Workout } from '../workoutDraft'
import type { SetData } from '../workoutExecution'
import { GYM_SETUP } from '../trainingEquipment'
import type { Movement } from '../workoutFit'

const lift = (slug: string, sets = 3): Movement => ({
  slug,
  name: slug,
  kind: 'lift',
  side: 'push',
  family: slug as Movement['family'],
  sets,
  reps: '8',
  restSeconds: 60,
  buildUp: false,
  longRest: false,
})
const choice = (slug: string): Choice => ({ ...lift(slug), needs: [], recommended: true })
const row = (position: number, slug: string, over: Partial<StartedRow> = {}): StartedRow => ({
  planned: { ...lift(slug), id: String(position), own: lift(slug) },
  sets: 3,
  restSeconds: 60,
  joined: false,
  dropped: false,
  ...over,
})

/** 0 is the warm-up. The athlete added the plank and took the squat out before Start. */
const ROWS = [
  row(1, 'bench'),
  row(2, 'row', { sets: 4 }),
  row(3, 'squat', { dropped: true }),
  row(4, 'plank', { joined: true }),
]
const workoutWith = (
  logged: Record<string, number> = {},
  ageGroup: Workout['athlete']['ageGroup'] = '18-35'
): Workout => ({
  athlete: { ageGroup, yearsOfExperience: 5, phase: 'GPP', week: 1 },
  places: {
    [placeKey(GYM_SETUP)]: {
      rows: ROWS.filter((one) => !one.joined).map((one) => one.planned),
      choices: ['bench', 'plank', 'lunge', 'curl'].map(choice),
    },
  },
  logged,
})
const draft = startedDraft(ROWS, GYM_SETUP, [2, 1, 4])
const after = (workout: Workout, ...edits: Edit[]) =>
  edits.reduce((now, one) => {
    const next = edit(workout, now, one)
    if ('refused' in next) throw new Error(next.refused)
    return next.draft
  }, draft)
const seen = (workout: Workout, now: Draft) =>
  mainRows(rowsOf(workout, now)).map((one) => `${one.id} ${one.slug} ${one.sets}`)

describe('a started workout as a draft', () => {
  it('has the rows, the numbers and the order it is being done in', () => {
    expect(seen(workoutWith(), draft)).toEqual(['2 row 4', '1 bench 3', '4 plank 3'])
  })

  it('changes nothing by itself', () => {
    expect(rowChanges(workoutWith(), draft, draft, 5)).toEqual({ changes: [], order: [2, 1, 4] })
  })

  it('keeps every position: new rows go at the end, whatever the athlete sees', () => {
    const workout = workoutWith()
    const next = after(
      workout,
      { type: 'SWAP', id: '1', slug: 'curl' },
      { type: 'SETS', id: '2', by: -1 },
      { type: 'REMOVE', id: '4' },
      { type: 'ADD', slug: 'lunge' }
    )
    const { changes, order } = rowChanges(workout, draft, next, 5)
    expect(changes.map(({ is, position }) => `${is} ${position}`).sort()).toEqual([
      'dropped 4',
      'new 1',
      'new 5',
      'resized 2',
    ])
    expect(order).toEqual([2, 1, 5])
  })

  it('brings a row that was taken out back to its own place', () => {
    const workout = workoutWith()
    const { changes, order } = rowChanges(
      workout,
      draft,
      after(workout, { type: 'ADD', slug: 'squat' }),
      5
    )
    expect(changes).toMatchObject([{ is: 'new', position: 3, row: { slug: 'squat', sets: 3 } }])
    expect(order).toContain(3)
  })

  it('counts an added exercise as extra for 14–17, not as part of the plan', () => {
    const teen = workoutWith({}, '14-17')
    // The plan's three lifts of 3 sets, and a quarter more: 12. There are 10 now
    const one = after(teen, { type: 'SETS', id: '1', by: 1 }, { type: 'SETS', id: '4', by: 1 })
    expect(edit(teen, one, { type: 'SETS', id: '1', by: 1 })).toEqual({ refused: 'day is full' })
  })

  it('counts sets logged past a row’s own number in the day of 14–17', () => {
    // Two extra sets of the bench were logged: 12 with the rows' 10, so the day is full
    const teen = workoutWith({ '1': 5 }, '14-17')
    expect(edit(teen, draft, { type: 'SETS', id: '4', by: 1 })).toEqual({ refused: 'day is full' })
    expect(edit(teen, draft, { type: 'ADD', slug: 'curl' })).toEqual({ refused: 'day is full' })
    const one = workoutWith({ '1': 4 }, '14-17')
    const full = after(one, { type: 'SETS', id: '4', by: 1 })
    expect(edit(one, full, { type: 'SETS', id: '2', by: 1 })).toEqual({ refused: 'day is full' })
  })
})

describe('an exercise with something logged', () => {
  const workout = workoutWith({ '2': 2 })

  it('is not swapped or removed, and keeps the sets that are done', () => {
    expect(edit(workout, draft, { type: 'SWAP', id: '2', slug: 'curl' })).toEqual({
      refused: 'already begun',
    })
    expect(edit(workout, draft, { type: 'REMOVE', id: '2' })).toEqual({ refused: 'already begun' })
    const two = after(workout, { type: 'SETS', id: '2', by: -1 }, { type: 'SETS', id: '2', by: -1 })
    expect(edit(workout, two, { type: 'SETS', id: '2', by: -1 })).toEqual({
      refused: 'set is done',
    })
    expect(losesLog(workout, draft, two)).toBe(false)
  })

  it('is guarded on the server too, against a change made before the set was logged', () => {
    const blind = workoutWith()
    const cases: Edit[][] = [
      [{ type: 'SWAP', id: '2', slug: 'curl' }],
      [{ type: 'REMOVE', id: '2' }],
      [1, 2, 3].map(() => ({ type: 'SETS', id: '2', by: -1 })),
    ]
    expect(cases.map((edits) => losesLog(workout, draft, after(blind, ...edits)))).toEqual([
      true,
      true,
      true,
    ])
    expect(losesLog(workout, draft, after(blind, { type: 'REMOVE', id: '1' }))).toBe(false)
  })

  it('counts up to the last set logged or skipped', () => {
    const [open, done, skipped]: SetData[] = [
      { completed: false, skipped: false },
      { completed: true, skipped: false },
      { completed: false, skipped: true },
    ]
    expect(touchedSets({ sets: [done, open, skipped, open] })).toBe(3)
    expect(touchedSets({ sets: [open] })).toBe(0)
    expect(touchedSets(undefined)).toBe(0)
  })
})

describe('a log on rows that changed', () => {
  const record = (exerciseId: string, ...reps: (number | null)[]) => ({
    exerciseId,
    completed: reps.every((n) => n !== null),
    skipped: false,
    sets: reps.map((n): SetData =>
      n === null
        ? { completed: false, skipped: false }
        : { completed: true, skipped: false, repsCompleted: n }
    ),
  })
  const base = [record('bench', null, null), record('row', null, null)]
  const now = [record('bench', null, null), record('curl', null, null), record('plank', null)]

  it('keeps what was logged, by position, and takes the new rows as they are', () => {
    const log = [record('bench', 8, null), base[1]]
    expect(ontoRows(log, now, base)).toEqual([log[0], now[1], now[2]])
  })

  it('cannot place a set of an exercise that is gone', () => {
    const log = [base[0], record('row', 8, null)]
    expect(ontoRows(log, now, base)).toBeNull()
    expect(ontoRows(log, now, undefined)).toBeNull()
    // Nor more rows than there are
    expect(ontoRows([...now, now[0]], now, undefined)).toBeNull()
  })

  it('follows on an open screen, and says when a set logged there has nowhere to go', () => {
    const rows = { was: [{}, {}], now: [{}, {}, {}] }
    const log = [record('bench', 8, null), base[1]]
    const calm = followRows({ log, base, stored: now, ...rows })
    expect(calm).toEqual({
      log: [log[0], now[1], now[2]],
      base: [base[0], now[1], now[2]],
      fresh: [1, 2],
      reopened: [],
      lost: false,
    })
    const late = [base[0], record('row', 8, null)]
    expect(followRows({ log: late, base, stored: now, ...rows }).lost).toBe(true)
    // Taken out on another phone while a set of it was logged here
    const out = followRows({ log, base, stored: base, was: [{}, {}], now: [{ dropped: true }, {}] })
    expect(out).toMatchObject({ log: base, lost: true })
  })

  it('opens a finished exercise again when it gets another set, and ends one that loses its last (regression)', () => {
    const follow = (log: ReturnType<typeof record>, stored: ReturnType<typeof record>) => {
      const now = [{ sets: stored.sets.length }]
      return followRows({ log: [log], base: [log], stored: [stored], was: [{}], now }).log[0]
    }
    const done = record('row', 8, 8)
    expect(follow(done, record('row', 8, 8, null))).toEqual({ ...done, completed: false })
    const partly = record('row', 8, 8, null)
    expect(follow(partly, record('row', null, null))).toEqual({ ...partly, completed: true })
    // Logged here since: the set the server doesn't have yet counts
    expect(follow(done, record('row', 8, null)).completed).toBe(true)
    // A cleared extra set had kept its place, and is one of the row's own now
    const cleared = { ...record('row', 8, 8, null), completed: true }
    expect(follow(cleared, record('row', 8, 8, null)).completed).toBe(false)
  })

  it('starts a lift over when it comes back from being skipped for its equipment', () => {
    const skip = { completed: false, skipped: true }
    const skipped = { ...record('row', null, null), sets: [skip, skip] }
    const rows = { was: [{ equipmentSkipped: true }], now: [{}] }
    const stored = [record('row', null, null, null)]
    expect(followRows({ log: [skipped], base: [skipped], stored, ...rows })).toEqual({
      log: stored,
      base: stored,
      fresh: [0],
      reopened: [0],
      lost: false,
    })
    // Done here all the same: the set stays
    const done = { ...skipped, sets: [record('row', 8).sets[0], skip] }
    expect(followRows({ log: [done], base: [skipped], stored, ...rows })).toEqual({
      log: [done],
      base: stored,
      fresh: [],
      reopened: [0],
      lost: false,
    })
  })
})
