/**
 * The pure half of the First Run adapter: it maps the draft (`hooks/useFirstRunDraft`)
 * and the Convex sports list onto the props the redesigned screens in
 * `components/screens/onboarding/` take. The hooks in `hooks/useFirstRunScreens.ts`
 * call these, so the rules are tested without rendering.
 */
import {
  DEFAULT_SEASON_WEEKS,
  DEFAULT_TRAINING_DAYS,
  normalizeTrainingDays,
  seasonStartForWeeks,
  type FirstRunAnswers,
} from './firstRun'
import { STEP_ROUTES } from './firstRunRoutes'
import { getSportSlug } from './intakeUI'
import { DEFAULT_SPORT, isSportSlug, type Scheme, type SportSlug } from './sportTokens'

/** The First Run is always game night: the dark scheme, whatever the phone's theme. */
export const FIRST_RUN_SCHEME: Scheme = 'chalkboard'

/** A row of `api.sports.list`, as far as the First Run needs it. */
export interface SeededSport {
  _id: string
  name: string
}

/** The board slug for a Convex sport name, or null for a name the boards don't know. */
export function slugForSportName(name: string): SportSlug | null {
  const slug = getSportSlug(name)
  if (isSportSlug(slug)) return slug
  return slug === 'track' ? 'track-sprints-jumps' : null
}

/** The slug of the sport the draft holds, or null when none is chosen (or it isn't seeded). */
export function draftSportSlug(
  sports: readonly SeededSport[] | undefined,
  sportId: string | undefined
): SportSlug | null {
  if (!sports || !sportId) return null
  const sport = sports.find((s) => s._id === sportId)
  return sport ? slugForSportName(sport.name) : null
}

/** The sports both this app can draw and this deployment can save, so no tile ignores its tap. */
export function availableSportSlugs(sports: readonly SeededSport[] | undefined): SportSlug[] {
  const slugs = (sports ?? []).map((s) => slugForSportName(s.name))
  return [...new Set(slugs.filter((slug) => slug !== null))]
}

/** The Convex id for a tapped slug, or null when that sport isn't seeded in this deployment. */
export function sportIdForSlug(
  sports: readonly SeededSport[] | undefined,
  slug: SportSlug
): string | null {
  return sports?.find((s) => slugForSportName(s.name) === slug)?._id ?? null
}

/**
 * The sport the screens paint with. Before a sport is chosen the picker shows
 * the default as picked, so Continue keeps what the athlete sees.
 */
export function shownSport(chosen: SportSlug | null): SportSlug {
  return chosen ?? DEFAULT_SPORT
}

/**
 * The season screen's props. Unanswered, the calendar starts on the default
 * date (`DEFAULT_SEASON_WEEKS` out); "No set season" is `null`. `restoreDate`
 * is the date a tap on the calendar row brings back after No set season:
 * the last date the athlete picked, or the default.
 */
export function seasonScreenState(
  stored: string | null | undefined,
  now: Date,
  lastPicked: string | null
): { seasonStart: string | null; defaultDate: string } {
  const fallback = seasonStartForWeeks(DEFAULT_SEASON_WEEKS, now)
  if (stored === null) return { seasonStart: null, defaultDate: lastPicked ?? fallback }
  const picked = stored ?? fallback
  return { seasonStart: picked, defaultDate: picked }
}

/** The days the screens show: the draft's, or Mon/Wed/Fri before the question is answered. */
export function shownTrainingDays(stored: readonly number[] | undefined): number[] {
  return normalizeTrainingDays(stored ?? DEFAULT_TRAINING_DAYS)
}

/** Where to send an athlete who reaches the reveal with a gap in the answers. */
export function firstUnanswered(
  answers: FirstRunAnswers
): (typeof STEP_ROUTES)[keyof typeof STEP_ROUTES] {
  if (!answers.sportId) return STEP_ROUTES.sport
  if (answers.seasonStart === undefined) return STEP_ROUTES.season
  if (!answers.trainingDays?.length) return STEP_ROUTES.days
  return STEP_ROUTES.about
}

/** The Program tab's first-visit params after the plan is saved. */
export function programWelcomeParams(kept: boolean, nextLabel?: string): Record<string, string> {
  if (kept) return { welcome: '1', kept: '1' }
  return nextLabel ? { welcome: '1', next: nextLabel } : { welcome: '1' }
}
