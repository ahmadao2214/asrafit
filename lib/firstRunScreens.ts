/**
 * The pure half of the First Run adapter: it maps the draft (`hooks/useFirstRunDraft`)
 * and the Convex sports list onto the props the redesigned screens in
 * `components/screens/onboarding/` take. The hooks in `hooks/useFirstRunScreens.ts`
 * call these, so the rules are tested without rendering.
 */
import {
  hasDateAnswer,
  hasUnfinishedGear,
  DEFAULT_TRAINING_DAYS,
  normalizeTrainingDays,
  type FirstRunAnswers,
} from './firstRun'
import { STEP_ROUTES } from './firstRunRoutes'
import { getSportSlug } from './intakeUI'
import { positionQuestion } from './positions'
import { boardSpecFor } from './sportBoards'
import { DEFAULT_SPORT, knownSportSlug, type Scheme, type SportSlug } from './sportTokens'
import {
  BODYWEIGHT_SETUP,
  GYM_SETUP,
  HOME_GEAR,
  presetOf,
  type EquipmentPreset,
  type EquipmentSetup,
} from './trainingEquipment'

/** The First Run is always game night: the dark scheme, whatever the phone's theme. */
export const FIRST_RUN_SCHEME: Scheme = 'chalkboard'

/** A row of `api.sports.list`, as far as the First Run needs it. */
export interface SeededSport {
  _id: string
  name: string
  /** This backend has the workouts for the sport's positions. Older ones leave it out. */
  asksPosition?: boolean
}

/** The slug of the sport the draft holds, or null when none is chosen (or it isn't seeded). */
export function draftSportSlug(
  sports: readonly SeededSport[] | undefined,
  sportId: string | undefined
): SportSlug | null {
  if (!sports || !sportId) return null
  const sport = sports.find((s) => s._id === sportId)
  return knownSportSlug(sport?.name)
}

/** Whether the First Run asks what this athlete plays: the backend can train it, and this app can draw it. */
export function asksPosition(
  sports: readonly SeededSport[] | undefined,
  sport: SportSlug
): boolean {
  const row = sports?.find((s) => knownSportSlug(s.name) === sport)
  return !!row?.asksPosition && positionQuestion(sport) !== null
}

/** The sports both this app can draw and this deployment can save, so no tile ignores its tap. */
export function availableSportSlugs(sports: readonly SeededSport[] | undefined): SportSlug[] {
  const slugs = (sports ?? []).map((s) => knownSportSlug(s.name))
  return [...new Set(slugs.filter((slug) => slug !== null))]
}

/**
 * The Convex id for a tapped slug, or null when that sport isn't seeded in this deployment.
 * The sport's own row comes before one with a name it had before.
 */
export function sportIdForSlug(
  sports: readonly SeededSport[] | undefined,
  slug: SportSlug
): string | null {
  const row =
    sports?.find((s) => getSportSlug(s.name) === slug) ??
    sports?.find((s) => knownSportSlug(s.name) === slug)
  return row?._id ?? null
}

/**
 * The sport the screens paint with. Before a sport is chosen the picker shows
 * the default as picked, so Continue keeps what the athlete sees.
 */
export function shownSport(chosen: SportSlug | null): SportSlug {
  return chosen ?? DEFAULT_SPORT
}

/** Where an athlete's word for an event isn't the one on the sport's board. */
const MATCH_SPORTS: readonly SportSlug[] = ['tennis', 'badminton', 'cricket']

function eventWord(sport: SportSlug): string {
  if (MATCH_SPORTS.includes(sport)) return 'match'
  const word = boardSpecFor(sport).firstEvent.replace(/^First /, '')
  return word === 'meet' ? 'competition' : word
}

/**
 * The line under "What date are you training for?", in the sport's own word for
 * an event. General Fitness has no event, so it has no line.
 */
export function dateHint(sport: SportSlug): string | undefined {
  if (sport === 'general-fitness') return undefined
  const event = eventWord(sport)
  return `Your next ${event}, a tryout or another big day`
}

/** The days the screens show: the draft's, or Mon/Wed/Fri before the question is answered. */
export function shownTrainingDays(stored: readonly number[] | undefined): number[] {
  return normalizeTrainingDays(stored ?? DEFAULT_TRAINING_DAYS)
}

/** No equipment answer (a draft from before that step), or Some equipment with no gear. */
export function needsEquipment(answers: FirstRunAnswers): boolean {
  return answers.equipmentSetup === undefined || hasUnfinishedGear(answers)
}

