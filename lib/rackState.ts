/**
 * What the athlete is doing on the rack, as one value, and `rackNext`: the one function that says
 * what a tap, a slide, a typed weight or leaving does to it and to the weights they own.
 */
import {
  FULL_RULE,
  addWeights,
  countOf,
  isFull,
  rackSlots,
  removeWeights,
  setCount,
  slideTo,
  startSlide,
  typedWeight,
  typedWeightRule,
  type Count,
  type OwnedWeights,
  type RackUnit,
  type Slide,
  type WeightKind,
} from './homeRack'

/** Why the last thing they did wasn't kept: no room, or a weight that can't be one. */
type Refused = 'full' | 'wrong' | null
type Resting = { is: 'resting'; refused: Refused }
/** The other weight, as they typed it. Its unit is the one on the screen when it is added. */
type Typing = { is: 'typing'; text: string; refused: Refused }
/** `after` is where the finger found the rack, and where it is again once the finger lifts. */
type Sliding = { is: 'sliding'; slide: Slide; at: number | null; after: Resting | Typing }

/** How a weight arrives: put down on the shelf, and with chalk when it is the only one. */
export type Landing = 'drop' | 'chalk'

export interface RackState {
  step: Resting | Typing | Sliding
  /** The weights Pair and One apply to. */
  touched: readonly number[]
  landed: { weights: readonly number[]; as: Landing } | null
}

export type RackAction =
  | { do: 'tap'; lb: number }
  | { do: 'slide'; from: number }
  | { do: 'slideTo'; lb: number }
  | { do: 'lift' }
  | { do: 'count'; count: Count }
  /** Opens the field for a weight the rack doesn't have. */
  | { do: 'other' }
  | { do: 'type'; text: string }
  | { do: 'add' }
  /** The field lost focus, and nothing else took it. */
  | { do: 'blur' }
  | { do: 'leave'; by: 'done' | 'back' }

export interface RackResult {
  rack: RackState
  owned: OwnedWeights
  /** Only after `leave`, once nothing they typed would be lost without a word. */
  left?: true
}

const REST: Resting = { is: 'resting', refused: null }

/** A rack opened again starts with every weight they own touched. */
export const openRack = ({ fixed }: OwnedWeights): RackState => ({
  step: REST,
  touched: fixed.map(({ lb }) => lb),
  landed: null,
})

const still = ({ step }: RackState) => (step.is === 'sliding' ? step.after : step)
/** The field stays on the screen under a slide. */
export const typingOn = (rack: RackState): Typing | null => {
  const step = still(rack)
  return step.is === 'typing' ? step : null
}
/** The weights on the shelves. They don't move under a finger. */
export const slotsOn = ({ step }: RackState, owned: OwnedWeights, unit: RackUnit) =>
  step.is === 'sliding' ? step.slide.slots : rackSlots(owned, unit)

const isBlank = (text: string) => text.trim() === ''
/** An empty field closes when they do something else. */
const withoutBlank = (step: Resting | Typing) =>
  step.is === 'typing' && isBlank(step.text) ? REST : step

function whyNot(text: string, unit: RackUnit, owned: OwnedWeights): string | null {
  const lb = typedWeight(text, unit)
  if (lb === null) return typedWeightRule(unit)
  return !countOf(owned, lb) && isFull(owned) ? FULL_RULE : null
}
/** The rule to show, if the last thing they did wasn't kept. */
export function rackRule(rack: RackState, owned: OwnedWeights, unit: RackUnit): string | null {
  const step = still(rack)
  if (step.refused === 'full') return FULL_RULE
  return step.is === 'typing' && step.refused ? whyNot(step.text, unit, owned) : null
}

export function rackNext(
  { rack, owned }: { rack: RackState; owned: OwnedWeights },
  action: RackAction,
  { kind, unit }: { kind: WeightKind; unit: RackUnit }
): RackResult {
  const { step } = rack
  const same: RackResult = { rack, owned }
  const at = (next: RackState['step']): RackResult => ({ rack: { ...rack, step: next }, owned })
  const added = (lb: number, next: Resting | Typing): RackResult => ({
    rack: { step: next, touched: [lb], landed: { weights: [lb], as: 'chalk' } },
    owned: addWeights(owned, [lb], kind),
  })

  switch (action.do) {
    case 'tap': {
      if (step.is === 'sliding') return same
      const after = { ...withoutBlank(step), refused: null }
      if (countOf(owned, action.lb)) {
        return {
          rack: { step: after, touched: [], landed: null },
          owned: removeWeights(owned, [action.lb]),
        }
      }
      return isFull(owned) ? at({ ...after, refused: 'full' }) : added(action.lb, after)
    }
    case 'slide':
      return at({
        is: 'sliding',
        slide: startSlide(owned, slotsOn(rack, owned, unit), action.from),
        at: null,
        after: { ...withoutBlank(still(rack)), refused: null },
      })
    case 'slideTo': {
      if (step.is !== 'sliding' || step.at === action.lb) return same
      const { owned: next, touched, isShort } = slideTo(step.slide, action.lb, kind)
      const after = { ...step.after, refused: isShort ? ('full' as const) : null }
      return {
        rack: {
          step: { ...step, at: action.lb, after },
          touched,
          landed: { weights: touched, as: 'drop' },
        },
        owned: next,
      }
    }
    case 'lift':
      return step.is === 'sliding' ? at(step.after) : same
    case 'count':
      // The slide would write over it at its next weight
      if (step.is === 'sliding') return same
      return {
        rack: { ...rack, step: withoutBlank(step) },
        owned: setCount(owned, rack.touched, action.count),
      }
    case 'other':
      return at({ is: 'typing', text: '', refused: null })
    case 'type': {
      if (step.is !== 'typing') return same
      // Once wrong, the rule goes as soon as the weight is right
      const isStillWrong = step.refused === 'wrong' && whyNot(action.text, unit, owned) !== null
      return at({ is: 'typing', text: action.text, refused: isStillWrong ? 'wrong' : null })
    }
    case 'add': {
      if (step.is !== 'typing') return same
      if (isBlank(step.text)) return at(REST)
      const lb = typedWeight(step.text, unit)
      if (lb === null || whyNot(step.text, unit, owned)) return at({ ...step, refused: 'wrong' })
      return added(lb, REST)
    }
    case 'blur':
      return step.is === 'typing' ? at(withoutBlank(step)) : same
    case 'leave': {
      const typing = typingOn(rack)
      if (!typing || isBlank(typing.text)) return { ...same, left: true }
      const lb = typedWeight(typing.text, unit)
      if (lb !== null && !whyNot(typing.text, unit, owned)) {
        return { ...added(lb, REST), left: true }
      }
      // Back leaves a wrong weight behind, but not before it has said why
      if (action.by === 'back' && typing.refused === 'wrong') return { ...same, left: true }
      return at({ ...typing, refused: 'wrong' })
    }
  }
}
