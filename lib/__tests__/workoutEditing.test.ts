import { GYM, HOME, workoutFixture } from '../../jest/workoutFixture'
import {
  brokenRule,
  mainRows,
  minutesShown,
  placeKey,
  planDraft,
  rowsOf,
  type Draft,
} from '../workoutDraft'
import {
  detailOf,
  editingStep,
  hasPlace,
  lineOf,
  missingFor,
  openEditing,
  startOf,
  toSave,
  type Editing,
  type EditingEvent,
  type RowDetail,
  type ServerWorkout,
} from '../workoutEditing'
import { startSync } from '../draftSync'
import type { WorkoutEvent } from '../workoutScreenState'
import {
  changeCost,
  NEWER_DRAFT_NOTE,
  NOT_SAVED_NOTE,
  PLAN_CHANGED_NOTE,
} from '../workoutScreenText'

const DEVICE = 'here'
const whole = workoutFixture('lower')
/** Each row's detail says which list it came from. */
const detail = (from: string, slug: string) =>
  ({ targetWeight: null, loadSource: `${from}:${slug}` }) as unknown as RowDetail

const placeOf = (setup: typeof GYM) => {
  const plan = whole.places[placeKey(setup)]
  return {
    place: setup,
    plan,
    details: {
      rows: plan.rows.map((row) => detail('row', row.slug)),
      own: plan.rows.map((row) => detail('own', row.own.slug)),
      choices: plan.choices.map((choice) => detail('choice', choice.slug)),
    },
  }
}
const server = (over: Partial<ServerWorkout> = {}): ServerWorkout => ({
  athlete: whole.athlete,
  planKey: 'plan',
  places: [placeOf(GYM)],
  first: planDraft(GYM),
  isRepeat: false,
  saved: null,
  ...over,
})
const run = (editing: Editing, ...events: EditingEvent[]) => events.reduce(editingStep, editing)
const act = (event: WorkoutEvent): EditingEvent => ({ type: 'DO', event })
const news = (over: Partial<ServerWorkout>): EditingEvent => ({
  type: 'SERVER',
  server: server(over),
  device: DEVICE,
})

const opened = openEditing(server(), DEVICE, null)
const rowsIn = (editing: Editing) => mainRows(rowsOf(editing.workout, editing.screen.draft))
const squat = rowsIn(opened)[0]
const lessSquats = act({ type: 'SETS', id: squat.id, by: -1 })
const changed = run(opened, lessSquats)
const saved = (draft: Draft, over: object = {}) => ({
  draft,
  version: 3,
  savedBy: 'there',
  planChanged: false,
  ...over,
})

