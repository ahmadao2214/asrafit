/**
 * Building a plan so its last week before the athlete's date is light. The weeks
 * from a start day to the date are shared over the phases, for a new plan and
 * again at every check-in, so starting a phase late shortens what is left and
 * not the light week. The coaching numbers are in peakSettings.ts.
 *
 * The First Run's finish reads `newDatedPlan` too, so it can't show other phases
 * than the ones saved. A plan with no date never comes here.
 */
import type { Doc } from './_generated/dataModel'
import { isoDate } from './athleteClock'
import { PEAK_SETTINGS } from './peakSettings'
import type { ProgramPhase } from './phaseUnlocks'
import { daysToDate } from './targetDate'
import {
  addDays,
  parseDate,
  PHASES,
  trainingSchedule,
  type DaysIntake,
  type DaysProgram,
} from './trainingDays'
import { DEFAULT_WEEKS_PER_PHASE, generateWeekMapping, NUMBER_OF_PHASES } from './weekMapping'
import { longestPhase, phaseWeeks, weeksOf, type WeekPlan } from './weekPlan'

/** Whether a short plan keeps its first phases. Someone we know nothing about is newer. */
export function isNewerAthlete(athlete: {
  ageGroup?: string
  strengthTrainingExperience?: string
}): boolean {
  const { ageGroup, strengthTrainingExperience: strength } = athlete
  return (
    strength === undefined ||
    PEAK_SETTINGS.newerStrengthTraining.includes(strength) ||
    (ageGroup !== undefined && PEAK_SETTINGS.newerAges.includes(ageGroup))
  )
}

/** The athlete's last answer about strength training. A check-in doesn't ask, so its record has none. */
export function strengthAnswer(
  intakes: readonly Pick<Doc<'intake_responses'>, 'strengthTrainingExperience' | 'completedAt'>[]
) {
  return intakes
    .filter((intake) => intake.strengthTrainingExperience !== undefined)
    .reduce<(typeof intakes)[number] | undefined>(
      (a, b) => (!a || b.completedAt >= a.completedAt ? b : a),
      undefined
    )?.strengthTrainingExperience
}

/** The template weeks of a phase of this many weeks. */
const phaseOf = (weeks: number): number[] => [
  ...(PEAK_SETTINGS.shortPhases[weeks] ?? generateWeekMapping(weeks)),
]

/** Weeks shared evenly over as many phases as they have room for. */
function phaseLengths(weeks: number, phasesLeft: number): number[] {
  const { minPhaseWeeks, spareWeeksTo } = PEAK_SETTINGS
  const phases = Math.max(1, Math.min(phasesLeft, Math.floor(weeks / minPhaseWeeks)))
  const spare = weeks % phases
  return Array.from({ length: phases }, (_, i) => {
    const place = spareWeeksTo === 'last' ? phases - 1 - i : i
    return Math.floor(weeks / phases) + (place < spare ? 1 : 0)
  })
}

export interface WeeksToShare {
  /** Whole days from the first day of the plan, or of the next phase, to the date. At least 1. */
  days: number
  /** The first phase there is to train. */
  from: ProgramPhase
  /** Which phases stay when there is no room for all of them. */
  keeps: 'first' | 'last'
  /** The phases still to come as they are saved now, for a date too far off to share out yet. */
  stored?: WeekPlan
}

/** The weeks of each phase from `from` on. Empty for a phase before it, or one left out. */
export function shareWeeks({ days, from, keeps, stored }: WeeksToShare): WeekPlan {
  const { lightWeek, lightWeeksBeforeDate, maxPhaseWeeks } = PEAK_SETTINGS
  const plan: WeekPlan = { GPP: [], SPP: [], SSP: [] }
  const left = PHASES.slice(PHASES.indexOf(from))
  const weeks = Math.floor(days / 7)

  // Too far off for one round of phases: the saved lengths stay, or a first round of
  // several takes its share. The rest is worked out at a later check-in.
  if (weeks > maxPhaseWeeks * left.length) {
    if (stored) {
      for (const phase of left) plan[phase] = [...stored[phase]]
      return plan
    }
    const rounds = Math.ceil(weeks / (maxPhaseWeeks * left.length))
    const lengths = phaseLengths(Math.floor(weeks / rounds), left.length)
    lengths.forEach((length, i) => (plan[left[i]] = phaseOf(length)))
    return plan
  }

  const lengths = weeks === 0 ? [0] : phaseLengths(weeks, left.length)
  const phases = keeps === 'first' ? left.slice(0, lengths.length) : left.slice(-lengths.length)
  lengths.forEach((length, i) => {
    const isLast = i === lengths.length - 1
    const phase = length === 0 ? [] : phaseOf(length)
    plan[phases[i]] = !isLast
      ? phase
      : [
          ...phase.map((week, w) => (w >= length - lightWeeksBeforeDate ? lightWeek : week)),
          // The odd days before the date are a light week that stops early
          ...(days % 7 > 0 ? [lightWeek] : []),
        ]
  })
  return plan
}

/** The first phase of a plan. */
export const firstPhase = (plan: WeekPlan): ProgramPhase =>
  PHASES.find((phase) => plan[phase].length > 0) ?? 'GPP'

