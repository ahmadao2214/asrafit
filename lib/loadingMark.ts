/**
 * What a loading screen needs to know before it draws (#238): when the mark
 * shows, whose sport it is, and whether it carries on from another screen's.
 * The drawing itself is in lib/loadingLanes.ts.
 */
import { getSportSlug } from './intakeUI'
import { isSportSlug, type SportSlug } from './sportTokens'

/**
 * How long a wait runs before anything shows. Measured on web (#238): opening
 * a workout, the in-workout screen and a History review mostly finish inside
 * it, so a fast load paints the ground and then the content, never a flash
 * of the mark.
 */
export const LOADING_MARK_DELAY_MS = 450

/** The words fade in as the pen starts, as a control already on screen. */
export const LOADING_MARK_FADE_MS = 180

/**
 * A known sport's slug, or null for the AsraFit logo. The default theme
 * may use basketball before the athlete chooses a sport.
 */
export function loadingSport(input: string | null | undefined): SportSlug | null {
  if (!input) return null
  const slug = getSportSlug(input)
  if (isSportSlug(slug)) return slug
  return slug === 'track' ? 'track-sprints-jumps' : null
}

/**
 * The athlete's sport, as the last screen that read their program saw it. A
 * loading screen reads it without a query of its own, so a wait after Today
 * or Program shows the athlete's sport, and a cold deep link, before any
 * program has loaded, shows the AsraFit logo. Signing out forgets it.
 */
let rememberedOwner: string | null = null
let rememberedSport: SportSlug | null = null
const rememberedListeners = new Set<() => void>()

export function rememberAthleteSport(
  sportName: string | null | undefined,
  owner: string | null = null
): void {
  const next = loadingSport(sportName)
  if (next === rememberedSport && owner === rememberedOwner) return
  rememberedOwner = owner
  rememberedSport = next
  rememberedListeners.forEach((listener) => listener())
}

/** For useSyncExternalStore: a loading screen already showing redraws when the sport becomes known. */
export function subscribeRememberedSport(listener: () => void): () => void {
  rememberedListeners.add(listener)
  return () => {
    rememberedListeners.delete(listener)
  }
}

export function rememberedAthleteSport(owner: string | null = null): SportSlug | null {
  return owner === rememberedOwner ? rememberedSport : null
}

/**
 * One wait can cross screens: the launch route or the sign-in check hands over
 * to a tab that is still loading its own data. The next loading screen carries
 * the mark on, at the same point of the same line, instead of going blank for
 * the delay and starting it again. The gap covers a redirect, which leaves a
 * few frames between the two.
 */
const LOADING_MARK_HANDOVER_MS = 400
let marksShowing = 0
let markLeftAt = -Infinity
/** When the pen first touched the board, or null while only the launch art has shown. */
let penStartedAt: number | null = null

/** Call when a loading screen's mark shows; the returned function says it has gone. */
export function loadingMarkShows(): () => void {
  if (!continuesLoadingMark()) penStartedAt = null
  penStartedAt ??= Date.now()
  return markShowing()
}

/** Call when the launch art shows the finished logo: the next mark starts drawing at once. */
export function launchMarkShows(): () => void {
  if (!continuesLoadingMark()) penStartedAt = null
  return markShowing()
}

function markShowing(): () => void {
  marksShowing += 1
  return () => {
    marksShowing -= 1
    markLeftAt = Date.now()
  }
}

/** True when a loading screen mounts straight after, or over, another one's mark. */
export function continuesLoadingMark(): boolean {
  return marksShowing > 0 || Date.now() - markLeftAt < LOADING_MARK_HANDOVER_MS
}

/** How long the mark that this screen carries on has been drawing, in milliseconds. */
export function loadingMarkElapsed(): number {
  return penStartedAt === null || !continuesLoadingMark() ? 0 : Date.now() - penStartedAt
}

/** The words a screen reader heard last, and when their screen went: Infinity while it is up. */
let heardWords = { words: '', until: -Infinity }

/** Call when a loading screen's words are read out; the returned function says it has gone. */
export function loadingWordsHeard(words: string): () => void {
  const heard = (heardWords = { words, until: Infinity })
  return () => {
    heard.until = Date.now()
  }
}

/** True when the wait that a screen carries on was just read out in the same words. */
export function wereLoadingWordsHeard(words: string): boolean {
  return heardWords.words === words && Date.now() - heardWords.until < LOADING_MARK_HANDOVER_MS
}

/** Tests only: forget the last mark between cases. */
export function resetLoadingMarkHandover(): void {
  marksShowing = 0
  markLeftAt = -Infinity
  penStartedAt = null
  heardWords = { words: '', until: -Infinity }
}
