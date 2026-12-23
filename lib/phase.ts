import type { Phase } from '../types'

/**
 * The phase codes and what they stand for. On screen the phases read Build,
 * Train, Sharpen (`PHASE_WORDS` in lib/sportScreen.ts) and have no colour; the
 * stored codes stay GPP, SPP, SSP.
 */

export const PHASES: readonly Phase[] = ['GPP', 'SPP', 'SSP'] as const

export const PHASE_NAMES: Record<Phase, string> = {
  GPP: 'General Physical Preparedness',
  SPP: 'Specific Physical Preparedness',
  SSP: 'Sport-Specific Preparedness',
}

/** "GPP: General Physical Preparedness" */
export function phaseTitle(phase: Phase): string {
  return `${phase}: ${PHASE_NAMES[phase]}`
}
