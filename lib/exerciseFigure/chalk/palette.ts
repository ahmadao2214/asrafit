import { maxChroma, oklchToHex } from '../../oklch'
import { DEFAULT_SPORT, resolveSportSlug, sportTheme, type Scheme } from '../../sportTokens'
import { hexRgb } from '../palette'
import { DEFAULT_SKIN_TONE, skinToneHexes, type SkinTone } from '../skinTone'
import { musclesForExercise, CHALK_MUSCLE_REGIONS } from './muscles'

/** Display-referred sRGB in the shader's Palette order. Skin and kit stay
 * constant across boards. Only the outline changes on white paper. */
export const CHALK_PALETTE_FLOATS = 19 * 4

function pigment(lightness: number, chroma: number, hue: number) {
  return hexRgb(oklchToHex(lightness, Math.min(chroma, maxChroma(lightness, hue)), hue))
}

// Navy sleeveless shirt and shorts, each from shadow to light. The skin pair comes first
// and follows the athlete's chosen tone (`skinTone.ts`; Warm skin B by default).
const kit = [
  pigment(0.475, 0.094, 264),
  pigment(0.512, 0.107, 261),
  pigment(0.215, 0.041, 264),
  pigment(0.302, 0.059, 262),
]
const trim = pigment(0.19, 0.03, 262)
const sole = pigment(0.965, 0.009, 242)

// Working muscle is the chalkboard pen on both boards, so it stands clear of every
// skin tone and the navy kit. The hatch is a step lighter, over dark fabric.
const pen = sportTheme(DEFAULT_SPORT, 'chalkboard').marker
const primary = hexRgb(pen.hex)
const hatch = pigment(0.74, 0.16, pen.h)

export function chalkPalette(
  slug: string,
  sport: string,
  scheme: Scheme,
  skinTone: SkinTone = DEFAULT_SKIN_TONE
): Float32Array {
  const athlete = [...skinToneHexes(skinTone).map(hexRgb), ...kit]
  const { instrumentBackground } = sportTheme(resolveSportSlug(sport), scheme)
  const paper = scheme === 'whiteboard'
  const muscles = musclesForExercise(slug)
  const flags = (names: readonly string[]) =>
    CHALK_MUSCLE_REGIONS.map((name) => Number(names.includes(name)))
  return new Float32Array([
    ...hexRgb(instrumentBackground.hex),
    Number(paper),
    ...primary,
    0,
    ...flags(muscles.primary),
    ...flags(muscles.supporting),
    ...[...athlete, hatch, trim, sole].flatMap((rgb) => [...rgb, 0]),
  ])
}
