import type { Athlete } from './exerciseFigure/athlete'
import type { Scheme } from './sportTokens'

/**
 * Where each still sits in an exercise's one file: a row for each athlete, and in it the bare skin,
 * to be tinted, then what goes over it on each board. Everyone loads the same file, so on the web
 * the address asked for doesn't tell which athlete is drawn, and that follows the gender.
 */
export type StripLayer = Scheme | 'skin'
export const STRIP_LAYERS: readonly StripLayer[] = ['skin', 'whiteboard', 'chalkboard']
export const STRIP_ATHLETES: readonly Athlete[] = ['standard', 'female']

/** The clear space between stills, as a share of one: scaling must not mix two of them. */
const GAP = 1 / 9

/** The whole file, when one still in it is `size` wide. */
export const stripSize = (size: number) => ({
  width: size * (STRIP_LAYERS.length + GAP * (STRIP_LAYERS.length - 1)),
  height: size * (STRIP_ATHLETES.length + GAP * (STRIP_ATHLETES.length - 1)),
})

/** One still's corner in it. */
export const stripCell = (athlete: Athlete, layer: StripLayer, size: number) => ({
  left: STRIP_LAYERS.indexOf(layer) * size * (1 + GAP),
  top: STRIP_ATHLETES.indexOf(athlete) * size * (1 + GAP),
})