describe('a workout being changed', () => {
  it('has something to save after a change, and nothing after a tap that did nothing', () => {
    expect(opened.sync).toEqual({ is: 'saved', version: 0 })
    expect(changed.sync).toMatchObject({ is: 'waiting', mine: { planKey: 'plan' } })
    const opensOne = run(opened, act({ type: 'OPEN', sheet: { is: 'add' } }))
    expect(opensOne.sync).toBe(opened.sync)
    expect(run(opened, act({ type: 'QUIET' }))).toBe(opened)
  })

  it('saves nothing while the wheel turns, and the time once it rests', () => {
    const turning = run(opened, act({ type: 'TOUCH' }), act({ type: 'PASS', at: 30 }))
    expect(turning.sync.is).toBe('saved')
    const rests = run(turning, act({ type: 'LIFT' }), act({ type: 'ARRIVE' }))
    expect(rests.sync.is).toBe('waiting')
  })

  it('never sends or keeps the changes to a repeat', () => {
    const send: EditingEvent = { type: 'SYNC', event: { type: 'SEND' } }
    expect(run(changed, send).sync.is).toBe('sending')
    const repeat = run(openEditing(server({ isRepeat: true }), DEVICE, null), lessSquats, send)
    expect(repeat.sync.is).toBe('waiting')
    expect(toSave(repeat)).toBeNull()
    // Its start still carries them
    expect(startOf(repeat).draft).toEqual(changed.screen.draft)
  })

  it('opens with a change this phone kept, unless its place isn’t there', () => {
    const kept = { draft: changed.screen.draft, planKey: 'plan', version: 0 }
    expect(openEditing(server(), DEVICE, kept).screen.draft).toEqual(kept.draft)
    const atHome = { ...kept, draft: { ...kept.draft, place: HOME } }
    expect(openEditing(server(), DEVICE, atHome).screen.draft).toEqual(planDraft(GYM))
  })

  it('takes a change from another phone and says so, until the next tap', () => {
    const theirs = run(opened, news({ saved: saved(changed.screen.draft) }))
    expect(theirs.screen.draft).toEqual(changed.screen.draft)
    expect(lineOf(theirs)).toEqual({ text: NEWER_DRAFT_NOTE, isRetry: false })
    expect(run(theirs, act({ type: 'REST', id: squat.id, by: 1 })).notice).toBe('')
  })

  it('keeps an unsaved change when the plan is new, and asks for the old places again', () => {
    const both = run(opened, news({ places: [placeOf(GYM), placeOf(HOME)] }))
    const next = run(both, lessSquats, news({ planKey: 'plan 2' }))
    expect(next.planKey).toBe('plan 2')
    expect(next.sync).toMatchObject({ is: 'waiting', mine: { planKey: 'plan 2' } })
    expect(next.notice).toBe(PLAN_CHANGED_NOTE)
    expect([GYM, HOME].map((place) => hasPlace(next, place))).toEqual([true, false])
    const again = run(next, news({ planKey: 'plan 2', places: [placeOf(HOME)] }))
    expect(hasPlace(again, HOME)).toBe(true)
  })

  // New weights or a new max: the plan's key stays, and a row is now what the athlete added
  const addedTo = (editing: Editing) => rowsIn(editing).find((row) => row.from === 'hand')!
  const nowPlanned = (editing: Editing) => {
    const mine = addedTo(editing).slug
    const at = placeOf(GYM)
    const rows = at.plan.rows.map((row) => (row.id === squat.id ? { ...row, slug: mine } : row))
    return { mine, places: [{ ...at, plan: { ...at.plan, rows } }] }
  }
  const withOneMore = (editing: Editing) => {
    const taken = new Set(rowsIn(editing).map((row) => row.slug))
    const free = whole.places[placeKey(GYM)].choices.find(
      (one) => one.recommended && one.needs.length === 0 && !taken.has(one.slug)
    )!
    // Room for it first
    const out = act({ type: 'REMOVE', id: rowsIn(editing)[1].id })
    const added = run(editing, out, act({ type: 'ADD', slug: free.slug }))
    expect(addedTo(added).slug).toBe(free.slug)
    return added
  }

  it('has an added exercise once when the plan gets the same one, and says so (regression)', () => {
    const added = withOneMore(opened)
    const { mine, places } = nowPlanned(added)
    expect(rowsIn(added).map((row) => row.slug)).toContain(mine)
    const next = run(added, news({ places }))
    expect(rowsIn(next).filter((row) => row.slug === mine)).toHaveLength(1)
    expect(lineOf(next).text).toBe(PLAN_CHANGED_NOTE)
    // So the change is saved, and Start isn't refused
    expect(next.sync).toMatchObject({ is: 'waiting', mine: { draft: next.screen.draft } })
    expect(brokenRule(next.workout, next.screen.draft)).toBeNull()

    // The same with nothing left to save, and with a change the phone kept
    const stored = { ...added, sync: startSync(3) }
    const theirs = saved(next.screen.draft, { savedBy: DEVICE, planChanged: true })
    const heard = run(stored, news({ places, saved: theirs }))
    expect(heard.notice).toBe(PLAN_CHANGED_NOTE)
    expect(rowsIn(heard)).toEqual(rowsIn(next))
    const kept = { draft: added.screen.draft, planKey: 'plan', version: 0 }
    const again = openEditing(server({ places }), DEVICE, kept)
    expect(rowsIn(again)).toEqual(rowsIn(next))
    expect(again.notice).toBe(PLAN_CHANGED_NOTE)
  })

  it('can’t undo to a workout that has one exercise twice (regression)', () => {
    const added = withOneMore(opened)
    const { mine, places } = nowPlanned(added)
    const { id } = addedTo(added)
    const taken = run(added, act({ type: 'REMOVE', id }), news({ places }))
    expect(taken.screen.past.length).toBeGreaterThan(0)
    const back = run(taken, act({ type: 'UNDO' }))
    expect(rowsIn(back).filter((row) => row.slug === mine)).toHaveLength(1)
  })

  it('can still undo to a place from before their weights changed (regression)', () => {
    const atHome = run(
      opened,
      news({ places: [placeOf(HOME)], homeWeights: null }),
      act({ type: 'PLACE', to: HOME, homeGear: HOME.gear })
    )
    const homeWeights = { dumbbell: { fixed: [{ lb: 25, count: 2 as const }] } }
    const lighter = run(atHome, news({ places: [placeOf(HOME)], homeWeights }))
    expect([GYM, HOME].map((place) => hasPlace(lighter, place))).toEqual([false, true])
    // The clock says what the change of place cost, which takes both plans
    expect(() => changeCost(lighter.workout, lighter.screen)).not.toThrow()
    expect(rowsIn(run(lighter, act({ type: 'UNDO' })))).toEqual(rowsIn(opened))
  })

  it('adds a place without touching what is on screen', () => {
    const more = run(changed, news({ places: [placeOf(HOME)] }))
    expect(Object.keys(more.workout.places).sort()).toEqual([placeKey(GYM), placeKey(HOME)].sort())
    expect(more.screen).toBe(changed.screen)
  })

  it('starts the rows on screen', () => {
    const start = startOf(changed)
    expect(start.planKey).toBe('plan')
    expect(start.draft).toBe(changed.screen.draft)
    expect(start.shown.length).toBeGreaterThan(0)
  })
})