/** Where to send an athlete who reaches the reveal with a gap in the answers. */
export function firstUnanswered(
  answers: FirstRunAnswers,
  /** The sport asks for a position (`asksPosition`). */
  positionAsked = false,
  now = new Date()
): (typeof STEP_ROUTES)[keyof typeof STEP_ROUTES] {
  if (!answers.sportId) return STEP_ROUTES.sport
  if (positionAsked && answers.position === undefined) return STEP_ROUTES.position
  if (!hasDateAnswer(answers, now)) return STEP_ROUTES.season
  if (!answers.trainingDays?.length) return STEP_ROUTES.days
  if (needsEquipment(answers)) return STEP_ROUTES.equipment
  return STEP_ROUTES.about
}

/** The Program tab's first-visit params after the plan is saved. */
export function programWelcomeParams(kept: boolean, nextLabel?: string): Record<string, string> {
  if (kept) return { welcome: '1', kept: '1' }
  return nextLabel ? { welcome: '1', next: nextLabel } : { welcome: '1' }
}

// ─── Steps ──────────────────────────────────────────────────────────────────

/** The questions in order. Only some sports ask for a position. */
export const FIRST_RUN_QUESTIONS = [
  'sport',
  'position',
  'season',
  'days',
  'equipment',
  'about',
] as const
export type FirstRunQuestion = (typeof FIRST_RUN_QUESTIONS)[number]

/** Whether a page's name is a question that comes after this one. */
export function comesAfter(page: string, question: FirstRunQuestion): boolean {
  const order: readonly string[] = FIRST_RUN_QUESTIONS
  return order.indexOf(page) > order.indexOf(question)
}

/** The step tile's "2/7". The finish is the last step. */
export function stepCount(
  question: FirstRunQuestion,
  positionAsked: boolean
): { step: number; total: number } {
  const asked = FIRST_RUN_QUESTIONS.filter((q) => q !== 'position' || positionAsked)
  return { step: asked.indexOf(question) + 1, total: asked.length + 1 }
}

// ─── Equipment ──────────────────────────────────────────────────────────────

export const EQUIPMENT_CHOICES: readonly {
  value: EquipmentPreset
  label: string
  hint: string
}[] = [
  { value: 'bodyweight', label: 'Bodyweight', hint: 'No equipment needed' },
  { value: 'home', label: 'Some equipment', hint: 'Choose your gear' },
  { value: 'gym', label: 'Full gym', hint: 'Racks, bars and machines' },
]

export interface EquipmentAnswer {
  preset: EquipmentPreset
  /** Gear ticked under Some equipment, in the catalog's order. Kept under the other choices. */
  gear: string[]
}

/**
 * What the equipment step shows. A draft from before the step existed has
 * only `equipmentSetup` (or nothing, which trained at the gym), so the choice
 * and its gear are read from that.
 */
export function equipmentAnswer(
  answers: Pick<FirstRunAnswers, 'equipmentSetup' | 'equipmentPreset' | 'homeGear'>
): EquipmentAnswer {
  const setup = answers.equipmentSetup ?? GYM_SETUP
  const remembered = answers.homeGear ?? (setup.mode === 'home' ? setup.gear : [])
  return {
    preset: answers.equipmentPreset ?? presetOf(setup),
    gear: HOME_GEAR.filter((item) => remembered.includes(item)),
  }
}

/** The setup `completeIntake` gets for a choice. Gear only counts under Some equipment. */
export function equipmentSetupFor(answer: EquipmentAnswer): EquipmentSetup {
  if (answer.preset === 'gym') return GYM_SETUP
  if (answer.preset === 'bodyweight') return BODYWEIGHT_SETUP
  return { mode: 'home', gear: [...answer.gear] }
}

/** The draft patch for a choice: what is saved, and what the step reads back. */
export function equipmentPatch(
  answer: EquipmentAnswer
): Required<Pick<FirstRunAnswers, 'equipmentSetup' | 'equipmentPreset' | 'homeGear'>> {
  return {
    equipmentSetup: equipmentSetupFor(answer),
    equipmentPreset: answer.preset,
    homeGear: [...answer.gear],
  }
}

/** Some equipment needs at least one thing ticked before Continue. */
export function equipmentReady(answer: EquipmentAnswer): boolean {
  return answer.preset !== 'home' || answer.gear.length > 0
}
