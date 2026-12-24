/**
 * Training Science's personal facts: the athlete's sport category and phase,
 * from `userPrograms.getCurrentProgramState`. Pure, so it is tested without
 * React Native.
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
    name: 'Rotation',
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
  5: {
    name: 'Speed',
    emphasis: 'Sprinting & Quick Cuts',
    description:
      'Your program emphasizes acceleration and changing direction. Sprint work, single-leg strength and strong hamstrings develop the first steps your position wins with.',
  },
  6: {
    name: 'Defense',
    emphasis: 'Heavy Strength & Stopping Hard',
    description:
      'Your program emphasizes heavy lower-body strength and control when you stop and turn. It develops the base your position needs to hold ground and win contact.',
  },
  7: {
    name: 'Keeper',
    emphasis: 'Side-to-Side Power & Reach',
    description:
      'Your program emphasizes jumping sideways, getting off the ground fast and reaching overhead. It develops the explosive saves and catches your position is judged on.',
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
