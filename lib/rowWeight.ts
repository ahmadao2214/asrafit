/** What a row says about its weight: the words, and what there is to draw. */
import { fitsPlan } from '../convex/gearFit'
import type { HomeWeights, OwnedWeights, WeightKind } from './homeRack'
import { LOAD_UNIT, rpeLabel, type PrescribedExercise } from './workoutScreens'

export interface RowWeight {
  /** "55 lb × 2", "175 lb", or "RPE 7" where the app has no number. */
  text: string
  spoken: string
  /** What to draw beside it. Only at home, where it is one of theirs. */
  kind?: WeightKind
  lb?: number
  /** The lift wants two of them. */
  isPair: boolean
  /** The weight the lift wants, where theirs is too light for it. */
  plan?: number
}

export type WeightDetail = Pick<
  PrescribedExercise,
  'targetWeight' | 'ownedFit' | 'eachHand' | 'rpeTarget' | 'isBodyweight'
> & { weightKind?: WeightKind }

export const weightText = (lb: number, isPair: boolean) =>
  `${lb} ${LOAD_UNIT}${isPair ? ' × 2' : ''}`

/** Null when the row has nothing to pick up, or nothing is known about it. */
export function rowWeight(detail: WeightDetail | undefined): RowWeight | null {
  if (!detail) return null
  const { targetWeight: lb, ownedFit, rpeTarget } = detail
  const kind = detail.weightKind ?? ownedFit?.gear
  if (!lb) {
    if (detail.isBodyweight || !kind || !rpeTarget) return null
    const text = rpeLabel(rpeTarget)
    return { text, spoken: text, kind, isPair: false }
  }
  const isPair = !!detail.eachHand
  const plan = ownedFit && !fitsPlan(ownedFit.suggested, lb) ? ownedFit.suggested : undefined
  return {
    text: weightText(lb, isPair),
    spoken: [
      `${lb} pounds`,
      isPair && 'two of them',
      plan !== undefined && `the plan wants ${plan}`,
    ]
      .filter(Boolean)
      .join(', '),
    kind,
    lb,
    isPair,
    plan,
  }
}

/** Their weights of the kind a row takes, for its shelf. Null when there is no shelf to show. */
export function shelfFor(
  weight: RowWeight | null,
  owned: HomeWeights | null | undefined
): { kind: WeightKind; lb: number; isPair: boolean; plan?: number; rack: OwnedWeights } | null {
  if (!weight?.kind || !weight.lb) return null
  const { kind, lb, isPair, plan } = weight
  const rack = owned?.[kind]
  return rack ? { kind, lb, isPair, plan, rack } : null
}
