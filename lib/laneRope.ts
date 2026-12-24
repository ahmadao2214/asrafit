'worklet'
// The lane rope of the swimming mark: a line with four floats, over two waves.
// It bobs on its own in the icon, and in the position step it runs out under the
// picked word and carries a wave along it.
import { short } from './motionCurves'

const WAVE = 16
/** The four floats' middles on the mark's grid. */
export const FLOAT_SPOTS = [18, 38, 62, 82]
export const ROPE_Y = 46

/** A line of water from `x0` to `x1`, `phase` along. */
export function waterLine(y: number, x0: number, x1: number, phase = 0, height = 4): string {
  let d = ''
  for (let x = x0; x <= x1; x += 3) {
    d += `${d ? 'L' : 'M'}${short(x)} ${short(y - height * Math.sin(((x - x0) / WAVE) * Math.PI + phase))}`
  }
  return d
}

function bobbing(x: number, phase: number, height: number): number {
  return ROPE_Y - height * Math.sin(((x - 4) / WAVE) * Math.PI * 0.5 + phase)
}

/** The rope with a swell of `height` under it. */
export function ropeLine(phase: number, height: number): string {
  let d = ''
  for (let x = 3; x <= 97; x += 4) d += `${d ? 'L' : 'M'}${x} ${short(bobbing(x, phase, height))}`
  return d
}

/** Its floats, riding the same swell. */
export function ropeFloats(phase: number, height: number): string {
  let d = ''
  for (const x of FLOAT_SPOTS) {
    const y = bobbing(x, phase, height)
    d += `M${x - 6} ${short(y - 9)}H${x + 6}V${short(y + 9)}H${x - 6}Z`
  }
  return d
}
