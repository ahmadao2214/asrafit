import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Portrait 36 × 78 ft doubles court, the far baseline at the top. Our side is
// below the net; the rally drives deep from the backcourt, crosses the service
// boxes, and closes on the net for a winner to the far corner.
// 1 ft = k board units.
const k = 5.2
const cx = 170
const L = cx - 18 * k
const R = cx + 18 * k
const sL = L + 4.5 * k
const sR = R - 4.5 * k
const T = 66
const net = T + 39 * k
const B = T + 78 * k
const service = [net - 21 * k, net + 21 * k]
// Net posts stand 3 ft outside the doubles sidelines.
const postL = L - 3 * k
const postR = R + 3 * k
const corner = 5 * k

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  // Singles sidelines, inside the doubles alleys.
  { d: `M${sL} ${T}V${B}` },
  { d: `M${sR} ${T}V${B}` },
  // Service lines and the centre service line between them.
  { d: `M${sL} ${service[0]}H${sR}` },
  { d: `M${sL} ${service[1]}H${sR}` },
  { d: `M${cx} ${service[0]}V${service[1]}` },
  // Centre marks on both baselines.
  { d: `M${cx} ${T}V${T + 7}`, ghost: false, over: 0, amp: 0.15 },
  { d: `M${cx} ${B}V${B - 7}`, ghost: false, over: 0, amp: 0.15 },
  // The net: a bold cord post to post, the mesh a dim dashed line, the centre strap.
  { d: `M${postL} ${net}H${postR}`, width: 3, ghost: false, over: 0, amp: 0.35 },
  {
    d: `M${postL} ${net + 4}H${postR}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.2,
    dash: [2, 3],
  },
  { d: `M${cx} ${net - 5}V${net + 6}`, width: 2, ghost: false, over: 0, amp: 0 },
]

const tints: TintZone[] = [
  { d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.05 },
  // The four service boxes.
  { d: `M${sL} ${service[0]}H${sR}V${service[1]}H${sL}Z`, opacity: 0.07 },
  // The far deep corner the volley is aimed at.
  { d: `M${sR - corner} ${T}H${sR}V${T + corner}H${sR - corner}Z`, opacity: 0.1 },
]

// Deep backcourt rally, cross-court approach through the service boxes, close to the net and volley deep.
export const tennisBoard: SportBoardSpec = {
  sport: 'tennis',
  name: 'Tennis',
  ...SPORT_BOARDS.tennis,
  firstEvent: 'First game',
  seed: 29,
  tints,
  lines,
  dots: [
    { x: postL, y: net, r: 2.8 },
    { x: postR, y: net, r: 2.8 },
  ],
  // The far baseline corner of the singles court is the finish.
  finishMarks: [
    {
      d: `M${sR - corner} ${T + 3}H${sR - 3}V${T + corner}`,
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 3,
    },
  ],
  route: {
    legs: ['M102 414 Q176 418 236 378', 'M236 378 Q214 342 114 328', 'M114 328 Q166 318 194 284'],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  target: { x: sR - corner / 2, y: T + corner / 2 },
  shotStop: 6,
  // Keep the far baseline and the whole net, posts included, inside stage and paywall frames.
  frameBounds: { x0: postL - 6, y0: T - 8, x1: postR + 6, y1: net + 12 },
  ballProp: { name: 'tennis ball', r: 5.5 },
}
