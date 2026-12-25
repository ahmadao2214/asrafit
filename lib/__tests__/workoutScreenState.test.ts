import { GYM, HOME, SAMPLE_NAMES, workoutFixture } from '../../jest/workoutFixture'
import {
  atTime,
  brokenRule,
  isSame,
  leastRestOf,
  mainRows,
  minutesShown,
  mostSetsOf,
  placeKey,
  planDraft,
  rowsOf,
  setByHand,
  timeNote,
  type DraftRow,
  type Workout,
} from '../workoutDraft'
import { isTraining, roomInDay } from '../workoutFit'
import { workoutMinutes } from '../workoutMinutes'
import {
  canReset,
  canUndo,
  entersOvertime,
  openWorkout,
  shownDraft,
  workoutStep,
  type WorkoutEvent,
  type WorkoutScreenState,
} from '../workoutScreenState'

const start = () => openWorkout(planDraft(GYM))
const run = (workout: Workout, state: WorkoutScreenState, ...events: WorkoutEvent[]) =>
  events.reduce((now, event) => workoutStep(workout, now, event), state)
const turnTo = (to: number): WorkoutEvent[] => [{ type: 'TAP_TIME', to }, { type: 'ARRIVE' }]
const typeIn = (minutes: number): WorkoutEvent[] => [
  { type: 'TYPE' },
  { type: 'TYPED', minutes },
  { type: 'ARRIVE' },
]
const rowIn = (workout: Workout, state: WorkoutScreenState, id: string) =>
  rowsOf(workout, state.draft).find((row) => row.id === id)
const numbers = (row: DraftRow | undefined) =>
  row && `${row.slug} ${row.removed ? 'removed' : row.sets}×${row.restSeconds}`
const liftIds = (workout: Workout) =>
  mainRows(rowsOf(workout, planDraft(GYM)))
    .filter((row) => row.kind === 'lift')
    .map((row) => row.id)

const lower = workoutFixture('lower')
const upper = workoutFixture('upper')
const teen = workoutFixture('teen')

// ── Every event from every state nearby ──────────────────────────────────────

const ROW_EDITS = ['SETS', 'REST', 'REMOVE', 'ADD', 'SWAP', 'MOVE']

/** A few events of each kind, on rows of every sort. */
function eventsFrom(workout: Workout, state: WorkoutScreenState): WorkoutEvent[] {
  const main = mainRows(rowsOf(workout, state.draft)).filter((row) => row.kind !== 'cooldown')
  const plan = main.filter((row) => row.from === 'plan')
  const dial = main.find((row) => row.from === 'dial')
  const hand = main.find((row) => row.from === 'hand')
  const atGym = state.draft.place.mode === 'gym'
  const events: WorkoutEvent[] = [
    { type: 'TOUCH' },
    { type: 'TYPE' },
    { type: 'QUIET' },
    { type: 'UNDO' },
    { type: 'RESET' },
    { type: 'SETTLE' },
    { type: 'ARRIVE' },
    { type: 'CLOCK', size: state.clock === 'strip' ? 'full' : 'strip' },
    state.sheet.is === 'none' ? { type: 'OPEN', sheet: { is: 'place' } } : { type: 'CLOSE' },
    { type: 'PLACE', to: atGym ? HOME : GYM },
    { type: 'ADD', slug: 'side_plank' },
    { type: 'ADD', slug: 'goblet_squat' },
    ...[30, 55, 90, 120].map((to): WorkoutEvent => ({ type: 'TAP_TIME', to })),
  ]
  if (state.turn.is === 'finger') events.push({ type: 'PASS', at: 40 }, { type: 'LIFT' })
  if (state.turn.is === 'typing') {
    events.push(
      { type: 'TYPING', minutes: 52 },
      { type: 'TYPED', minutes: 57 },
      { type: 'TYPED', minutes: null }
    )
  }
  for (const row of [plan.at(0), plan.at(-1), dial, hand]) {
    if (!row) continue
    const { id } = row
    events.push(
      { type: 'SETS', id, by: 1 },
      { type: 'SETS', id, by: -1 },
      { type: 'REST', id, by: 1 },
      { type: 'REST', id, by: -1 },
      { type: 'REMOVE', id },
      { type: 'MOVE', id, by: 1 },
      { type: 'SWAP', id, slug: 'push_up' }
    )
  }
  return events
}

