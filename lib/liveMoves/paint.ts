/** What the props are painted with, sRGB. Things keep their own colours on both boards. */
import { PROP_MATERIAL, type PropPaint } from '../exerciseFigure/chalk/shader'
import type { Vec3 } from './space'

/** On the chalkboard, on the whiteboard. */
const PAINT = {
  ember: [
    [0.9, 0.3, 0.12],
    [0.8, 0.25, 0.07],
  ],
  paper: [
    [0.96, 0.93, 0.85],
    [0.99, 0.97, 0.9],
  ],
  brine: [
    [0.66, 0.78, 0.55],
    [0.7, 0.82, 0.56],
  ],
  pickle: [
    [0.38, 0.52, 0.2],
    [0.35, 0.5, 0.17],
  ],
  pickleDark: [
    [0.25, 0.38, 0.14],
    [0.22, 0.35, 0.11],
  ],
  couch: [
    [0.88, 0.63, 0.2],
    [0.86, 0.58, 0.13],
  ],
  couchDark: [
    [0.68, 0.45, 0.13],
    [0.68, 0.43, 0.09],
  ],
  cushion: [
    [0.96, 0.78, 0.4],
    [0.95, 0.75, 0.34],
  ],
  rust: [
    [0.76, 0.38, 0.19],
    [0.72, 0.34, 0.15],
  ],
  cream: [
    [0.95, 0.88, 0.76],
    [0.97, 0.91, 0.8],
  ],
  tape: [
    [0.9, 0.79, 0.6],
    [0.92, 0.82, 0.64],
  ],
  cocoa: [
    [0.44, 0.28, 0.19],
    [0.42, 0.26, 0.17],
  ],
  kraft: [
    [0.8, 0.6, 0.4],
    [0.8, 0.6, 0.4],
  ],
  kraftDark: [
    [0.6, 0.42, 0.26],
    [0.6, 0.42, 0.26],
  ],
  crust: [
    [0.86, 0.56, 0.24],
    [0.84, 0.53, 0.2],
  ],
  score: [
    [0.97, 0.82, 0.55],
    [0.97, 0.82, 0.55],
  ],
  leaf: [
    [0.36, 0.6, 0.28],
    [0.3, 0.55, 0.22],
  ],
  leafDark: [
    [0.22, 0.43, 0.2],
    [0.18, 0.39, 0.16],
  ],
  stalk: [
    [0.86, 0.92, 0.72],
    [0.84, 0.91, 0.68],
  ],
  orange: [
    [0.98, 0.55, 0.12],
    [0.97, 0.52, 0.08],
  ],
  milk: [
    [0.95, 0.95, 0.94],
    [0.98, 0.98, 0.97],
  ],
  blue: [
    [0.42, 0.58, 0.86],
    [0.3, 0.48, 0.8],
  ],
  dark: [
    [0.17, 0.19, 0.23],
    [0.15, 0.17, 0.2],
  ],
} satisfies Record<string, [Vec3, Vec3]>

type PaintName = keyof typeof PAINT
const NAMES = Object.keys(PAINT) as PaintName[]

/** The material number of each paint. */
export const MATERIAL = Object.fromEntries(
  NAMES.map((name, i) => [name, PROP_MATERIAL + i])
) as Record<PaintName, number>

export const PAINT_COLOURS: PropPaint['colours'] = {
  chalkboard: NAMES.map((name) => PAINT[name][0]),
  whiteboard: NAMES.map((name) => PAINT[name][1]),
}
