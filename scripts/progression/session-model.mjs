/**
 * What two devices do to one open workout.
 *
 * `sessions.mjs` replays every schedule here against the real mutations and
 * compares the database with this model after each step, so the model can't
 * drift from the code. Each step also asserts the athlete-facing rules.
 *
 * Mutations are atomic, so a schedule is one serial order of them.
 */

/** Every order of two lists that keeps each list's own order. */
export function interleavings(a, b) {
  if (!a.length) return [b]
  if (!b.length) return [a]
  return [
    ...interleavings(a.slice(1), b).map((rest) => [a[0], ...rest]),
    ...interleavings(a, b.slice(1)).map((rest) => [b[0], ...rest]),
  ]
}

const device = (name) => ['open', 'save', 'finish', 'advance'].map((op) => `${name}.${op}`)

/** Both devices open the workout, log one set each, finish, and move the program on. */
export const deviceSchedules = () => interleavings(device('A'), device('B'))

/**
 * One device whose save, finish and advance may each be delivered a second
 * time, at any later point. Duplicates are marked with `'`.
 */
export function retrySchedules() {
  let all = [['A.open', 'A.save', 'A.finish', 'A.advance']]
  for (const op of ['A.save', 'A.finish', 'A.advance']) {
    all = all.flatMap((schedule) => [
      schedule,
      ...schedule.flatMap((_, at) =>
        at > schedule.indexOf(op) ? [schedule.toSpliced(at, 0, `${op}'`)] : []
      ),
      [...schedule, `${op}'`],
    ])
  }
  return all
}

export const SET_OF = { A: 0, B: 1 }

export function initial() {
  return {
    /** Sets the server holds, by index. */
    sets: [],
    status: 'none',
    /** Workouts the program has moved on. */
    moved: 0,
    /** Sets a device was told are saved. */
    acknowledged: [],
    devices: { A: { log: [], finished: false }, B: { log: [], finished: false } },
  }
}

const union = (list, ...items) => [...new Set([...list, ...items])].sort()

/**
 * One step. `outcome` is `ok`, `late`, or `not sent`: the app only sends
 * an advance after its own finish succeeded, and nothing without a workout.
 * A save or finish after the other device's finish only adds its sets, and such
 * a finish is `late`, so no app counts it as a second one.
 */
export function step(state, action) {
  const next = structuredClone(state)
  const [name, op] = action.replace("'", '').split('.')
  const me = next.devices[name]
  const open = next.status === 'in_progress'
  switch (op) {
    case 'open':
      // A finished workout opens as finished; these schedules don't redo it
      if (next.status === 'completed') return { state: next, outcome: 'not sent' }
      next.status = 'in_progress'
      // The log loads once, on open. Later saves elsewhere don't reach it.
      me.log = next.sets
      me.opened = true
      return { state: next, outcome: 'ok' }
    case 'save':
      if (!me.opened) return { state: next, outcome: 'not sent' }
      me.log = union(me.log, SET_OF[name])
      next.sets = union(next.sets, ...me.log)
      next.acknowledged = union(next.acknowledged, SET_OF[name])
      return { state: next, outcome: 'ok' }
    case 'finish':
      if (!me.opened) return { state: next, outcome: 'not sent' }
      next.sets = union(next.sets, ...me.log)
      next.acknowledged = union(next.acknowledged, ...me.log)
      if (!open) return { state: next, outcome: 'late' }
      next.status = 'completed'
      next.moved = 1
      me.finished = true
      return { state: next, outcome: 'ok' }
    case 'advance':
      if (!me.finished) return { state: next, outcome: 'not sent' }
      return { state: next, outcome: 'ok' }
    default:
      throw new Error(`Unknown action ${action}`)
  }
}

export const RULES = {
  lostSet: 'A set the app was told is saved stays in the workout',
  movedTwice: 'One finished workout moves the program on at most once',
}

/** How long after the finish a logged set can still be corrected. */
export const CORRECTION_HOURS = 14 * 24

/**
 * What one phone can send after another finished the workout. `was` is the reps
 * it last saw in that slot, `set` what it sends (null: none logged). The
 * finished workout holds `finished(planned)`: slot 1 was logged by the other
 * phone, and the rest are empty. The athlete's extras come after the planned
 * sets: `more` of them follow, each with one more rep.
 */
export const finished = (planned) => [10, 11, ...Array(planned - 2).fill(null)]
export const lateWrites = (planned, mostSets) => [
  { name: 'fills an empty set', slot: 2, was: null, set: { reps: 12 } },
  { name: 'corrects its own set', slot: 0, was: 10, set: { reps: 20 } },
  { name: 'un-logs its own set', slot: 0, was: 10, set: null },
  { name: 'has another result for the other phone’s set', slot: 1, was: null, set: { reps: 20 } },
  { name: 'adds a set', slot: planned, was: null, set: { reps: 13 } },
  // An added set that was un-logged leaves its place blank on the phone
  { name: 'adds a set after one it took out', slot: planned + 1, was: null, set: { reps: 13 } },
  {
    name: 'adds all there is room for',
    slot: planned,
    was: null,
    set: { reps: 13 },
    more: mostSets - planned - 1,
  },
  {
    name: 'adds one too many',
    slot: planned,
    was: null,
    set: { reps: 13 },
    more: mostSets - planned,
  },
  { name: 'adds a thousandth set', slot: 999, was: null, set: { reps: 13 } },
  { name: 'sends a negative weight', slot: 2, was: null, set: { reps: 12, weight: -5 } },
  { name: 'sends a weight nobody lifts', slot: 2, was: null, set: { reps: 12, weight: 1e9 } },
  { name: 'sends reps nobody does', slot: 2, was: null, set: { reps: 1e9 } },
]

/** What the finished workout then holds, and whether the phone is told that its change wasn't kept, and that it came too late. */
export function lateWrite({ slot, was, set, more = 0 }, hours, planned, mostSets) {
  const sets = finished(planned)
  const now = sets[slot] ?? null
  const isPossible =
    !set || (set.reps <= 10_000 && (set.weight ?? 0) >= 0 && (set.weight ?? 0) <= 5000)
  const fits = now === null ? slot < 100 : now === was && hours <= CORRECTION_HOURS
  if (!isPossible || !fits)
    return { sets, told: true, tooLate: now !== null && now === was && hours > CORRECTION_HOURS }
  while (sets.length < slot) sets.push(null)
  sets[slot] = set?.reps ?? null
  for (let next = 1; next <= more; next++) sets.push(set.reps + next)
  // An added set nobody logged isn't part of a finished workout
  const held = sets.filter((reps, index) => index < planned || reps !== null)
  return { sets: held.slice(0, mostSets), told: held.length > mostSets, tooLate: false }
}

/** The rules broken in a state. `acknowledged` is what the devices were told. */
export function violations({ sets, moved, acknowledged }) {
  return [
    ...(acknowledged.every((set) => sets.includes(set)) ? [] : ['lostSet']),
    ...(moved <= 1 ? [] : ['movedTwice']),
  ]
}

/** Run a schedule on the model: the state and outcome after each action. */
export function run(schedule) {
  let state = initial()
  return schedule.map((action) => {
    const result = step(state, action)
    state = result.state
    return { action, ...result }
  })
}
