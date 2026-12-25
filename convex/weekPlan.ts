/**
 * How many weeks each phase has, and which template week (1-4, see
 * weekMapping) each of them trains. Everything that lays a plan out asks here,
 * so phases of different lengths can't be read two ways.
 *
 * A plan without a `weekPlan` gives every phase `weeksPerPhase` weeks and works
 * the template weeks out from that length, as every plan did before the field.
 */
import type { ProgramPhase } from './phaseUnlocks'
import { DEFAULT_WEEKS_PER_PHASE, generateWeekMapping } from './weekMapping'

/** The template week of each week, by phase. An empty phase isn't in the plan. */
export type WeekPlan = Record<ProgramPhase, number[]>
export type PlanWeeks = { weeksPerPhase?: number; weekPlan?: WeekPlan }

const PHASES: readonly ProgramPhase[] = ['GPP', 'SPP', 'SSP']

/** The template week of each week of a phase. Empty for a phase not in the plan. */
export const weeksOf = (plan: PlanWeeks, phase: ProgramPhase): readonly number[] =>
  plan.weekPlan?.[phase] ?? generateWeekMapping(plan.weeksPerPhase ?? DEFAULT_WEEKS_PER_PHASE)

/**
 * The template week of one week of a phase. A week outside the phase reads as
 * its nearest one. Undefined when the phase isn't in the plan.
 */
export function templateWeekAt(
  plan: PlanWeeks,
  { phase, week }: { phase: string; week: number }
): number | undefined {
  const weeks = weeksOf(plan, phase as ProgramPhase)
  return weeks[Math.min(Math.max(1, week), weeks.length) - 1]
}

/** How many weeks of the plan come before a phase. */
export const weeksBefore = (plan: PlanWeeks, phase: ProgramPhase): number =>
  PHASES.slice(0, PHASES.indexOf(phase)).reduce((sum, p) => sum + weeksOf(plan, p).length, 0)

/** The phase that comes after this one in the plan, or its first again after the last. */
export function phaseAfter(plan: PlanWeeks, phase: ProgramPhase): ProgramPhase {
  const from = PHASES.indexOf(phase) + 1
  const inOrder = [...PHASES.slice(from), ...PHASES.slice(0, from)]
  return inOrder.find((p) => weeksOf(plan, p).length > 0) ?? phase
}

/** How many weeks each phase has. */
export const phaseWeeks = (plan: PlanWeeks): Record<ProgramPhase, number> => ({
  GPP: weeksOf(plan, 'GPP').length,
  SPP: weeksOf(plan, 'SPP').length,
  SSP: weeksOf(plan, 'SSP').length,
})

/** The longest phase: the one length that older copies of the app know. */
export const longestPhase = (plan: PlanWeeks): number =>
  Math.max(...PHASES.map((phase) => weeksOf(plan, phase).length))

/**
 * How many phases a number of finished weeks adds up to, over as many rounds
 * as they fill. The plan needs at least one week: with none, a round has no length.
 */
export function phasesIn(plan: PlanWeeks, weeks: number): number {
  const lengths = PHASES.map((phase) => weeksOf(plan, phase).length).filter(Boolean)
  const round = lengths.reduce((sum, length) => sum + length, 0)
  let phases = Math.floor(weeks / round) * lengths.length
  let left = weeks % round
  for (const length of lengths) {
    if (left < length) break
    left -= length
    phases++
  }
  return phases
}
