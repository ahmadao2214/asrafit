import { maxChroma, oklchToHex } from '../../oklch'
import { resolveSportSlug, sportTheme, type Scheme } from '../../sportTokens'
import { hexRgb } from '../palette'
import { musclesForExercise, CHALK_MUSCLE_REGIONS } from './muscles'

/** Display-referred sRGB in the shader's Palette order. Skin and kit stay
 * constant across boards. Only the outline needs to change on white paper. */
export const CHALK_PALETTE_FLOATS = 19 * 4

function pigment(lightness: number, chroma: number, hue: number) {
  return hexRgb(oklchToHex(lightness, Math.min(chroma, maxChroma(lightness, hue)), hue))
}

// Warm skin (B), navy sleeveless shirt and shorts, each from shadow to light.
const athlete = [
  pigment(0.72, 0.078, 46),
  pigment(0.84, 0.07, 58),
  pigment(0.475, 0.094, 264),
  pigment(0.512, 0.107, 261),
  pigment(0.215, 0.041, 264),
  pigment(0.302, 0.059, 262),
]
const trim = pigment(0.19, 0.03, 262)
const sole = pigment(0.965, 0.009, 242)

export function chalkPalette(slug: string, sport: string, scheme: Scheme): Float32Array {
  const { instrumentBackground, marker } = sportTheme(resolveSportSlug(sport), scheme)
  const paper = scheme === 'whiteboard'
  const muscles = musclesForExercise(slug)
  const flags = (names: readonly string[]) =>
    CHALK_MUSCLE_REGIONS.map((name) => Number(names.includes(name)))
  // Muscle paint follows the sport pen's hue. The hatch sits over dark fabric.
  const primary = pigment(paper ? 0.46 : 0.51, 0.124, marker.h)
  const hatch = pigment(0.785, 0.133, marker.h)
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
