/**
 * A workout being changed, as one value: the plan the phone has, what is on
 * screen, and how far saving is. One function takes what just happened and gives
 * the next value. `useWorkoutEditing` starts its timers and calls the server.
 */
import {
  openingDraft,
  onServer,
  syncStep,
  unsavedIn,
  type DraftSync,
  type Kept,
  type ServerDraft,
  type SyncEvent,
} from './draftSync'
import {
  brokenRule,
  isSame,
  minutesShown,
  onNewPlan,
  placeKey,
  rowsOf,
  shownRows,
  type Draft,
  type DraftRow,
  type PlacePlan,
  type Workout,
} from './workoutDraft'
import type { HomeWeights, WeightKind } from './homeRack'
import type { EquipmentSetup } from './trainingEquipment'
import {
  openWorkout,
  workoutStep,
  type WorkoutEvent,
  type WorkoutScreenState,
} from './workoutScreenState'
import { NEWER_DRAFT_NOTE, noteText, NOT_SAVED_NOTE, PLAN_CHANGED_NOTE } from './workoutScreenText'
import type { PrescribedExercise } from './workoutScreens'

/** What the server says beside a row: the weight, and what the exercise takes. */
export type RowDetail = Pick<
  PrescribedExercise,
  | 'targetWeight'
  | 'loadSource'
  | 'estimatedFrom'
  | 'ownedFit'
  | 'nextWeight'
  | 'eachHand'
  | 'maxNeeded'
  | 'equipmentNeeds'
  | 'isBodyweight'
  | 'rpeTarget'
  | 'repsTo'
  | 'repsFrom'
> & { weightKind?: WeightKind }

export interface PlaceDetails {
  /** As dosed for the place, one for each row of the plan. */
  rows: readonly RowDetail[]
  /** The plan's own exercise in each row. */
  own: readonly RowDetail[]
  /** What stood there before their own weights changed it. */
  was?: readonly RowDetail[]
  /** One for each choice. */
  choices: readonly RowDetail[]
}

/** The workout as `workoutDrafts.forWorkout` sends it. */
export interface ServerWorkout extends ServerDraft {
  athlete: Workout['athlete']
  places: readonly { place: EquipmentSetup; plan: PlacePlan; details: PlaceDetails }[]
  /** What it opens with while nothing is saved. */
  first: Draft
  /** What they own. Null for nothing saved, undefined from an older backend. */
  homeWeights?: HomeWeights | null
  /** What the weights come from, in every place. Undefined from an older backend. */
  weightsKey?: string
  /** It is finished: doing it again opens on the plan every time. */
  isRepeat: boolean
}

export interface Editing {
  workout: Workout
  /** By `placeKey`, like the workout's places. */
  details: Readonly<Record<string, PlaceDetails>>
  /** Places from before the plan or its weights changed, by `placeKey`. Undo still needs them. */
  old: readonly string[]
  planKey: string
  weightsKey?: string
  homeWeights?: HomeWeights | null
  screen: WorkoutScreenState
  sync: DraftSync
  /** Changes to a repeat go with its start. They are neither saved nor kept for another visit. */
  isRepeat: boolean
  /** Why the workout isn't as the athlete left it. Goes with their next change. */
  notice: string
}

export type EditingEvent =
  | { type: 'DO'; event: WorkoutEvent }
  | { type: 'SYNC'; event: SyncEvent }
  /** The server's workout again: another place, a new max, another phone's change, a new plan. */
  | { type: 'SERVER'; server: ServerWorkout; device: string }

const byPlace = <T>(server: ServerWorkout, pick: (at: ServerWorkout['places'][number]) => T) =>
  Object.fromEntries(server.places.map((at) => [placeKey(at.place), pick(at)]))

const plansIn = (server: ServerWorkout): Workout['places'] => byPlace(server, (at) => at.plan)
const detailsIn = (server: ServerWorkout) => byPlace(server, (at) => at.details)

const NOTES = { 'new plan': PLAN_CHANGED_NOTE, 'other phone': NEWER_DRAFT_NOTE } as const
const noteOf = (why: keyof typeof NOTES | null) => (why ? NOTES[why] : '')

/** Opens a workout. `kept`: a change this phone made that the server never got. */
export function openEditing(server: ServerWorkout, device: string, kept: Kept | null): Editing {
  const workout: Workout = { athlete: server.athlete, places: plansIn(server) }
  // Kept in a place the server didn't send: there is nothing to work its rows out from
  const usable =
    !server.isRepeat && kept && workout.places[placeKey(kept.draft.place)] ? kept : null
  const { draft, sync, note } = openingDraft(workout, device, server, server.first, usable)
  return {
    workout,
    details: detailsIn(server),
    old: [],
    planKey: server.planKey,
    weightsKey: server.weightsKey,
    homeWeights: server.homeWeights,
    screen: openWorkout(draft),
    sync,
    isRepeat: server.isRepeat,
    notice: noteOf(note),
  }
}

