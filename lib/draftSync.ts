/**
 * Saving a workout's changes, as one function: what the phone knows and what
 * just happened go in, the next step comes out. It starts no timer and calls no
 * server; `useDraftSaving` does both.
 */
import { brokenRule, isSame, onNewPlan, placeKey, type Draft, type Workout } from './workoutDraft'

/** A change the server doesn't have yet, and the plan it was made on. */
export interface Unsaved {
  draft: Draft
  planKey: string
}

/** `version`: the newest one this phone knows of, 0 before anything was saved. */
export type DraftSync =
  | { is: 'saved'; version: number }
  /** For the taps to stop, so one run of them is one save. */
  | { is: 'waiting'; version: number; mine: Unsaved }
  /** `mine` is on its way. `next` was changed since. */
  | { is: 'sending'; version: number; mine: Unsaved; next: Unsaved | null }
  | { is: 'failed'; version: number; mine: Unsaved }
  /** Refused: the workout moved on. The server's news of it is on its way. */
  | { is: 'behind'; version: number; mine: Unsaved }

export type SyncEvent =
  | { type: 'CHANGED'; mine: Unsaved }
  /** The taps stopped, the screen is being left, or the athlete tapped Try again. */
  | { type: 'SEND' }
  /** The server has `sent`. It can say so late, after `NO_ANSWER`. */
  | { type: 'STORED'; sent: Unsaved; version: number }
  | { type: 'REFUSED'; sent: Unsaved }
  | { type: 'NO_ANSWER'; sent: Unsaved }

/** What the server has of this workout. */
export interface ServerDraft {
  planKey: string
  saved: { draft: Draft; version: number; savedBy: string; planChanged: boolean } | null
}

export const startSync = (version: number): DraftSync => ({ is: 'saved', version })

/** The newest change that isn't saved, if there is one. */
export function unsavedIn(sync: DraftSync): Unsaved | null {
  switch (sync.is) {
    case 'saved':
      return null
    case 'sending':
      return sync.next ?? sync.mine
    default:
      return sync.mine
  }
}

/** Whether `sent` is what is on its way. An answer to an older try changes nothing. */
const isOnItsWay = (sync: DraftSync, sent: Unsaved) =>
  sync.is === 'sending' && isSame(sync.mine, sent)

export function syncStep(sync: DraftSync, event: SyncEvent): DraftSync {
  const { version } = sync
  switch (event.type) {
    case 'CHANGED':
      return sync.is === 'sending'
        ? { ...sync, next: isSame(sync.mine, event.mine) ? null : event.mine }
        : { is: 'waiting', version, mine: event.mine }
    case 'SEND':
      return sync.is === 'waiting' || sync.is === 'failed'
        ? { is: 'sending', version, mine: sync.mine, next: null }
        : sync
    case 'STORED': {
      const known = Math.max(version, event.version)
      const mine = unsavedIn(sync)
      if (!mine || isSame(mine, event.sent)) return { is: 'saved', version: known }
      // Changed since: that goes next, also when this answer came too late. Unless a newer try
      // is already on its way
      return isOnItsWay(sync, event.sent) || sync.is === 'failed'
        ? { is: 'waiting', version: known, mine }
        : { ...sync, version: known }
    }
    case 'REFUSED':
      return isOnItsWay(sync, event.sent) ? { is: 'behind', version, mine: unsavedIn(sync)! } : sync
    case 'NO_ANSWER':
      return isOnItsWay(sync, event.sent) ? { is: 'failed', version, mine: unsavedIn(sync)! } : sync
  }
}

/** What the screen does with news from the server. */
export type News =
  | { is: 'nothing' }
  /** Show this draft instead. `note`: say why it changed. */
  | { is: 'adopt'; draft: Draft; sync: DraftSync; note: 'other phone' | 'new plan' | null }
  /** The athlete's change stays, carried over to the new plan. It still has to be saved. */
  | { is: 'carry'; draft: Draft; sync: DraftSync; note: 'new plan' }
  /** Same draft on both sides: only what the phone knows changes. */
  | { is: 'known'; sync: DraftSync }

