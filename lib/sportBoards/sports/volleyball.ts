import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Portrait 9 × 18 m indoor court, the far end line at the top. Our side is
// below the net; the attack crosses the net into the far back corner.
// 1 m = k board units.
const k = 21
const cx = 170
const L = cx - 4.5 * k
const R = cx + 4.5 * k
const T = 72
const net = T + 9 * k
const B = T + 18 * k
const attack = [net - 3 * k, net + 3 * k]
// The net and its posts stand 1 m outside each sideline.
const postL = L - k
const postR = R + k
// Target zone: the far back-left corner, 3 × 3 m.
const zone = 3 * k

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
]
for (const y of attack) {
  lines.push({ d: `M${L} ${y}H${R}` })
  // The attack line runs on past each sideline as a broken line.
  lines.push({
    d: `M${R + 4} ${y}H${R + 42}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.2,
    dash: [4, 5],
  })
  lines.push({
    d: `M${L - 42} ${y}H${L - 4}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.2,
    dash: [4, 5],
  })
}
// Service-zone ticks behind each end line, in line with the sidelines.
for (const [y0, y1] of [
  [T - 5, T - 15],
  [B + 5, B + 15],
]) {
  lines.push({ d: `M${L} ${y0}V${y1}`, tone: 'dim', ghost: false, over: 0, amp: 0.2 })
  lines.push({ d: `M${R} ${y0}V${y1}`, tone: 'dim', ghost: false, over: 0, amp: 0.2 })
}
// The net: a bold cord from post to post, its mesh a dim dashed line, and the
// two antennas standing on the sidelines.
lines.push(
  { d: `M${postL} ${net}H${postR}`, width: 3.2, ghost: false, over: 0, amp: 0.35 },
  {
    d: `M${postL} ${net + 4}H${postR}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.2,
    dash: [2, 3],
  },
  { d: `M${L} ${net - 9}V${net + 9}`, width: 2.2, ghost: false, over: 0, amp: 0.15 },
  { d: `M${R} ${net - 9}V${net + 9}`, width: 2.2, ghost: false, over: 0, amp: 0.15 }
)

const tints: TintZone[] = [
  { d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.05 },
  // Both front zones, between the attack lines and the net.
  { d: `M${L} ${attack[0]}H${R}V${attack[1]}H${L}Z`, opacity: 0.08 },
  { d: `M${L} ${T}h${zone}v${zone}h${-zone}Z`, opacity: 0.1 },
]

// Three-beat attack: serve-receive pass in the back row, high set across toward the antenna, approach and cross-court spike.
export const volleyballBoard: SportBoardSpec = {
  sport: 'volleyball',
  name: 'Volleyball',
  ...SPORT_BOARDS.volleyball,
  firstEvent: 'First game',
  seed: 23,
  tints,
  lines,
  dots: [
    { x: postL, y: net, r: 3 },
    { x: postR, y: net, r: 3 },
  ],
  // The far back corner is the finish: a chalked target box.
  finishMarks: [
    {
      d: `M${L + 4} ${T + 4}h${zone - 8}v${zone - 8}h${-(zone - 8)}Z`,
      ghost: false,
      over: 0,
      amp: 0.3,
      width: 2.4,
    },
  ],
  route: {
    legs: ['M236 404 Q162 408 90 374', 'M90 374 Q124 342 186 334', 'M186 334 Q236 316 222 277'],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'arrow', 'arrow'],
  },
  target: { x: L + zone / 2, y: T + zone / 2 },
  shotStop: 6,
  // Keep the far end line, its service ticks and the whole net inside stage and paywall frames.
  frameBounds: { x0: postL - 6, y0: T - 18, x1: postR + 6, y1: net + 14 },
  ballProp: { name: 'volleyball', r: 7 },
}