/** Undo can bring back a draft from before the weights changed the rows under it. */
const allowed = (workout: Workout, screen: WorkoutScreenState): WorkoutScreenState =>
  brokenRule(workout, screen.draft)
    ? { ...screen, draft: onNewPlan(workout, screen.draft) }
    : screen

function onScreen(editing: Editing, event: WorkoutEvent): Editing {
  const { workout, screen, planKey } = editing
  const stepped = workoutStep(workout, screen, event)
  const next = event.type === 'UNDO' ? allowed(workout, stepped) : stepped
  if (next === screen) return editing
  if (isSame(next.draft, screen.draft)) return { ...editing, screen: next }
  const mine = { draft: next.draft, planKey }
  return {
    ...editing,
    screen: next,
    sync: syncStep(editing.sync, { type: 'CHANGED', mine }),
    notice: '',
  }
}

function fromServer(editing: Editing, server: ServerWorkout, device: string): Editing {
  const { screen, sync, planKey } = editing
  const plans = plansIn(server)
  // Another plan, or anything else its weights come from, makes every place it didn't send an old one
  const isCurrent = server.planKey === planKey && server.weightsKey === editing.weightsKey
  const old = isCurrent ? editing.old : Object.keys(editing.workout.places)
  const next: Editing = {
    ...editing,
    workout: {
      athlete: server.athlete,
      places: { ...editing.workout.places, ...plans },
    },
    details: { ...editing.details, ...detailsIn(server) },
    old: old.filter((key) => !plans[key]),
    planKey: server.planKey,
    weightsKey: server.weightsKey,
    homeWeights: server.homeWeights,
    isRepeat: server.isRepeat,
  }
  const news = onServer(
    next.workout,
    { sync, draft: screen.draft, planKey, device },
    server,
    server.first
  )
  switch (news.is) {
    case 'nothing':
      return next
    case 'known':
      return { ...next, sync: news.sync }
    default:
      return {
        ...next,
        screen: { ...openWorkout(news.draft), clock: screen.clock },
        sync: news.sync,
        notice: noteOf(news.note),
      }
  }
}

export function editingStep(editing: Editing, event: EditingEvent): Editing {
  switch (event.type) {
    case 'DO':
      return onScreen(editing, event.event)
    case 'SYNC':
      if (editing.isRepeat && event.event.type === 'SEND') return editing
      return { ...editing, sync: syncStep(editing.sync, event.event) }
    case 'SERVER':
      return fromServer(editing, event.server, event.device)
  }
}

/** The change to save, and to keep on the phone until it is. */
export const toSave = ({ isRepeat, sync }: Editing) => (isRepeat ? null : unsavedIn(sync))

/** What a start sends: the draft, and the rows the athlete is looking at. */
export const startOf = ({ workout, planKey, sync, screen: { draft } }: Editing) => ({
  draft,
  planKey,
  baseVersion: sync.version,
  shown: shownRows(rowsOf(workout, draft)),
})

/** The one line above the clock. `isRetry`: Try again stands beside it. */
export function lineOf(editing: Editing, open?: DraftRow): { text: string; isRetry: boolean } {
  const { workout, screen, sync, notice } = editing
  const text = noteText(workout, screen, open)
  // Why the last tap did nothing comes first: it is what they are looking at
  const isAnswer = !!screen.refused || !!screen.missed
  if (sync.is === 'failed' && !(isAnswer && text)) return { text: NOT_SAVED_NOTE, isRetry: true }
  return { text: text || notice, isRetry: false }
}

/** The weight and the gear of what stands in a row now. */
export function detailOf(
  editing: Pick<Editing, 'workout' | 'details'>,
  draft: Draft,
  row: Pick<DraftRow, 'id' | 'slug'>
): RowDetail | undefined {
  const key = placeKey(draft.place)
  const plan = editing.workout.places[key]
  const details = editing.details[key]
  if (!plan || !details) return undefined
  const at = plan.rows.findIndex((planned) => planned.id === row.id)
  if (at >= 0 && plan.rows[at].slug === row.slug) return details.rows[at]
  if (at >= 0 && plan.rows[at].was?.slug === row.slug && details.was) return details.was[at]
  if (at >= 0 && plan.rows[at].own.slug === row.slug) return details.own[at]
  return details.choices[plan.choices.findIndex((choice) => choice.slug === row.slug)]
}

/** Whether a place can be shown at once: its plan is here, and still the one the server has. */
export const hasPlace = ({ workout, old }: Editing, place: EquipmentSetup): boolean => {
  const key = placeKey(place)
  return !!workout.places[key] && !old.includes(key)
}

/** Equipment this place lacks for what stands in a row: the plan's own exercise can stay without it. */
export function missingFor(workout: Workout, draft: Draft, row: DraftRow): readonly string[] {
  const choices = workout.places[placeKey(draft.place)]?.choices ?? []
  return choices.find((choice) => choice.slug === row.slug)?.needs ?? []
}

export const minutesOf = ({ workout, screen }: Editing) => minutesShown(workout, screen.draft)
