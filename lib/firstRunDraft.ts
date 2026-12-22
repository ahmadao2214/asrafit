/**
 * The First Run draft: intake answers kept on the device until the athlete
 * saves their plan. Holds the answers, the last step reached and the first
 * launch time. Platform storage is plugged in by `lib/firstRunStorage.ts`
 * (SecureStore) and `lib/firstRunStorage.web.ts` (localStorage), so this
 * file stays pure and testable.
 */
import { AGE_CHECK_VERSION } from './ageCheck'
import { hasCurrentAgeCheck, type FirstRunAnswers } from './firstRun'
import { HOME_GEAR, normalizeEquipmentSetup } from './trainingEquipment'
import { AGE_CHECK_RESTRICTION_KEY, LEGACY_AGE_GATE_KEY } from './ageCheckRestriction'

export const FIRST_RUN_STEPS = [
  'promise',
  'sport',
  'season',
  'days',
  'equipment',
  'about',
  'reveal',
] as const
export type FirstRunStep = (typeof FIRST_RUN_STEPS)[number]

export interface FirstRunDraft {
  answers: FirstRunAnswers
  /** Web only. The last pause already lifted when this age was checked. */
  ageCheckedAfter?: string
  /** The age went with the account it belonged to. About says so until it has a new one. */
  ageDropped?: true
  /** The account last signed in with this draft, by its opaque Clerk id. */
  account?: string
  lastStep: FirstRunStep
  /** Milliseconds since epoch. Set on the first load and never changed. */
  firstLaunchAt: number
}

/** The subset of a key-value store the draft needs. Any method may throw. */
export interface DraftStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
  /** Web checks the shared pause on every restore, including suspended tabs. */
  ageCheckEpoch?(): string | null | undefined
  /** Web can keep a second copy of the draft, which loses its age too. */
  dropStoredAge?(): Promise<void>
}

/** SecureStore keys allow only letters, digits, ".", "-" and "_". */
export const DRAFT_KEY = 'wanderfit.firstRunDraft.v1'

const AGE_GROUPS = ['14-17', '18-35', '36+']
const YEARS = ['new', '1-2', '3+']
const EQUIPMENT_PRESETS = ['gym', 'home', 'bodyweight']
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Keeps only well-formed answers, so stale or tampered data can't leak in. */
function parseAnswers(raw: unknown): FirstRunAnswers {
  if (!raw || typeof raw !== 'object') return {}
  const r = raw as Record<string, unknown>
  const answers: FirstRunAnswers = {}
  if (typeof r.sportId === 'string' && r.sportId) answers.sportId = r.sportId
  if (r.equipmentSetup !== undefined) {
    answers.equipmentSetup = normalizeEquipmentSetup(r.equipmentSetup)
  }
  if (typeof r.equipmentPreset === 'string' && EQUIPMENT_PRESETS.includes(r.equipmentPreset)) {
    answers.equipmentPreset = r.equipmentPreset as FirstRunAnswers['equipmentPreset']
  }
  if (Array.isArray(r.homeGear)) {
    const gear = r.homeGear
    answers.homeGear = HOME_GEAR.filter((item) => gear.includes(item))
  }
  if (
    r.seasonStart === null ||
    (typeof r.seasonStart === 'string' && ISO_DATE.test(r.seasonStart))
  ) {
    answers.seasonStart = r.seasonStart
  }
  if (
    Array.isArray(r.trainingDays) &&
    r.trainingDays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)
  ) {
    answers.trainingDays = r.trainingDays as number[]
  }
  // An age group counts only with the current birth month check behind it, so a
  // draft from before the check (or a hand-edited one) asks for the birth month.
  if (
    typeof r.ageGroup === 'string' &&
    AGE_GROUPS.includes(r.ageGroup) &&
    r.ageCheck === AGE_CHECK_VERSION
  ) {
    answers.ageGroup = r.ageGroup as FirstRunAnswers['ageGroup']
    answers.ageCheck = AGE_CHECK_VERSION
    if (r.ageGroup === '14-17' && typeof r.ageCheckedMonth === 'number') {
      answers.ageCheckedMonth = r.ageCheckedMonth
    }
    if (!hasCurrentAgeCheck(answers)) clearAgeCheck(answers)
  }
  if (typeof r.years === 'string' && YEARS.includes(r.years)) {
    answers.years = r.years as FirstRunAnswers['years']
  }
  if (
    typeof r.strengthTrainingExperience === 'string' &&
    YEARS.includes(r.strengthTrainingExperience)
  ) {
    answers.strengthTrainingExperience =
      r.strengthTrainingExperience as FirstRunAnswers['strengthTrainingExperience']
  }
  return answers
}

