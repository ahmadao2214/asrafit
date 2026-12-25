import { GYM, HOME, workoutFixture } from '../../jest/workoutFixture'
import { mainRows, mostSetsOf, planDraft, rowsOf, type Workout } from '../workoutDraft'
import {
  canUndo,
  openWorkout,
  workoutStep,
  type WorkoutEvent,
  type WorkoutScreenState,
} from '../workoutScreenState'
import {
  changeCost,
  costText,
  noteText,
  pickCostText,
  refusalText,
  rowDose,
  rowLine,
  spokenRow,
  spokenTime,
} from '../workoutScreenText'

const lower = workoutFixture('lower')
const upper = workoutFixture('upper')
const teen = workoutFixture('teen')

const run = (workout: Workout, ...events: WorkoutEvent[]) =>
  events.reduce(
    (state: WorkoutScreenState, event) => workoutStep(workout, state, event),
    openWorkout(planDraft(GYM))
  )
const turnTo = (to: number): WorkoutEvent[] => [{ type: 'TAP_TIME', to }, { type: 'ARRIVE' }]
const typed = (minutes: number): WorkoutEvent[] => [
  { type: 'TYPE' },
  { type: 'TYPED', minutes },
  { type: 'ARRIVE' },
]
const rowNamed = (workout: Workout, state: WorkoutScreenState, name: string) =>
  mainRows(rowsOf(workout, state.draft)).find((row) => row.name === name)!
const idOf = (workout: Workout, name: string) =>
  rowNamed(workout, openWorkout(planDraft(GYM)), name).id
const squat = idOf(lower, 'Back Squat')

describe('a row', () => {
  const row = rowNamed(lower, run(lower), 'Back Squat')

  it('says its dose the short way', () => {
    expect(rowDose({ sets: 4, reps: '8' })).toBe('4 × 8')
    expect(rowDose({ sets: 4, reps: '8 each side' })).toBe('4 × 8/side')
    expect(rowDose({ sets: 1, reps: '30s each side' })).toBe('30s/side')
    expect(rowDose({ sets: 1, reps: '8' })).toBe('1 × 8')
  })

  const plain = { text: '185 lb', spoken: '185 pounds', lb: 185, isPair: false }
  const theirs = {
    text: '25 lb × 2',
    spoken: '25 pounds, two of them, the plan wants 40',
    kind: 'dumbbell' as const,
    lb: 25,
    isPair: true,
    plan: 40,
  }

  it('has its rest and weight under the name, and its reps once open', () => {
    expect(rowLine(row, { weight: plain, isOpen: false })).toEqual({ line: '2:00 rest · 185 lb' })
    expect(rowLine(row, { weight: plain, isOpen: true })).toEqual({ line: '8 reps · 185 lb' })
    expect(rowLine(row, { isOpen: false })).toEqual({ line: '2:00 rest' })
  })

  it('draws a weight they own after the rest, and leaves it to the shelf once open', () => {
    const range = { repsTo: 20 }
    expect(rowLine(row, { weight: theirs, range, isOpen: false })).toEqual({
      line: '2:00 rest',
      drawn: theirs,
    })
    expect(rowLine(row, { weight: theirs, range, isOpen: true, hasShelf: true })).toEqual({
      line: '8–20 reps',
    })
    // They train at home and haven't saved what they own
    expect(rowLine(row, { weight: theirs, isOpen: true })).toEqual({ line: '8 reps · 25 lb × 2' })
    expect(rowDose(row, range)).toBe('4 × 8–20')
    expect(rowDose({ sets: 3, reps: '8 each side' }, { repsFrom: 5 })).toBe('3 × 5–8/side')
  })

  it('names missing gear, and leaves rest off a single set', () => {
    expect(rowLine(row, { needs: ['barbell', 'rack'], isOpen: false })).toEqual({
      line: 'Needs barbell and rack',
    })
    expect(rowLine({ ...row, sets: 1 }, { isOpen: false })).toEqual({ line: '' })
    expect(rowLine({ ...row, sets: 0 }, { weight: plain, isOpen: false })).toEqual({ line: '' })
  })

  it('is read aloud in words, with who set it', () => {
    const planned = run(lower)
    expect(spokenRow(planned.draft, row, { weight: plain })).toBe(
      'Back Squat. 4 sets of 8 reps. 2 minutes rest. 185 pounds'
    )
    expect(spokenRow(planned.draft, row, { weight: theirs, range: { repsTo: 20 } })).toBe(
      'Back Squat. 4 sets of 8 to 20 reps. 2 minutes rest. 25 pounds, two of them, the plan wants 40'
    )
    const mine = run(lower, { type: 'SETS', id: squat, by: -1 })
    expect(spokenRow(mine.draft, rowNamed(lower, mine, 'Back Squat'))).toBe(
      'Back Squat. 3 sets of 8 reps. 2 minutes rest. Set by you'
    )
    const long = run(lower, ...turnTo(120))
    const filled = rowsOf(lower, long.draft).find((r) => r.from === 'dial')!
    expect(spokenRow(long.draft, filled)).toContain('Added to fill your time')
    expect(spokenRow(planned.draft, { ...row, sets: 0 })).toBe('Back Squat. Skipped')
  })

  it('says a time in words', () => {
    expect([30, 60, 90, 120, 61].map(spokenTime)).toEqual([
      '30 seconds',
      '1 minute',
      '1 minute 30 seconds',
      '2 minutes',
      '1 minute 1 second',
    ])
  })
})