/** What a program saves of its weeks. The lengths are for readers from before `weekPlan`. */
export const planFields = (weekPlan: WeekPlan) => {
  const weeks = phaseWeeks({ weekPlan })
  return {
    weekPlan,
    weeksPerPhase: longestPhase({ weekPlan }),
    totalProgramWeeks: weeks.GPP + weeks.SPP + weeks.SSP,
  }
}

const keepsFor = (newer: boolean) =>
  newer ? PEAK_SETTINGS.newerKeeps : PEAK_SETTINGS.experiencedKeeps

/** A new plan for a date. `start` and `targetDate` are local dates, YYYY-MM-DD, in that order. */
export function newDatedPlan(input: {
  start: string
  targetDate: string
  newer: boolean
}): WeekPlan {
  return shareWeeks({
    days: daysToDate(input.start, input.targetDate),
    from: 'GPP',
    keeps: keepsFor(input.newer),
  })
}

/** Every week of the plan is light: the date is under two weeks away. */
export const isLightOnly = (plan: WeekPlan): boolean =>
  PHASES.every((phase) => plan[phase].every((week) => week === PEAK_SETTINGS.lightWeek))

/**
 * Whether a phase of a dated plan is too short to raise the athlete's level. The
 * light week for the odd days before the date isn't a week of the phase.
 */
export function isShortPhase(program: { weekPlan?: WeekPlan }, phase: ProgramPhase): boolean {
  if (!program.weekPlan) return false
  const weeks = program.weekPlan[phase]
  const { lightWeek, minPhaseWeeks } = PEAK_SETTINGS
  const oddDays = weeks.length > 1 && weeks.slice(-2).every((week) => week === lightWeek)
  return weeks.length - (oddDays ? 1 : 0) < minPhaseWeeks
}

/** What a check-in starts. */
export interface NextBlock {
  phase: ProgramPhase
  /** The phases start over: done workouts of the round before no longer count. */
  newRound: boolean
  /** Set for a plan with a date: the first day, and the weeks if they change. */
  dated?: { start: Date; plan?: Partial<ReturnType<typeof planFields>> }
}

const IN_ORDER: Record<ProgramPhase, ProgramPhase> = { GPP: 'SPP', SPP: 'SSP', SSP: 'GPP' }

/**
 * What the check-in after `completed` starts on `today`, the athlete's date. The
 * next phase begins once the last one's days are over, and the weeks from there
 * to the date are shared over the phases left. Weeks already trained stay as
 * they are. Once the date is over, a full plan without one starts.
 *
 * `notBefore` starts `phase` no earlier than that day, when its first week has no
 * room for the workouts moved into it (see clearOfMoves in trainingDaysChange.ts).
 */
export function blockAfterCheckIn(input: {
  program: DaysProgram
  intake: DaysIntake
  completed: ProgramPhase
  repeat?: boolean
  newer: boolean
  today: Date
  notBefore?: { phase: ProgramPhase; day: Date }
}): NextBlock {
  const { program, intake, completed, repeat = false, newer, today, notBefore } = input
  const next: NextBlock = {
    phase: repeat ? completed : IN_ORDER[completed],
    newRound: !repeat && completed === 'SSP',
  }
  const { targetDate } = program
  if (!targetDate) return next

  const schedule = trainingSchedule(program, intake)
  const lastWeek = { phase: completed, week: schedule.weeksIn(completed) }
  const opens = repeat
    ? schedule.weekStart({ phase: completed, week: 1 })
    : addDays(schedule.weekStart(lastWeek), 7)
  const latest = (...dates: (Date | undefined)[]) =>
    new Date(Math.max(...dates.flatMap((date) => date?.getTime() ?? [])))
  const start = latest(today, opens, notBefore?.day)
  const days = daysToDate(isoDate(start), targetDate)

  if (days <= 0) {
    // A plan from before its weeks were shared out goes on as one without a date
    if (!program.weekPlan) return next
    // The full plan doesn't wait for the last week to end, only for the date
    const after = latest(today, notBefore?.day, addDays(parseDate(targetDate), 1))
    if (repeat) return { ...next, dated: { start: after } }
    return {
      phase: 'GPP',
      newRound: true,
      dated: {
        start: after,
        plan: {
          weekPlan: undefined,
          weeksPerPhase: DEFAULT_WEEKS_PER_PHASE,
          totalProgramWeeks: DEFAULT_WEEKS_PER_PHASE * NUMBER_OF_PHASES,
        },
      },
    }
  }

  const stored: WeekPlan = {
    GPP: [...weeksOf(program, 'GPP')],
    SPP: [...weeksOf(program, 'SPP')],
    SSP: [...weeksOf(program, 'SSP')],
  }
  const from = notBefore?.phase ?? next.phase
  const weekPlan = shareWeeks({
    days,
    from,
    // A repeat is of this phase, and so is a start put off by some days
    keeps: repeat || notBefore ? 'first' : keepsFor(newer),
    stored: next.newRound ? undefined : stored,
  })
  if (!next.newRound)
    for (const phase of PHASES.slice(0, PHASES.indexOf(next.phase))) weekPlan[phase] = stored[phase]
  const phase = PHASES.slice(PHASES.indexOf(from)).find((p) => weekPlan[p].length > 0) ?? from
  return { phase, newRound: next.newRound, dated: { start, plan: planFields(weekPlan) } }
}
