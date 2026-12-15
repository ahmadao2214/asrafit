import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Portrait 6.1 × 13.4 m doubles court, the far back line at the top. Our side
// is below the net; the rally works from deep court up to the forecourt, then
// smashes deep to the far back corner.
// 1 m = k board units.
const k = 29
const cx = 170
const L = cx - 3.05 * k
const R = cx + 3.05 * k
const sL = L + 0.46 * k
const sR = R - 0.46 * k
const T = 66
const net = T + 6.7 * k
const B = T + 13.4 * k
const short = [net - 1.98 * k, net + 1.98 * k]
const long = [T + 0.76 * k, B - 0.76 * k]
// Target: the far back-left corner, between the back line and the doubles service line.
const zoneW = 1.9 * k

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  // Singles sidelines, inside the side alleys.
  { d: `M${sL} ${T}V${B}` },
  { d: `M${sR} ${T}V${B}` },
  // Short service lines either side of the net.
  { d: `M${L} ${short[0]}H${R}` },
  { d: `M${L} ${short[1]}H${R}` },
  // Doubles long service lines, just inside each back line.
  { d: `M${L} ${long[0]}H${R}`, tone: 'dim' },
  { d: `M${L} ${long[1]}H${R}`, tone: 'dim' },
  // Centre lines from each short service line to the back line.
  { d: `M${cx} ${T}V${short[0]}` },
  { d: `M${cx} ${short[1]}V${B}` },
  // The net: a bold tape between the posts on the doubles sidelines, the mesh dashed below.
  { d: `M${L - 6} ${net}H${R + 6}`, width: 3, ghost: false, over: 0, amp: 0.35 },
  {
    d: `M${L - 6} ${net + 4}H${R + 6}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.2,
    dash: [2, 3],
  },
]

const tints: TintZone[] = [
  { d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.05 },
  // The forecourt either side of the net.
  { d: `M${L} ${short[0]}H${R}V${short[1]}H${L}Z`, opacity: 0.07 },
  // Both side alleys.
  { d: `M${L} ${T}H${sL}V${B}H${L}Z`, opacity: 0.04 },
  { d: `M${sR} ${T}H${R}V${B}H${sR}Z`, opacity: 0.04 },
  { d: `M${L} ${T}H${L + zoneW}V${long[0]}H${L}Z`, opacity: 0.12 },
]

// Deep backcourt rally, chase the drop across the short service line, then smash to the far back corner.
export const badmintonBoard: SportBoardSpec = {
  sport: 'badminton',
  name: 'Badminton',
  ...SPORT_BOARDS.badminton,
  firstEvent: 'First game',
  seed: 31,
  tints,
  lines,
  dots: [
    { x: L - 6, y: net, r: 2.8 },
    { x: R + 6, y: net, r: 2.8 },
  ],
  // The far back corner is the finish: the smash lands between the back line and the service line.
  finishMarks: [
    {
      d: `M${L + 3} ${T + 3}H${L + zoneW - 3}V${long[0] - 3}H${L + 3}Z`,
      ghost: false,
      over: 0,
      amp: 0.25,
      width: 2.4,
    },
  ],
  route: {
    legs: ['M230 398 Q168 402 106 372', 'M106 372 Q166 352 226 310', 'M226 310 Q186 308 156 276'],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  target: { x: L + zoneW / 2, y: (T + long[0]) / 2 },
  shotStop: 6,
  // Keep the far back line and the net with both posts inside stage and paywall frames.
  frameBounds: { x0: L - 14, y0: T - 8, x1: R + 14, y1: net + 12 },
  ballProp: { name: 'shuttlecock', r: 7.5 },
}