/** The rules one step has to keep. Says which broke. */
function brokenBy(
  workout: Workout,
  before: WorkoutScreenState,
  event: WorkoutEvent,
  after: WorkoutScreenState
): string[] {
  const broken: string[] = []
  const check = (rule: string, holds: boolean) => {
    if (!holds) broken.push(`${rule} (${JSON.stringify(event)})`)
  }
  const rows = rowsOf(workout, after.draft)
  const main = mainRows(rows)
  const settled = workoutStep(workout, before, { type: 'SETTLE' })

  const copy = JSON.parse(JSON.stringify(after.draft))
  check('a saved draft gives the same rows', isSame(rowsOf(workout, copy), rows))

  const isTurnEnd = ['ARRIVE', 'SETTLE', 'TOUCH', 'TAP_TIME', 'TYPE', 'OPEN'].includes(event.type)
  if (isTurnEnd && before.run !== 'time') {
    for (const row of rowsOf(workout, before.draft)) {
      const mine = setByHand(before.draft, row)
      const now = rows.find((other) => other.id === row.id)
      const isMine = row.from === 'hand'
      if (row.removed) check('a removed row stays removed', !!now?.removed)
      else {
        if (mine.sets || isMine) check('hand-set sets stay', now?.sets === row.sets)
        if (mine.rest || isMine) check('hand-set rest stays', now?.restSeconds === row.restSeconds)
      }
    }
  }

  if (ROW_EDITS.includes(event.type) && !after.refused) {
    const id = 'id' in event ? event.id : undefined
    const slug = 'slug' in event && event.type === 'ADD' ? event.slug : undefined
    const others = rowsOf(workout, settled.draft).filter(
      (row) => row.id !== id && !(row.removed && row.slug === slug)
    )
    check(
      'an edit changes its own row only',
      others.every((row) => numbers(rows.find((now) => now.id === row.id)) === numbers(row))
    )
    const known = new Set(others.filter((row) => !row.removed).map((row) => row.id))
    const order = (list: DraftRow[]) =>
      mainRows(list)
        .map((row) => row.id)
        .filter((other) => known.has(other))
    check('an edit moves no other row', isSame(order(rows), order(rowsOf(workout, settled.draft))))
  }

  if (!['UNDO', 'TOUCH', 'TAP_TIME', 'OPEN'].includes(event.type) && after.turn.is === 'rest') {
    const isOneStep = after.past.length === settled.past.length + 1
    if (isOneStep) {
      const back = workoutStep(workout, after, { type: 'UNDO' })
      check('Undo gives back the draft before', isSame(back.draft, settled.draft))
    }
  }
  const waits = ['PASS', 'LIFT', 'TYPING', 'TYPED', 'CLOSE', 'QUIET'].includes(event.type)
  if (waits || (event.type === 'CLOCK' && before.turn.is !== 'typing')) {
    check('the draft waits for the wheel', after.draft === before.draft)
  }

  check(
    `the server takes it: ${brokenRule(workout, after.draft)}`,
    !brokenRule(workout, after.draft)
  )
  const training = main.filter((row) => isTraining(row) && row.sets > 0)
  check('one exercise stays', training.length > 0)
  check('no exercise twice', new Set(main.map((row) => row.slug)).size === main.length)
  check('no row twice', new Set(rows.map((row) => row.id)).size === rows.length)
  for (const row of training) {
    check('most sets', row.sets <= mostSetsOf(workout, row))
    const least = Math.min(leastRestOf(workout, row), row.plannedRestSeconds)
    check('least rest', row.restSeconds >= least)
  }
  const plan = workout.places[placeKey(after.draft.place)].rows
  check('the day limit under 18', roomInDay(plan, rows, workout.athlete) >= 0)
  const { never } = after.draft.hand
  check(
    'nothing taken out is offered again',
    !rows.some((row) => row.from === 'dial' && never.includes(row.slug))
  )

  let out = after
  if (out.turn.is === 'finger') out = workoutStep(workout, out, { type: 'LIFT' })
  if (out.turn.is === 'typing') out = workoutStep(workout, out, { type: 'TYPED', minutes: null })
  out = run(workout, out, { type: 'ARRIVE' }, { type: 'CLOSE' })
  check('there is always a way out', out.turn.is === 'rest' && out.sheet.is === 'none')

  if (after.turn.is === 'rest') {
    const shown = minutesShown(workout, after.draft)
    check('the clock is close', Math.abs(shown - workoutMinutes(rows)) <= 2.5001 || shown === 5)
    const again = run(workout, after, ...turnTo(shown))
    check('asking for the time shown changes nothing', again.draft === after.draft)
  }
  return broken
}

