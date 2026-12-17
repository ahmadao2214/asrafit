import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Portrait 20 × 44 ft court, the far baseline at the top. Our side is below
// the net; the rally works up from the baseline to the kitchen line and stops
// there, because a volley from inside the kitchen is a fault.
// 1 ft = k board units.
const k = 8.6
const cx = 170
const L = cx - 10 * k
const R = cx + 10 * k
const T = 66
const net = T + 22 * k
const B = T + 44 * k
// The kitchen (the non-volley zone) runs 7 ft either side of the net.
const kitchen = [net - 7 * k, net + 7 * k]
// Net posts stand 1 ft outside the sidelines.
const postL = L - k
const postR = R + k
const corner = 3.4 * k

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  // Kitchen lines, sideline to sideline.
  { d: `M${L} ${kitchen[0]}H${R}` },
  { d: `M${L} ${kitchen[1]}H${R}` },
  // Centre lines split the service courts and stop at the kitchen.
  { d: `M${cx} ${T}V${kitchen[0]}` },
  { d: `M${cx} ${kitchen[1]}V${B}` },
  // The net: a bold tape post to post, the mesh a dim dashed line below.
  { d: `M${postL} ${net}H${postR}`, width: 3, ghost: false, over: 0, amp: 0.35 },
  {
    d: `M${postL} ${net + 4}H${postR}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.2,
    dash: [2, 3],
  },
]

const tints: TintZone[] = [
  { d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.05 },
  // The kitchen either side of the net.
  { d: `M${L} ${kitchen[0]}H${R}V${kitchen[1]}H${L}Z`, opacity: 0.12 },
  // The far deep corner the put-away is aimed at.
  { d: `M${L} ${T}H${L + corner}V${T + corner}H${L}Z`, opacity: 0.1 },
]

// Return from deep, drive across the service courts, hold the kitchen line and put the ball away deep.
export const pickleballBoard: SportBoardSpec = {
  sport: 'pickleball',
  name: 'Pickleball',
  ...SPORT_BOARDS.pickleball,
  firstEvent: 'First game',
  seed: 41,
  tints,
  lines,
  dots: [
    { x: postL, y: net, r: 2.8 },
    { x: postR, y: net, r: 2.8 },
  ],
  // The far baseline corner is the finish.
  finishMarks: [
    {
      d: `M${L + corner} ${T + 3}H${L + 3}V${T + corner}`,
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 3,
    },
  ],
  route: {
    legs: ['M112 412 Q172 418 230 386', 'M230 386 Q196 348 120 356', 'M120 356 Q150 324 200 329'],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  target: { x: L + corner / 2, y: T + corner / 2 },
  shotStop: 6,
  // Keep the far baseline and the near kitchen line inside stage and paywall frames.
  frameBounds: { x0: postL - 6, y0: T - 8, x1: postR + 6, y1: kitchen[1] + 8 },
  ballProp: { name: 'pickleball', r: 6 },
}
