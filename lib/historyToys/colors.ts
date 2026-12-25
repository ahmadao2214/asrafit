import { sportTheme, type Scheme } from '../sportTokens'
import type { Color } from './shape'
import { mix } from './space'

/** A hex colour as three numbers from 0 to 1. */
export const colorOf = (hex: string): Color => {
  const value = parseInt(hex.slice(1), 16)
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
}
const blend = (a: Color, b: Color, t: number): Color => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
]

/** The one accent. A thing painted Ember is the same Ember on both boards, as on the equipment cards. */
export const EMBER = colorOf(sportTheme('general-fitness', 'chalkboard').marker.hex)

// What the gear is made of, the same on both boards: the equipment cards' navy and steel, and
// the few materials that stop looking like themselves in navy.
export const NAVY: Color = [0.13, 0.21, 0.36]
export const INK: Color = [0.07, 0.1, 0.17]
export const IRON: Color = [0.17, 0.2, 0.26]
export const STEEL: Color = [0.7, 0.76, 0.86]
export const CREAM: Color = [0.95, 0.9, 0.81]
export const BLUE: Color = [0.27, 0.41, 0.66]
export const SKY: Color = [0.42, 0.55, 0.77]
export const WOOD: Color = [0.62, 0.45, 0.3]
export const BARK: Color = [0.42, 0.3, 0.21]
export const ASH: Color = [0.84, 0.69, 0.48]
export const SOIL: Color = [0.36, 0.26, 0.2]
export const PINE: Color = [0.85, 0.74, 0.57]

/** The lines round and between things: the words' colour, a little nearer the board. */
export interface LineColors {
  outline: Color
  /** Nets, laces, cobwebs, the floor. */
  thread: Color
}
export function lineColors(scheme: Scheme): LineColors {
  const theme = sportTheme('general-fitness', scheme)
  const board = colorOf(theme.boardSurface.hex)
  const words = colorOf(scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex)
  return scheme === 'chalkboard'
    ? { outline: blend(words, board, 0.08), thread: words }
    : { outline: words, thread: blend(words, board, 0.22) }
}
