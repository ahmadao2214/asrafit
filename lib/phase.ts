import type { Phase } from '../types'

/**
 * The phase codes, in order. On screen the phases read Build,
 * Train, Sharpen (`PHASE_WORDS` in lib/sportScreen.ts) and have no colour; the
 * stored codes stay GPP, SPP, SSP.
 */

export const PHASES: readonly Phase[] = ['GPP', 'SPP', 'SSP'] as const