export function invalidateDraftAge(draft: FirstRunDraft) {
  delete draft.ageCheckedAfter
  clearAgeCheck(draft.answers)
  if (draft.lastStep === 'reveal') draft.lastStep = 'about'
}

/**
 * The draft without the age of the person who gave it. Its step stays, so a
 * finished athlete answers About as an edit and returns to the finish.
 */
export function withoutAge(draft: FirstRunDraft): FirstRunDraft {
  if (!draft.answers.ageGroup) return draft
  const next: FirstRunDraft = { ...draft, answers: { ...draft.answers }, ageDropped: true }
  delete next.ageCheckedAfter
  clearAgeCheck(next.answers)
  return next
}

function clearAgeCheck(answers: FirstRunAnswers) {
  delete answers.ageGroup
  delete answers.ageCheck
  delete answers.ageCheckedMonth
}

/** Returns null for anything that isn't a usable draft. */
export function parseDraft(json: string | null): FirstRunDraft | null {
  if (!json) return null
  try {
    const raw = JSON.parse(json) as Record<string, unknown>
    if (!raw || typeof raw !== 'object') return null
    if (typeof raw.firstLaunchAt !== 'number' || !Number.isFinite(raw.firstLaunchAt)) return null
    const lastStep = FIRST_RUN_STEPS.includes(raw.lastStep as FirstRunStep)
      ? (raw.lastStep as FirstRunStep)
      : 'promise'
    const draft: FirstRunDraft = {
      answers: parseAnswers(raw.answers),
      lastStep,
      firstLaunchAt: raw.firstLaunchAt,
    }
    if (draft.answers.ageGroup && typeof raw.ageCheckedAfter === 'string') {
      draft.ageCheckedAfter = raw.ageCheckedAfter
    }
    if (raw.ageDropped === true && !draft.answers.ageGroup) draft.ageDropped = true
    if (typeof raw.account === 'string' && raw.account) draft.account = raw.account
    return draft
  } catch {
    return null
  }
}

export interface DraftStore {
  /** Loads the draft, creating it (with `firstLaunchAt` = now) if there is none. */
  load(): Promise<FirstRunDraft>
  /**
   * Merges answers, moves `lastStep` and remembers the account (null for
   * nobody). `firstLaunchAt` can't be changed.
   */
  save(patch: {
    answers?: Partial<FirstRunAnswers>
    lastStep?: FirstRunStep
    account?: string | null
  }): Promise<FirstRunDraft>
  /** Check the captured draft even if a storage event has not arrived yet. */
  ageCheckMatches(draft: FirstRunDraft): boolean
  /** Resolve only once the device can no longer restore a pre-pause age check. */
  invalidateAgeCheck(): Promise<void>
  /** Forgets the age at once, for a different person. The other answers stay. */
  dropAge(): Promise<void>
  /** Removes the draft, after the program is saved. */
  clear(): Promise<void>
  /** The draft as last loaded or saved, or null before the first load. */
  current(): FirstRunDraft | null
  /** Called after every load, save and clear. Returns an unsubscribe. */
  subscribe(listener: () => void): () => void
}