describe('what a change costs', () => {
  it('is in minutes, or seconds under one', () => {
    expect([2.2, -2, 0.75, -0.5, 0.05, 0].map(costText)).toEqual([
      '+2',
      '−2',
      '+45s',
      '−30s',
      '',
      '',
    ])
    expect([4, 0.75, 0].map(pickCostText)).toEqual(['+4 min', '+45s', 'Same time'])
  })

  it('shows for an edit, adds up over one run of taps, and goes with Undo', () => {
    const one = run(lower, { type: 'SETS', id: squat, by: -1 })
    const two = workoutStep(lower, one, { type: 'SETS', id: squat, by: -1 })
    expect(changeCost(lower, one)).toMatch(/^−\d$/)
    expect(Number(changeCost(lower, two).slice(1))).toBeGreaterThan(
      Number(changeCost(lower, one).slice(1))
    )
    expect(changeCost(lower, workoutStep(lower, two, { type: 'UNDO' }))).toBe('')
    expect(changeCost(lower, workoutStep(lower, two, { type: 'RESET' }))).toBe('')
  })

  it('is not said when the athlete turned the wheel: the number says it', () => {
    expect(changeCost(lower, run(lower, ...turnTo(90)))).toBe('')
  })

  it('is quiet while the wheel turns', () => {
    const edited = run(lower, { type: 'SETS', id: squat, by: -1 }, { type: 'TOUCH' })
    expect(changeCost(lower, edited)).toBe('')
  })
})

describe('why a tap did nothing', () => {
  it('names the most sets there are', () => {
    const adult = rowNamed(lower, run(lower), 'Back Squat')
    expect(refusalText(lower, 'most sets', adult)).toBe(
      `${mostSetsOf(lower, adult)} sets is the most for one exercise.`
    )
    const young = rowNamed(teen, run(teen), 'Goblet Squat')
    expect(refusalText(teen, 'most sets', young)).toBe(
      `${mostSetsOf(teen, young)} sets is the most in your first year.`
    )
  })

  it('explains the shortest rest by the rule that set it', () => {
    const heavy = rowNamed(lower, run(lower), 'Back Squat')
    const light = rowNamed(lower, run(lower), 'Bulgarian Split Squat')
    expect(refusalText(lower, 'least rest', heavy)).toBe('Heavy lifts need at least 2:00 rest.')
    expect(refusalText(lower, 'least rest', light)).toBe('0:30 is the shortest rest.')
    const young = { ...rowNamed(teen, run(teen), 'Goblet Squat'), plannedRestSeconds: 60 }
    expect(refusalText(teen, 'least rest', young)).toBe(
      'Under 18, rest can’t be less than planned.'
    )
  })

  it('comes through the state, for the row that is open', () => {
    const down: WorkoutEvent = { type: 'SETS', id: squat, by: -1 }
    const state = run(lower, down, down, down, down)
    expect(noteText(lower, state, rowNamed(lower, state, 'Back Squat'))).toBe(
      'To skip this one, tap Remove.'
    )
  })
})

describe('the line above the clock', () => {
  it('mentions the main lift, and a side left out', () => {
    expect(noteText(lower, run(lower, { type: 'REMOVE', id: squat }))).toBe(
      'You removed today’s main lift.'
    )
    const pulls = ['Pull-Up', 'Inverted Row', 'Face Pull'].map((name): WorkoutEvent => ({
      type: 'REMOVE',
      id: idOf(upper, name),
    }))
    expect(noteText(upper, run(upper, ...pulls.slice(0, 2)))).toBe('')
    expect(noteText(upper, run(upper, ...pulls))).toBe('No pulling exercises left today.')
  })

  it('says how many exercises arrived with the time', () => {
    const state = run(lower, ...turnTo(90))
    const more = rowsOf(lower, state.draft).filter((row) => row.from === 'dial').length
    expect(more).toBeGreaterThan(0)
    expect(noteText(lower, state)).toMatch(
      new RegExp(`^${more} exercises? added to reach \\d+ min\\.$`)
    )
  })

  it('says why the clock rests somewhere else', () => {
    // No plan of today's needs more than 10 minutes, so ask for less than the wheel does
    const under = run(lower, ...turnTo(5))
    expect(noteText(lower, under)).toMatch(/^This workout can’t go under \d+ min\.$/)
    expect(noteText(teen, run(teen, ...turnTo(120)))).toMatch(
      /^Under 18, this workout tops out at \d+ min\.$/
    )
    const easy = workoutFixture('lower', { week: 4 })
    expect(noteText(easy, run(easy, ...turnTo(120)))).toMatch(
      /^Easy week\. This workout tops out at \d+ min\.$/
    )
    const again = run(teen, ...turnTo(120), ...turnTo(120))
    expect(noteText(teen, again)).toMatch(/tops out at/)
    const held = run(lower, { type: 'SETS', id: squat, by: 1 }, ...turnTo(10))
    expect(noteText(lower, held)).toMatch(/^Your changes need at least \d+ min\.$/)
  })

  it('explains a time that changed nothing, and leaves nothing to undo', () => {
    const easy = workoutFixture('lower', { week: 4 })
    const state = run(easy, ...turnTo(120))
    expect(state.missed).toEqual({ asked: 120, why: 'tops out at' })
    expect([state.past.length, canUndo(state)]).toEqual([0, false])
    const next = workoutStep(easy, state, { type: 'SETS', id: squat, by: -1 })
    expect(next.missed).toBeNull()
  })

  it('is silent for a time that is met, for another place, and after a way back', () => {
    expect(noteText(lower, run(lower, ...typed(57)))).toBe('')
    expect(noteText(upper, run(upper, { type: 'PLACE', to: HOME }))).toBe('')
    expect(noteText(lower, run(lower, { type: 'REMOVE', id: squat }, { type: 'UNDO' }))).toBe('')
  })
})