describe('the line above the clock', () => {
  const failed = run(
    changed,
    { type: 'SYNC', event: { type: 'SEND' } },
    {
      type: 'SYNC',
      event: { type: 'NO_ANSWER', sent: { draft: changed.screen.draft, planKey: 'plan' } },
    }
  )

  it('offers another try when a save failed', () => {
    expect(lineOf(failed)).toEqual({ text: NOT_SAVED_NOTE, isRetry: true })
  })

  it('says why the last tap did nothing before that', () => {
    const one = Array.from({ length: 8 }, () => lessSquats)
    const refused = {
      ...run(opened, ...one),
      sync: failed.sync,
    }
    expect(refused.screen.refused).toBe('last set')
    expect(lineOf(refused, rowsIn(refused)[0])).toEqual({
      text: 'To skip this one, tap Remove.',
      isRetry: false,
    })
  })
})

describe('what stands beside a row', () => {
  const both = run(opened, news({ places: [placeOf(GYM), placeOf(HOME)] }))

  it('is the plan’s detail, and the choice’s after a swap', () => {
    const { draft } = both.screen
    expect(detailOf(both, draft, squat)?.loadSource).toBe(`row:${squat.slug}`)
    const other = both.workout.places[placeKey(GYM)].choices.find(
      (choice) =>
        choice.side === squat.side && !rowsIn(both).some((row) => row.slug === choice.slug)
    )!
    const swapped = run(both, act({ type: 'SWAP', id: squat.id, slug: other.slug }))
    const row = rowsIn(swapped).find(({ id }) => id === squat.id)!
    expect(row.slug).toBe(other.slug)
    expect(detailOf(swapped, swapped.screen.draft, row)?.loadSource).toBe(`choice:${other.slug}`)
  })

  it('is the plan’s own exercise when that is back in at home, with what it needs', () => {
    const home = run(both, act({ type: 'PLACE', to: HOME }))
    const plan = both.workout.places[placeKey(HOME)]
    const planned = plan.rows.find((row) => row.own.slug !== row.slug)!
    const back = run(home, act({ type: 'SWAP', id: planned.id, slug: planned.own.slug }))
    const row = rowsOf(back.workout, back.screen.draft).find(({ id }) => id === planned.id)!
    expect(row.slug).toBe(planned.own.slug)
    expect(detailOf(back, back.screen.draft, row)?.loadSource).toBe(`own:${row.slug}`)
    expect(missingFor(back.workout, back.screen.draft, row).length).toBeGreaterThan(0)
  })

  it('has minutes to show', () => {
    expect(minutesShown(both.workout, both.screen.draft) % 5).toBe(0)
  })
})
