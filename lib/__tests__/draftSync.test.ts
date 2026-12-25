import { GYM, workoutFixture } from '../../jest/workoutFixture'
import {
  onServer,
  openingDraft,
  startSync,
  syncStep,
  unsavedIn,
  type DraftSync,
  type Kept,
  type ServerDraft,
  type SyncEvent,
  type Unsaved,
  withSent,
} from '../draftSync'
import {
  brokenRule,
  edit,
  mainRows,
  onNewPlan,
  planDraft,
  rowsOf,
  type Draft,
} from '../workoutDraft'

const workout = workoutFixture('lower')
const first = planDraft(GYM)
const squat = mainRows(rowsOf(workout, first))[0].id
const withSets = (draft: Draft, by: 1 | -1): Draft => {
  const result = edit(workout, draft, { type: 'SETS', id: squat, by })
  if ('refused' in result) throw new Error(result.refused)
  return result.draft
}
const three = withSets(first, -1)
const two = withSets(three, -1)
const A: Unsaved = { draft: three, planKey: 'plan' }
const B: Unsaved = { draft: two, planKey: 'plan' }

const run = (sync: DraftSync, ...events: SyncEvent[]) => events.reduce(syncStep, sync)
const sending = run(startSync(4), { type: 'CHANGED', mine: A }, { type: 'SEND' })

describe('saving a change', () => {
  it('waits for the taps to stop, goes once, and is saved', () => {
    const waiting = run(startSync(4), { type: 'CHANGED', mine: B }, { type: 'CHANGED', mine: A })
    expect(waiting).toEqual({ is: 'waiting', version: 4, mine: A })
    expect(sending).toEqual({ is: 'sending', version: 4, mine: A, next: null })
    expect(run(sending, { type: 'STORED', sent: A, version: 5 })).toEqual(startSync(5))
  })

  it('sends what was changed since, on top of what was stored', () => {
    const more = run(sending, { type: 'CHANGED', mine: B })
    expect(run(more, { type: 'SEND' })).toBe(more)
    expect(unsavedIn(more)).toBe(B)
    expect(run(more, { type: 'STORED', sent: A, version: 5 })).toEqual({
      is: 'waiting',
      version: 5,
      mine: B,
    })
  })

  it('has nothing more to send when a change was put back meanwhile', () => {
    const back = run(sending, { type: 'CHANGED', mine: B }, { type: 'CHANGED', mine: A })
    expect(run(back, { type: 'STORED', sent: A, version: 5 })).toEqual(startSync(5))
  })

  it('keeps the newest change when no answer comes, and tries again', () => {
    const failed = run(sending, { type: 'CHANGED', mine: B }, { type: 'NO_ANSWER', sent: A })
    expect(failed).toEqual({ is: 'failed', version: 4, mine: B })
    expect(run(failed, { type: 'SEND' })).toMatchObject({ is: 'sending', mine: B })
  })

  it('takes an answer that comes late', () => {
    const failed = run(sending, { type: 'NO_ANSWER', sent: A })
    expect(run(failed, { type: 'STORED', sent: A, version: 5 })).toEqual(startSync(5))
    const again = run(failed, { type: 'CHANGED', mine: B }, { type: 'SEND' })
    expect(run(again, { type: 'STORED', sent: A, version: 5 })).toEqual({ ...again, version: 5 })
    expect(run(again, { type: 'NO_ANSWER', sent: A })).toBe(again)
    // Changed before the answer was given up on: the older one is stored, the newer goes next
    const newer = run(sending, { type: 'CHANGED', mine: B }, { type: 'NO_ANSWER', sent: A })
    expect(run(newer, { type: 'STORED', sent: A, version: 5 })).toEqual({
      is: 'waiting',
      version: 5,
      mine: B,
    })
  })

  it('stops when the workout moved on, and holds the change for the news', () => {
    expect(run(sending, { type: 'REFUSED', sent: A })).toEqual({
      is: 'behind',
      version: 4,
      mine: A,
    })
  })
})

const DEVICE = 'here'
const server = (over: Partial<NonNullable<ServerDraft['saved']>> = {}, planKey = 'plan') => ({
  planKey,
  saved: { draft: three, version: 4, savedBy: DEVICE, planChanged: false, ...over },
})
const hear = (sync: DraftSync, news: ServerDraft) =>
  onServer(
    workout,
    { sync, draft: unsavedIn(sync)?.draft ?? three, planKey: 'plan', device: DEVICE },
    news,
    first
  )