describe.each(SAMPLE_NAMES)('the workout screen: %s', (name) => {
  const workout = workoutFixture(name)

  it('keeps every rule for every pair of events', () => {
    const broken = new Set<string>()
    const seen = new Set<string>()
    let states = [start()]
    for (let depth = 0; depth < 2; depth++) {
      const next: WorkoutScreenState[] = []
      for (const state of states) {
        for (const event of eventsFrom(workout, state)) {
          const after = workoutStep(workout, state, event)
          brokenBy(workout, state, event, after).forEach((rule) => broken.add(rule))
          const key = JSON.stringify(after)
          if (seen.has(key)) continue
          seen.add(key)
          next.push(after)
        }
      }
      states = next
    }
    expect([...broken]).toEqual([])
  })

  it('keeps every rule through long random plays, and Undo walks all the way back', () => {
    const broken = new Set<string>()
    let seed = 7
    const upTo = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let game = 0; game < 5; game++) {
      let state = start()
      for (let i = 0; i < 40; i++) {
        const events = eventsFrom(workout, state)
        const event = events[upTo(events.length)]
        const after = workoutStep(workout, state, event)
        brokenBy(workout, state, event, after).forEach((rule) => broken.add(rule))
        state = after
      }
      state = workoutStep(workout, state, { type: 'SETTLE' })
      while (canUndo(state)) state = workoutStep(workout, state, { type: 'UNDO' })
      if (!isSame(state.draft, start().draft)) broken.add('Undo did not reach the plan')
    }
    expect([...broken]).toEqual([])
  })
})

// ── What the athlete sees ────────────────────────────────────────────────────

describe('asking for a time', () => {
  it('opens on the plan, and asking for its own time does not add a set', () => {
    const state = run(lower, start(), ...turnTo(minutesShown(lower, start().draft)))
    expect(state).toEqual(start())
    const awayAndBack = run(lower, start(), ...turnTo(90), { type: 'QUIET' }, ...turnTo(55))
    expect(rowsOf(lower, awayAndBack.draft)).toEqual(rowsOf(lower, start().draft))
  })

  it('shows a typed time as typed until something changes', () => {
    const state = run(upper, start(), ...typeIn(57))
    expect(minutesShown(upper, state.draft)).toBe(57)
    const [first] = liftIds(upper)
    const edited = run(upper, state, { type: 'SETS', id: first, by: -1 })
    expect(minutesShown(upper, edited.draft) % 5).toBe(0)
  })

  it('keeps typed times from 10 to 120, and leaves on nothing', () => {
    expect(run(lower, start(), { type: 'TYPE' }, { type: 'TYPED', minutes: 500 }).turn).toEqual({
      is: 'gliding',
      to: 120,
      typed: true,
    })
    expect(run(lower, start(), { type: 'TYPE' }, { type: 'TYPED', minutes: null })).toEqual(start())
  })

  it('takes the number in the field when something else ends the typing', () => {
    const typing = run(lower, start(), { type: 'TYPE' }, { type: 'TYPING', minutes: 57 })
    expect(shownDraft(lower, typing)).toBe(typing.draft)
    const typed = run(lower, start(), ...typeIn(57)).draft
    const ends: WorkoutEvent[] = [
      { type: 'SETTLE' },
      { type: 'CLOCK', size: 'strip' },
      { type: 'OPEN', sheet: { is: 'add' } },
    ]
    for (const end of ends) {
      expect(workoutStep(lower, typing, end)).toMatchObject({ draft: typed, turn: { is: 'rest' } })
    }
    const emptied = run(lower, typing, { type: 'TYPING', minutes: null }, { type: 'SETTLE' })
    expect(emptied).toEqual(start())
  })

  it('says why it rests on another time', () => {
    const at = (workout: Workout, ...events: WorkoutEvent[]) =>
      timeNote(workout, run(workout, start(), ...events).draft)
    expect(at(teen, ...turnTo(60))).toBe('tops out at')
    expect(at(lower, ...turnTo(90))).toBeNull()
    const heldRows = liftIds(lower).map((id): WorkoutEvent => ({ type: 'SETS', id, by: -1 }))
    // No plan of today's needs more than 10 minutes, so ask for less than the wheel does
    expect(timeNote(lower, atTime(lower, start().draft, 5, false))).toBe('cannot go under')
    expect(at(lower, ...heldRows, ...turnTo(10))).toBe('needs at least')
  })

  it('signals overtime once, on the way up', () => {
    expect(entersOvertime(85, 90)).toBe(true)
    expect(entersOvertime(90, 95)).toBe(false)
    expect(entersOvertime(95, 60)).toBe(false)
  })
})

