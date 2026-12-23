import { chalkPalette } from '../../exerciseFigure/chalk/palette'
import { SUPPORTING_TINT } from '../../exerciseFigure/chalk/payoffSequence'
import { SKIN_TONES } from '../../exerciseFigure/skinTone'

/**
 * Counts flashes the way WCAG 2.3.1 does, for anything that fades the muscle marker over the
 * athlete. The marker fades over the shorts, the jersey and every skin tone, on both boards, and the
 * core's weaker tint over the jersey.
 */
export interface GlowAt {
  at: number
  glow: number
}
export interface Surface {
  marker: Float32Array
  under: Float32Array
  /** How much of the marker shows at full glow. */
  share: number
}

/** Offsets in the chalk palette (`chalkPalette`): the skin, its shadow, the jersey and the shorts. */
const UNDER = [40, 44, 48, 52, 56, 60]
const JERSEY = [48, 52]

export const flashSurfaces = (): Surface[] =>
  (['chalkboard', 'whiteboard'] as const).flatMap((scheme) =>
    SKIN_TONES.flatMap((tone) => {
      const palette = chalkPalette('', 'basketball', scheme, tone)
      const over = (share: number) => (at: number) => ({
        marker: palette.slice(4, 7),
        under: palette.slice(at, at + 3),
        share,
      })
      return [...UNDER.map(over(1)), ...JERSEY.map(over(SUPPORTING_TINT))]
    })
  )

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/** The most flashes in any one second: each is a pair of opposing changes. */
function inOneSecond(flips: readonly number[]): number {
  let most = 0
  for (let i = 0, j = 0; i < flips.length; i++) {
    while (j < flips.length && flips[j] - flips[i] <= 1) j++
    most = Math.max(most, j - i)
  }
  return most / 2
}

/** When a value turns, counting only turns of a step that `counts`. */
function turns<T>(
  samples: readonly GlowAt[],
  read: (glow: number) => T,
  level: (value: T) => number,
  counts: (change: number, from: T, to: T) => boolean
): number[] {
  const flips: number[] = []
  let dir = 0
  let end = read(samples[0].glow)
  let endAt = samples[0].at
  let lastGlow = samples[0].glow
  let now = end
  for (const { at, glow } of samples) {
    if (glow !== lastGlow) now = read(glow)
    lastGlow = glow
    const change = level(now) - level(end)
    if (dir && change * dir >= 0) {
      end = now
      endAt = at
    } else if (counts(Math.abs(change), end, now)) {
      flips.push(dir ? endAt : at)
      dir = Math.sign(change)
      end = now
      endAt = at
    }
  }
  return flips
}

/** Flashes in one shared second, for a figure whose left and right may light in turn. */
const bothSides = (
  samples: readonly GlowAt[],
  otherSide: readonly GlowAt[] = [],
  flips: (side: readonly GlowAt[]) => number[]
) =>
  inOneSecond(
    [samples, otherSide].flatMap((side) => (side.length ? flips(side) : [])).sort((a, b) => a - b)
  )

const linearAt =
  ({ marker, under, share }: Surface) =>
  (glow: number) =>
    [0, 1, 2].map((i) => toLinear(under[i] * (1 - glow * share) + marker[i] * glow * share))

/** General flashes: the luminance moves by at least 0.10. */
export const generalFlashes = (
  samples: readonly GlowAt[],
  surface: Surface,
  otherSide?: readonly GlowAt[]
): number => {
  const at = linearAt(surface)
  return bothSides(samples, otherSide, (side) =>
    turns(
      side,
      (glow) => {
        const [r, g, b] = at(glow)
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      },
      (v) => v,
      (change) => change >= 0.1
    )
  )
}

/** Red flashes: (R - G - B) x 320 moves by more than 20, to or from a colour at least 80% red. */
export const redFlashes = (
  samples: readonly GlowAt[],
  surface: Surface,
  otherSide?: readonly GlowAt[]
): number => {
  const at = linearAt(surface)
  return bothSides(samples, otherSide, (side) =>
    turns(
      side,
      (glow) => {
        const [r, g, b] = at(glow)
        return { level: Math.max(0, r - g - b) * 320, red: r / (r + g + b) >= 0.8 }
      },
      (v) => v.level,
      (change, from, to) => change > 20 && (from.red || to.red)
    )
  )
}
