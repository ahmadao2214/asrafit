/**
 * Training Science's personal facts: the athlete's sport category and phase,
 * from `userPrograms.getCurrentProgramState`. The copy moved here from the old
 * `app/(athlete)/training-science/index.tsx`. Pure, so the node Jest project
 * can test it.
 */
import type { PhaseWord } from '../components/screens/record/TrainingScienceScreen'
import { phaseWord } from './sportScreen'

export interface TrainingCategory {
  name: string
  emphasis: string
  description: string
}

/** Keyed by `gppCategoryId`. The number stays off the screen. */
export const TRAINING_CATEGORIES: Record<number, TrainingCategory> = {
  1: {
    name: 'Endurance',
    emphasis: 'Work Capacity & Conditioning',
    description:
      'Your program emphasizes building aerobic capacity and muscular endurance. Higher volume training with shorter rest periods develops the stamina your sport demands.',
  },
  2: {
    name: 'Power',
    emphasis: 'Explosive Movements & Athleticism',
    description:
      'Your program emphasizes explosive power and vertical athleticism. Balanced strength and plyometric training develops the quick, powerful movements your sport requires.',
  },
  3: {
    name: 'Rotational',
    emphasis: 'Core Strength & Rotational Power',
    description:
      'Your program emphasizes rotational core strength and unilateral power. Training develops the torso stability and hip rotation your sport demands.',
  },
  4: {
    name: 'Strength',
    emphasis: 'Maximum Strength & Power',
    description:
      'Your program emphasizes building maximum strength and explosive power. Higher intensity training with longer rest periods develops the raw strength your sport requires.',
  },
}

export function trainingCategory(
  gppCategoryId: number | null | undefined
): TrainingCategory | null {
  if (gppCategoryId === null || gppCategoryId === undefined) return null
  return TRAINING_CATEGORIES[gppCategoryId] ?? null
}

/** The phase word Training Science marks Current, or null with no program. */
export function currentPhaseWord(phase: string | null | undefined): PhaseWord | null {
  return phase ? phaseWord(phase) : null
}