describe('news from the server', () => {
  it('is nothing while both sides agree', () => {
    expect(hear(startSync(4), server())).toEqual({ is: 'nothing' })
    expect(hear(startSync(0), { planKey: 'plan', saved: null })).toEqual({ is: 'nothing' })
  })

  it('is this phone’s own save, heard before its answer', () => {
    expect(hear(sending, server({ version: 5 }))).toEqual({ is: 'known', sync: startSync(5) })
    const failed = run(sending, { type: 'NO_ANSWER', sent: A })
    expect(hear(failed, server({ version: 5 }))).toEqual({ is: 'known', sync: startSync(5) })
  })

  it('leaves a newer change here alone while an older one arrives', () => {
    const more = run(sending, { type: 'CHANGED', mine: B })
    expect(hear(more, server({ version: 5 }))).toEqual({ is: 'nothing' })
  })

  it('shows another phone’s newer draft, also over a change that isn’t saved', () => {
    const theirs = server({ draft: two, version: 5, savedBy: 'there' })
    const adopt = { is: 'adopt', draft: two, sync: startSync(5), note: 'other phone' }
    expect(hear(startSync(4), theirs)).toEqual(adopt)
    expect(hear(sending, theirs)).toEqual(adopt)
    expect(hear(run(sending, { type: 'REFUSED', sent: A }), theirs)).toEqual(adopt)
  })

  it('starts over once the workout was finished', () => {
    expect(hear(sending, { planKey: 'plan', saved: null })).toEqual({
      is: 'adopt',
      draft: first,
      sync: startSync(0),
      note: null,
    })
  })

  it('carries a change over to a new plan, and saves it again', () => {
    const news = hear(sending, server({}, 'new plan'))
    expect(news).toMatchObject({
      is: 'carry',
      note: 'new plan',
      sync: { is: 'waiting', version: 4, mine: { planKey: 'new plan' } },
    })
  })

  it('shows the saved draft on a new plan when nothing is waiting here', () => {
    expect(hear(startSync(4), server({ planChanged: true }, 'new plan'))).toMatchObject({
      is: 'adopt',
      draft: three,
      note: 'new plan',
    })
    // Nothing was ever changed, so there is nothing to explain
    expect(hear(startSync(0), { planKey: 'new plan', saved: null })).toMatchObject({
      is: 'adopt',
      draft: first,
      note: null,
    })
  })
})

describe('opening a workout', () => {
  const kept: Kept = { ...B, version: 4 }
  const open = (news: ServerDraft, mine: Kept | null) =>
    openingDraft(workout, DEVICE, news, first, mine)

  it('shows what is saved, or the plan', () => {
    expect(open(server(), null)).toEqual({ draft: three, sync: startSync(4), note: null })
    expect(open({ planKey: 'plan', saved: null }, null)).toEqual({
      draft: first,
      sync: startSync(0),
      note: null,
    })
  })

  it('brings back a change the app closed on, and still sends it', () => {
    expect(open(server(), kept)).toEqual({
      draft: two,
      sync: { is: 'waiting', version: 4, mine: B },
      note: null,
    })
    // Its save arrived, only the answer didn't
    expect(open(server({ draft: two, version: 5 }), kept)).toEqual({
      draft: two,
      sync: startSync(5),
      note: null,
    })
  })

  it('stays over an earlier change that was already on its way when it was made', () => {
    const late = server({ draft: three, version: 5 })
    expect(open(late, { ...kept, sent: [first, three] }).draft).toBe(two)
    // Also when the server has carried that one over to a new plan
    const [, lift, other] = mainRows(rowsOf(workout, first))
    const without = (draft: Draft, id: string): Draft => ({
      ...draft,
      hand: { ...draft.hand, rows: { ...draft.hand.rows, [id]: { removed: true } } },
    })
    const earlier = without(three, lift.id)
    const newest = without(earlier, other.id)
    const carried = server(
      { draft: onNewPlan(workout, earlier), version: 5, planChanged: true },
      'new'
    )
    expect(onNewPlan(workout, earlier)).not.toEqual(earlier)
    expect(open(carried, { ...kept, draft: newest, sent: [earlier] }).draft).toEqual(
      onNewPlan(workout, newest)
    )
  })

  it('opens when an earlier try was for a place that has not loaded (regression)', () => {
    const home: Draft = { ...three, place: { mode: 'home', gear: [] } }
    const late = server({ version: 5, planChanged: true }, 'new')
    expect(open(late, { ...kept, sent: [home] }).draft).toBe(three)
  })

  it('does not put an older change over a later one that was saved (regression)', () => {
    // The phone couldn't keep the later one, so the older one was still there
    const later = withSets(two, 1)
    expect(open(server({ draft: later, version: 5 }), { ...kept, sent: [first] })).toEqual({
      draft: later,
      sync: startSync(5),
      note: null,
    })
  })

  it('remembers each try once', () => {
    const tries = [first, three, two, three].reduce<Draft[]>(withSent, [])
    expect(tries).toEqual([first, two, three])
  })

  it('knows the oldest of many tries when that is the one that arrived (regression)', () => {
    const others = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ ...first, order: [String(n)] }))
    const sent = [three, ...others].reduce<Draft[]>(withSent, [])
    expect(open(server({ draft: three, version: 5 }), { ...kept, sent }).draft).toBe(two)
  })

  it('carries it over when the rules no longer allow it, and says so', () => {
    const rows = { [squat]: { sets: { n: 99, held: true } } }
    const draft = { ...two, hand: { ...two.hand, rows } }
    const carried = open(server(), { ...kept, draft })
    expect(carried).toMatchObject({ draft: onNewPlan(workout, draft), note: 'new plan' })
    expect(brokenRule(workout, carried.draft)).toBeNull()
  })

  it('lets it go when another phone saved since, or the workout was finished', () => {
    expect(open(server({ version: 5, savedBy: 'there' }), kept).draft).toBe(three)
    expect(open({ planKey: 'plan', saved: null }, kept).draft).toBe(first)
  })
})