describe('editing a row', () => {
  const [first, second] = liftIds(lower)

  it('holds a hand-set number at every time, and lets go when it is put back', () => {
    const planned = rowIn(lower, start(), first)!.sets
    const held = run(lower, start(), { type: 'SETS', id: first, by: -1 })
    expect(setByHand(held.draft, rowIn(lower, held, first)!).sets).toBe(true)
    expect(rowIn(lower, run(lower, held, ...turnTo(120)), first)!.sets).toBe(planned - 1)
    const back = run(lower, held, { type: 'QUIET' }, { type: 'SETS', id: first, by: 1 })
    expect(back.draft).toEqual(start().draft)
  })

  it('makes an added exercise the athlete’s once they change it, in the same place', () => {
    const full = run(lower, start(), ...turnTo(90))
    const pick = rowsOf(lower, full.draft).find((row) => row.from === 'dial')!
    const place = (state: WorkoutScreenState) =>
      mainRows(rowsOf(lower, state.draft)).findIndex((row) => row.id === pick.id)
    const mine = run(lower, full, { type: 'SETS', id: pick.id, by: -1 })
    expect(rowIn(lower, mine, pick.id)).toMatchObject({ from: 'hand', sets: pick.sets - 1 })
    expect(place(mine)).toBe(place(full))
    expect(rowIn(lower, run(lower, mine, ...turnTo(30)), pick.id)!.sets).toBe(pick.sets - 1)
    // Moving it doesn't make it theirs
    const moved = run(lower, full, { type: 'MOVE', id: pick.id, by: -1 })
    expect(rowIn(lower, moved, pick.id)!.from).toBe('dial')
  })

  it('never offers an exercise again once it was taken out', () => {
    const full = run(lower, start(), ...turnTo(90))
    const pick = rowsOf(lower, full.draft).find((row) => row.from === 'dial')!
    const without = run(lower, full, { type: 'REMOVE', id: pick.id }, ...turnTo(120))
    expect(rowsOf(lower, without.draft).some((row) => row.slug === pick.slug)).toBe(false)
    // One added by hand and taken out again counts too
    const added = run(lower, start(), { type: 'ADD', slug: pick.slug })
    const row = rowsOf(lower, added.draft).find((r) => r.slug === pick.slug)!
    const gone = run(lower, added, { type: 'REMOVE', id: row.id }, ...turnTo(120))
    expect(rowsOf(lower, gone.draft).some((r) => r.slug === pick.slug)).toBe(false)
  })

  it('swaps in place with the same sets, and swaps back to the plan', () => {
    const before = rowIn(lower, start(), second)!
    const swapped = run(lower, start(), { type: 'SWAP', id: second, slug: 'push_up' })
    expect(rowIn(lower, swapped, second)).toMatchObject({ slug: 'push_up', sets: before.sets })
    const back = run(lower, swapped, { type: 'SWAP', id: second, slug: before.slug })
    expect(rowsOf(lower, back.draft)).toEqual(rowsOf(lower, start().draft))
  })

  it('gives an exercise its own row again after its first row was swapped away', () => {
    const add: WorkoutEvent = { type: 'ADD', slug: 'side_plank' }
    const once = run(lower, start(), add)
    const { id } = rowsOf(lower, once.draft).find((row) => row.slug === 'side_plank')!
    const twice = run(lower, once, { type: 'SWAP', id, slug: 'push_up' }, add)
    const ids = rowsOf(lower, twice.draft).map((row) => row.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(rowsOf(lower, twice.draft).filter((row) => row.from === 'hand')).toHaveLength(2)
  })

  it('shows an exercise once when it was taken out and then swapped in elsewhere', () => {
    const full = run(lower, start(), ...turnTo(90))
    const { id, slug } = rowsOf(lower, full.draft).find((row) => row.from === 'dial')!
    const swapped = run(lower, full, { type: 'REMOVE', id }, { type: 'SWAP', id: second, slug })
    expect(rowsOf(lower, swapped.draft).filter((row) => row.slug === slug)).toHaveLength(1)
  })

  it('brings a removed plan row back where it was', () => {
    const { slug } = rowIn(lower, start(), second)!
    const back = run(lower, start(), { type: 'REMOVE', id: second }, { type: 'ADD', slug })
    expect(rowsOf(lower, back.draft)).toEqual(rowsOf(lower, start().draft))
  })

  it('says why when a limit stops it', () => {
    const refusedBy = (workout: Workout, ...events: WorkoutEvent[]) =>
      run(workout, start(), ...events).refused
    const often = (type: 'SETS' | 'REST', by: 1 | -1) =>
      Array.from({ length: 40 }, (): WorkoutEvent => ({ type, id: first, by }))
    expect(refusedBy(lower, ...often('SETS', -1))).toBe('last set')
    expect(refusedBy(lower, ...often('SETS', 1))).toBe('most sets')
    expect(refusedBy(lower, ...often('REST', 1))).toBe('most rest')
    expect(refusedBy(lower, ...often('REST', -1))).toBe('least rest')
    expect(refusedBy(lower, { type: 'ADD', slug: first })).toBe('already here')
    // Advanced exercises stay out of a Moderate plan
    expect(refusedBy(lower, { type: 'ADD', slug: 'depth_jump' })).toBe('not allowed')
    expect(refusedBy(lower, { type: 'SWAP', id: first, slug: 'depth_jump' })).toBe('not allowed')
    expect(
      refusedBy(teen, { type: 'ADD', slug: 'side_plank' }, { type: 'ADD', slug: 'push_up' })
    ).toBe('day is full')
    const training = mainRows(rowsOf(lower, start().draft)).filter(isTraining)
    expect(
      refusedBy(lower, ...training.map((row): WorkoutEvent => ({ type: 'REMOVE', id: row.id })))
    ).toBe('last exercise')
  })
})

describe('Undo and Reset', () => {
  const [first] = liftIds(lower)

  it('takes repeated taps on one control, or turns in a row, as one step', () => {
    const taps = run(
      lower,
      start(),
      { type: 'SETS', id: first, by: -1 },
      { type: 'SETS', id: first, by: -1 }
    )
    expect(taps.past).toHaveLength(1)
    expect(run(lower, start(), ...turnTo(60), ...turnTo(75), ...turnTo(90)).past).toHaveLength(1)
    const apart = run(lower, start(), ...turnTo(60), { type: 'QUIET' }, ...turnTo(75))
    expect(apart.past).toHaveLength(2)
  })

  it('takes back an edit made while the wheel turned, then the turn', () => {
    const both = run(
      lower,
      start(),
      { type: 'TAP_TIME', to: 90 },
      { type: 'SETS', id: first, by: -1 }
    )
    expect(both.past).toHaveLength(2)
    const once = run(lower, both, { type: 'UNDO' })
    expect(minutesShown(lower, once.draft)).toBe(90)
    expect(run(lower, once, { type: 'UNDO' }).draft).toEqual(start().draft)
  })

  it('offers Reset only when one Undo would not do the same', () => {
    const one = run(lower, start(), ...turnTo(90))
    expect(canReset(one)).toBe(false)
    const two = run(lower, one, { type: 'SETS', id: first, by: -1 })
    expect(canReset(two)).toBe(true)
    // Opened again later there is no Undo, so Reset is the way back
    expect(canReset(openWorkout(one.draft))).toBe(true)
    const reset = run(lower, two, { type: 'RESET' })
    expect(reset.draft).toEqual(start().draft)
    expect(run(lower, reset, { type: 'UNDO' }).draft).toEqual(two.draft)
  })
})

describe('another place', () => {
  it('is one step a visit, and none when it ends where it began', () => {
    const open: WorkoutEvent = { type: 'OPEN', sheet: { is: 'place' } }
    const home = run(lower, start(), open, { type: 'PLACE', to: HOME })
    expect(home.past).toHaveLength(1)
    const back = run(lower, home, { type: 'PLACE', to: GYM }, { type: 'CLOSE' })
    expect(back.past).toHaveLength(0)
    expect(back.draft).toEqual(start().draft)
  })

  it('remembers the Home gear, which is no change to the workout by itself', () => {
    const gear = ['dumbbell', 'band']
    const open: WorkoutEvent = { type: 'OPEN', sheet: { is: 'place' } }
    const toGym: WorkoutEvent = { type: 'PLACE', to: GYM, homeGear: gear }
    const back = run(lower, start(), open, { type: 'PLACE', to: HOME, homeGear: gear }, toGym)
    expect(back.draft).toEqual({ ...start().draft, homeGear: gear })
    // Nothing to undo and nothing to reset
    expect([canUndo(back), canReset(back)]).toEqual([false, false])
    // Told of more gear with the place as it is: kept, and still no step
    const more = run(lower, back, { type: 'PLACE', to: GYM, homeGear: ['box'] })
    expect([more.draft.homeGear, canUndo(more)]).toEqual([['box'], false])

    // Undo and Reset give back the workout, not the gear
    const [first] = liftIds(lower)
    const home = run(
      lower,
      start(),
      open,
      { type: 'PLACE', to: HOME, homeGear: gear },
      { type: 'CLOSE' }
    )
    expect(run(lower, home, { type: 'UNDO' }).draft).toEqual(back.draft)
    const edited = run(lower, back, { type: 'REMOVE', id: first })
    expect(run(lower, edited, { type: 'RESET' }).draft).toEqual(back.draft)
  })

  it('keeps the time, and drops an added exercise the new plan already has', () => {
    const [first] = liftIds(lower)
    const added = run(lower, start(), { type: 'ADD', slug: 'goblet_squat' }, ...turnTo(75))
    const home = run(lower, added, { type: 'PLACE', to: HOME })
    expect(minutesShown(lower, home.draft)).toBe(75)
    expect(rowIn(lower, home, first)!.slug).toBe('goblet_squat')
    expect(
      mainRows(rowsOf(lower, home.draft)).filter((r) => r.slug === 'goblet_squat')
    ).toHaveLength(1)
  })

  it('does nothing until that place has loaded', () => {
    const onlyGym = { ...lower, places: { gym: lower.places.gym } }
    const state = run(onlyGym, start(), { type: 'PLACE', to: HOME })
    expect(state.refused).toBe('not loaded')
    expect(state.draft).toEqual(start().draft)
  })
})

it('keeps one sheet open at a time, and a clock that opens does not end a turn', () => {
  const [first] = liftIds(lower)
  const swap = run(
    lower,
    start(),
    { type: 'OPEN', sheet: { is: 'add' } },
    { type: 'OPEN', sheet: { is: 'swap', id: first } }
  )
  expect(swap.sheet).toEqual({ is: 'swap', id: first })
  const turning = run(lower, start(), { type: 'TAP_TIME', to: 90 }, { type: 'CLOCK', size: 'full' })
  expect(minutesShown(lower, run(lower, turning, { type: 'ARRIVE' }).draft)).toBe(90)
})
