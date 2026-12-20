/**
 * What two devices do to one open workout, as the backend behaves today.
 *
 * `sessions.mjs` replays every schedule here against the real mutations and
 * compares the database with this model after each step, so the model can't
 * drift from the code. The rules an athlete relies on are in `violations`,
 * kept apart from the model: a schedule can match the model and break a rule.
 * That is a confirmed counterexample.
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

const union = (list, item) => [...new Set([...list, item])].sort()

/**
 * One step. `outcome` is `ok`, `rejected`, or `not sent`: the app only sends
 * an advance after its own finish succeeded, and nothing without a workout.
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
      if (!open) return { state: next, outcome: 'rejected' }
      // The save replaces the whole log
      next.sets = me.log
      next.acknowledged = union(next.acknowledged, SET_OF[name])
      return { state: next, outcome: 'ok' }
    case 'finish':
      if (!me.opened) return { state: next, outcome: 'not sent' }
      if (!open) return { state: next, outcome: 'rejected' }
      next.sets = me.log
      next.status = 'completed'
      me.finished = true
      return { state: next, outcome: 'ok' }
    case 'advance':
      if (!me.finished) return { state: next, outcome: 'not sent' }
      next.moved++
      return { state: next, outcome: 'ok' }
    default:
      throw new Error(`Unknown action ${action}`)
  }
}

export const RULES = {
  lostSet: 'A set the app was told is saved stays in the workout',
  movedTwice: 'One finished workout moves the program on at most once',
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

/** The shortest start of any trace that breaks `rule`; unsent actions are left out. */
export function shortest(traces, rule) {
  return traces
    .flatMap((trace) => {
      const at = trace.findIndex(({ broken }) => broken.includes(rule))
      if (at < 0) return []
      return [
        trace
          .slice(0, at + 1)
          .filter(({ outcome }) => outcome !== 'not sent')
          .map(({ action }) => action),
      ]
    })
    .sort((a, b) => a.length - b.length)[0]
}