export function createDraftStore(storage: DraftStorage, now: () => number = Date.now): DraftStore {
  let cached: FirstRunDraft | null = null
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((listener) => listener())
  // Writes run one at a time so quick taps can't overwrite each other.
  let queue: Promise<unknown> = Promise.resolve()
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task)
    queue = run.catch(() => undefined)
    return run
  }

  function ageCheckMatches(draft: FirstRunDraft): boolean {
    return !storage.ageCheckEpoch || draft.ageCheckedAfter === storage.ageCheckEpoch()
  }

  function withoutStaleAge(draft: FirstRunDraft) {
    if (!draft.answers.ageGroup || ageCheckMatches(draft)) return draft
    const next = { ...draft, answers: { ...draft.answers } }
    invalidateDraftAge(next)
    return next
  }

  async function write(draft: FirstRunDraft) {
    cached = draft
    try {
      await storage.setItem(DRAFT_KEY, JSON.stringify(draft))
    } catch (error) {
      // The draft is a convenience. The athlete can keep going without it.
      console.warn('First Run draft not saved:', error)
    }
  }

  // True while storage has failed to read: the cached draft is a stand-in,
  // and the next read tries storage again before anything is written.
  let unread = false
  // True until an age drop has reached storage that could be read.
  let droppingAge = false

  async function read(): Promise<FirstRunDraft> {
    if (cached && !unread) {
      cached = withoutStaleAge(cached)
      return cached
    }
    let stored: FirstRunDraft | null = null
    try {
      stored = parseDraft(await storage.getItem(DRAFT_KEY))
      // The app may have closed after recording the pause, before clearing
      // an earlier checked answer. Invalidate that draft even on a late return.
      if (stored && storage.ageCheckEpoch) {
        stored = withoutStaleAge(stored)
      } else if (
        stored?.answers.ageGroup &&
        ((await storage.getItem(AGE_CHECK_RESTRICTION_KEY)) !== null ||
          (await storage.getItem(LEGACY_AGE_GATE_KEY)) !== null)
      ) {
        invalidateDraftAge(stored)
        await write(stored)
      }
      if (stored && droppingAge) stored = withoutAge(stored)
    } catch (error) {
      console.warn('First Run draft not loaded:', error)
      // Storage that failed to read may still hold the athlete's answers, so
      // don't write over it.
      unread = true
      cached ??= { answers: {}, lastStep: 'promise', firstLaunchAt: now() }
      return cached
    }
    if (unread && cached) {
      // Storage is back: keep what it holds, plus anything answered meanwhile.
      unread = false
      const standIn = withoutStaleAge(cached)
      cached = stored ? { ...stored, answers: { ...stored.answers, ...standIn.answers } } : standIn
      if (standIn.ageCheckedAfter) cached.ageCheckedAfter = standIn.ageCheckedAfter
      if (cached.answers.ageGroup) delete cached.ageDropped
      if (!stored) await write(cached)
      return cached
    }
    if (stored) {
      cached = stored
      return stored
    }
    const fresh: FirstRunDraft = { answers: {}, lastStep: 'promise', firstLaunchAt: now() }
    await write(fresh)
    return fresh
  }

  return {
    ageCheckMatches,
    current: () => cached,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    load: () =>
      enqueue(async () => {
        const draft = await read()
        notify()
        return draft
      }),
    save: (patch) => {
      // Bind a new check at the tap, before an older queued write can delay it.
      const checkedAfter = patch.answers?.ageCheck ? storage.ageCheckEpoch?.() : undefined
      return enqueue(async () => {
        const current = await read()
        const next: FirstRunDraft = {
          answers: { ...current.answers, ...patch.answers },
          lastStep: patch.lastStep ?? current.lastStep,
          firstLaunchAt: current.firstLaunchAt,
        }
        const account = patch.account === undefined ? current.account : patch.account
        if (account) next.account = account
        if (current.ageDropped && !next.answers.ageGroup) next.ageDropped = true
        if (next.answers.ageGroup && storage.ageCheckEpoch) {
          const epoch = patch.answers?.ageCheck ? checkedAfter : current.ageCheckedAfter
          if (epoch === null || epoch !== storage.ageCheckEpoch()) invalidateDraftAge(next)
          else if (epoch !== undefined) next.ageCheckedAfter = epoch
        }
        // Show the answer now; storage can be slow, and the next tap
        // builds on what's on screen.
        cached = next
        notify()
        // Never write over answers storage couldn't read. The next save
        // that reads storage again merges these answers and writes them.
        if (!unread) await write(next)
        return next
      })
    },
    invalidateAgeCheck: () =>
      enqueue(async () => {
        if (storage.ageCheckEpoch) {
          // Never rewrite another tab’s draft during expiry. Its age is checked
          // against the same durable marker whenever that draft is restored.
          if (cached) {
            const next = withoutStaleAge(cached)
            if (cached !== next) {
              cached = next
              notify()
            }
          }
          return
        }
        const current = await read()
        if (unread) throw new Error('Draft could not be read')
        const next = { ...current, answers: { ...current.answers } }
        invalidateDraftAge(next)
        cached = next
        notify()
        // Ordinary draft saves are best effort. Expiry must keep the marker if
        // the device couldn't persist this invalidation.
        await storage.setItem(DRAFT_KEY, JSON.stringify(next))
      }),
    dropAge: () => {
      droppingAge = true
      // On screen now: nobody can save with it while storage is slow.
      if (cached) {
        cached = withoutAge(cached)
        notify()
      }
      return enqueue(async () => {
        const next = withoutAge(await read())
        cached = next
        notify()
        if (unread) return
        await write(next)
        try {
          await storage.dropStoredAge?.()
          droppingAge = false
        } catch (error) {
          console.warn('Age not cleared from the stored First Run draft:', error)
        }
      })
    },
    clear: () =>
      enqueue(async () => {
        cached = null
        try {
          await storage.removeItem(DRAFT_KEY)
        } catch (error) {
          console.warn('First Run draft not cleared:', error)
          // Don't let a later load bring the cleared answers back.
          await write({ answers: {}, lastStep: 'promise', firstLaunchAt: now() })
        }
        notify()
      }),
  }
}