/**
 * The server's draft against the phone's. `planKey` is the plan the draft on screen
 * was made on. `first` is what the workout opens with when nothing is saved.
 *
 * Other weights or a new max can change the plan's rows without another `planKey`. A draft
 * that breaks a rule on them could be neither saved nor started, so it is carried over too.
 */
export function onServer(
  workout: Workout,
  phone: { sync: DraftSync; draft: Draft; planKey: string; device: string },
  server: ServerDraft,
  first: Draft
): News {
  const { sync, planKey, device } = phone
  const { saved } = server
  const mine = unsavedIn(sync)

  // Finished, or its block ended, since this phone last saved it
  if (!saved && sync.version > 0) {
    return { is: 'adopt', draft: first, sync: startSync(0), note: null }
  }
  if (saved && saved.version > sync.version) {
    const isMine = saved.savedBy === device
    if (!isMine || !mine) {
      const note = !isMine ? 'other phone' : saved.planChanged ? 'new plan' : null
      return { is: 'adopt', draft: saved.draft, sync: startSync(saved.version), note }
    }
    // This phone's own save, heard here before its answer
    if (isSame(mine.draft, saved.draft)) return { is: 'known', sync: startSync(saved.version) }
  }
  const isNewPlan = server.planKey !== planKey
  if (isNewPlan && !mine) {
    const draft = saved?.draft ?? first
    const note = saved?.planChanged ? 'new plan' : null
    return { is: 'adopt', draft, sync: startSync(saved?.version ?? 0), note }
  }
  const before = mine?.draft ?? phone.draft
  if (!isNewPlan && !brokenRule(workout, before)) return { is: 'nothing' }
  const draft = onNewPlan(workout, before)
  // The plan itself breaks one: there is nothing to carry over
  if (!isNewPlan && isSame(draft, before)) return { is: 'nothing' }
  const version = Math.max(sync.version, saved?.version ?? 0)
  const carried: Unsaved = { draft, planKey: server.planKey }
  return { is: 'carry', draft, sync: { is: 'waiting', version, mine: carried }, note: 'new plan' }
}

/** A change this phone kept because the server never got it. */
export interface Kept extends Unsaved {
  version: number
  /** What was sent before this was made and got no answer. Any of them can still arrive. */
  sent?: Draft[]
}

/**
 * The tries so far, with `draft` as the last one. None is forgotten before its answer: any of
 * them can be the one that arrives. Slow saves are ten seconds apart, so the list stays short.
 */
export const withSent = (sent: readonly Draft[], draft: Draft): Draft[] => [
  ...sent.filter((one) => !isSame(one, draft)),
  draft,
]

/** What a workout opens with: a kept change if nothing newer was saved since, else the saved one. */
export function openingDraft(
  workout: Workout,
  device: string,
  server: ServerDraft,
  first: Draft,
  kept: Kept | null
): { draft: Draft; sync: DraftSync; note: 'new plan' | null } {
  const { saved, planKey } = server
  const version = saved?.version ?? 0
  // This phone's own later save is older than `kept` only when it was sent before `kept` was made.
  // A change that couldn't be kept can have reached the server past an older one that was
  const isSavedOne = (one: Draft) =>
    // A place that isn't the saved one may not have loaded, and can't be it
    !!saved &&
    placeKey(one.place) === placeKey(saved.draft.place) &&
    isSame(saved.planChanged ? onNewPlan(workout, one) : one, saved.draft)
  const isSentBefore =
    !!kept && saved?.savedBy === device && [...(kept.sent ?? []), kept.draft].some(isSavedOne)
  const isNewest = kept && (kept.version === version || isSentBefore)
  const isSamePlan = kept?.planKey === planKey && !brokenRule(workout, kept.draft)
  const draft = kept && (isSamePlan ? kept.draft : onNewPlan(workout, kept.draft))
  // One the rules no longer allow could be neither saved nor started
  if (draft && isNewest && !brokenRule(workout, draft)) {
    if (saved && isSame(saved.draft, draft)) return { draft, sync: startSync(version), note: null }
    return {
      draft,
      sync: { is: 'waiting', version, mine: { draft, planKey } },
      note: isSamePlan ? null : 'new plan',
    }
  }
  return {
    draft: saved?.draft ?? first,
    sync: startSync(version),
    note: saved?.planChanged ? 'new plan' : null,
  }
}
