import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Portrait 20 × 44 ft court, the far baseline at the top. Our side is below
// the net. It is a doubles play: both partners work up from the baseline to the
// kitchen line and stop there, because a volley from inside the kitchen is a
// fault, then the put-away goes down the middle between the two opponents.
// 1 ft = k board units.
const k = 10.2
const cx = 170
const L = cx - 10 * k
const R = cx + 10 * k
const T = 48
const net = T + 22 * k
const B = T + 44 * k
// The kitchen (the non-volley zone) runs 7 ft either side of the net.
const kitchen = [net - 7 * k, net + 7 * k]
// Net posts stand 1 ft outside the sidelines.
const postL = L - k
const postR = R + k
// Where a player stands to hold the kitchen line: toes just behind it.
const line = kitchen[1] + 13
// Our partner's lane and the opponents' spots, mid-way across each half.
const lane = L + 5 * k
const far = kitchen[0] - 13

const chalk = { ghost: false, over: 0 } as const
const cross = (x: number, y: number, s = 7): FieldLine[] => [
  { d: `M${x - s} ${y - s}L${x + s} ${y + s}`, ...chalk, amp: 0.3, width: 2.2 },
  { d: `M${x + s} ${y - s}L${x - s} ${y + s}`, ...chalk, amp: 0.3, width: 2.2 },
]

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
  // The two opponents, already up at their kitchen line.
  ...cross(lane, far),
  ...cross(R - 5 * k, far),
  // Our partner starts at the baseline and comes up to the line beside us.
  {
    d: `M${lane - 7} ${B - 16}a7 7 0 1 0 14 0a7 7 0 1 0 -14 0`,
    ...chalk,
    amp: 0.25,
    width: 2.2,
  },
  { d: `M${lane} ${B - 28}V${line + 12}`, tone: 'dim', ...chalk, amp: 0.3, dash: [5, 5] },
  {
    d: `M${lane - 6} ${line + 20}L${lane} ${line + 10}L${lane + 6} ${line + 20}`,
    tone: 'dim',
    ...chalk,
    amp: 0.2,
  },
]

const tints: TintZone[] = [
  { d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.05 },
  // The kitchen either side of the net.
  { d: `M${L} ${kitchen[0]}H${R}V${kitchen[1]}H${L}Z`, opacity: 0.12 },
]

// Cover the baseline, climb the sideline, close to the middle at the kitchen line, then put the ball away
// down the middle.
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
  // The finish is the gap between the two opponents.
  finishMarks: [
    {
      d: `M${cx - 18} ${kitchen[0] - 56}H${cx + 18}`,
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 3,
    },
  ],
  route: {
    legs: [
      `M${cx + 10} ${B - 10} Q${R + 2} ${B + 4} ${R - 16} ${B - 74}`,
      `M${R - 16} ${B - 74} Q${R - 24} ${B - 112} ${R - 44} ${B - 128}`,
      `M${R - 44} ${B - 128} Q${R - 62} ${line - 2} ${cx + 8} ${line + 2}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  target: { x: cx, y: kitchen[0] - 44 },
  shotStop: 6,
  // Keep the opponents and our whole side of the court inside stage and paywall frames.
  frameBounds: { x0: postL - 6, y0: kitchen[0] - 58, x1: postR + 6, y1: B + 4 },
  ballProp: { name: 'pickleball', r: 6 },
}
