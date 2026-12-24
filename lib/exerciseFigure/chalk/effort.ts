/**
 * When each exercise's muscles work, so the figure can show effort as glow (docs/muscle-glow/SPEC.md).
 *
 * One entry per clip. A clip with no entry stays lit in full, all the time.
 */

/** Glow by loop phase: `[phase, brightness]`, both 0 to 1, phases rising. The loop joins its ends. */
export type GlowCurve = readonly (readonly [phase: number, glow: number])[]

/** A `stretch` glows softer than the rest, stills included. */
export type EffortKind = 'rep' | 'jump' | 'lowering' | 'hold' | 'gait' | 'stretch'

export interface Effort {
  readonly kind: EffortKind
  readonly left: GlowCurve
  /** The athlete's right side, where it differs from the left. The two are never lit together then. */
  readonly right?: GlowCurve
  /** Loops of the clip that the curves last. Default 1. A fast drill builds over several. */
  readonly loops?: number
}

/** Brightness of the athlete's left and right side. */
export type SideGlow = readonly [left: number, right: number]

/**
 * The most a moving glow reaches. The shader draws fully lit muscle one way and fading muscle
 * another, and crossing between them makes the outlines jump (as in `payoffSequence.ts`).
 */
export const MOVING_GLOW_MAX = 0.998
/** Seconds the glow takes from a still frame to the curve when playback starts. */
export const RESUME_SECONDS = 0.5
/** How finely the curves are searched, in seconds and in phase. */
const SEARCH_STEP = 1 / 240

export { EFFORT_BY_CLIP } from './effortByClip'

function at(curve: GlowCurve, phase: number): number {
  if (curve.length === 1) return curve[0][1]
  const p = phase - Math.floor(phase)
  let i = curve.findIndex(([start]) => start > p)
  if (i < 0) i = curve.length
  const [from, a] = curve[(i + curve.length - 1) % curve.length]
  const [to, b] = curve[i % curve.length]
  const span = (to - from + 1) % 1 || 1
  const u = ((p - from + 1) % 1) / span
  return a + (b - a) * u * u * (3 - 2 * u)
}

const steady = ({ left, right }: Effort) => left.length === 1 && (right?.length ?? 1) === 1

/** The glow while the figure moves. `phase` counts loops of the clip, and may pass 1. */
export function movingGlow(effort: Effort, phase: number): SideGlow {
  const round = phase / (effort.loops ?? 1)
  const left = at(effort.left, round)
  const right = effort.right ? at(effort.right, round) : left
  // A steady glow never crosses the line, so it can be lit in full.
  if (steady(effort)) return [left, right]
  return [Math.min(left, MOVING_GLOW_MAX), Math.min(right, MOVING_GLOW_MAX)]
}

/**
 * The glow of a still frame: the working side in full, or as bright as the stretch gets. Between
 * efforts it is the side that lights next, so the glow never has to switch sides as it starts.
 */
export function stillGlow(effort: Effort, phase: number): SideGlow {
  const peak = Math.max(...[...effort.left, ...(effort.right ?? [])].map(([, glow]) => glow))
  const lit = effort.kind === 'stretch' ? peak : 1
  if (!effort.right) return [lit, lit]
  for (let ahead = 0; ahead < (effort.loops ?? 1); ahead += SEARCH_STEP) {
    const [left, right] = movingGlow(effort, phase + ahead)
    if (left !== right) return left > right ? [lit, 0] : [0, lit]
  }
  return [lit, 0]
}

/**
 * The glow over time, for one figure. It eases from a still frame into the curve. If the other
 * side lights next, the still's side is dark by then: the two are never lit together.
 */
export function createGlowClock(effort: Effort, period: number) {
  let held: SideGlow | null = null
  let since = 0
  let ease = RESUME_SECONDS
  return function glow(t: number, still: boolean): SideGlow {
    if (still) {
      held = stillGlow(effort, t / period)
      since = t
      ease = RESUME_SECONDS
      if (effort.right) {
        const other = held[0] ? 1 : 0
        // The other side starts somewhere within the step before the one that finds it lit.
        for (let dt = 0; dt < RESUME_SECONDS + SEARCH_STEP; dt += SEARCH_STEP)
          if (movingGlow(effort, (t + dt) / period)[other] > 0) {
            ease = Math.min(ease, Math.max(0, dt - SEARCH_STEP))
            break
          }
      }
      return held
    }
    const now = movingGlow(effort, t / period)
    if (!held || steady(effort)) return now
    if (!(t >= since) || t - since >= ease) {
      held = null
      return now
    }
    const u = (t - since) / ease
    const mix = (a: number, b: number) => Math.min(a + (b - a) * u, MOVING_GLOW_MAX)
    return [mix(held[0], now[0]), mix(held[1], now[1])]
  }
}
