import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Portrait 85 × 200 ft rink with 28 ft rounded corners, the far goal at the top.
// The rush carries the puck over the blue line, cuts across the zone and shoots from the slot.
// 1 ft = k board units.
const k = 3.2
const cx = 170
const L = cx - 42.5 * k
const R = cx + 42.5 * k
const T = 34
const B = T + 200 * k
const cr = 28 * k
const arc = (r: number, x: number, y: number, large = 0, sweep = 0) =>
  `A${r} ${r} 0 ${large} ${sweep} ${x} ${y}`
const red = T + 100 * k
const faceR = 15 * k
const dotR = 2.2

const rink = `M${L + cr} ${T}H${R - cr}${arc(cr, R, T + cr, 0, 1)}V${B - cr}${arc(cr, R - cr, B, 0, 1)}H${L + cr}${arc(cr, L, B - cr, 0, 1)}V${T + cr}${arc(cr, L + cr, T, 0, 1)}Z`

const lines: FieldLine[] = [
  { d: rink, over: 0, amp: 0.5 },
  // Centre red line, broken, and the centre faceoff circle.
  { d: `M${L} ${red}H${R}`, width: 2.4, ghost: false, over: 0, amp: 0.3, dash: [10, 5] },
  {
    d: `M${cx - faceR} ${red}${arc(faceR, cx + faceR, red, 1, 1)}${arc(faceR, cx - faceR, red, 1, 1)}`,
    ghost: false,
  },
  // Referee's crease against the near boards.
  { d: `M${R} ${red - 10 * k}${arc(10 * k, R, red + 10 * k, 0, 0)}`, tone: 'dim', ghost: false },
]
const dots: { x: number; y: number; r: number }[] = [{ x: cx, y: red, r: dotR + 0.6 }]
const tints: TintZone[] = [{ d: rink, opacity: 0.05 }]
const finishMarks: FieldLine[] = []

for (const end of [1, -1] as const) {
  const base = end === 1 ? T : B
  const y = (v: number) => base + end * v
  const sw = end === 1 ? 0 : 1
  // Goal line 11 ft from the end boards, cut where it meets the corner curve.
  const gl = y(11 * k)
  const gx = cr - Math.sqrt(cr * cr - (cr - 11 * k) ** 2)
  lines.push({ d: `M${L + gx} ${gl}H${R - gx}`, ghost: false, over: 0, amp: 0.3 })
  // Blue line.
  lines.push({ d: `M${L} ${y(75 * k)}H${R}`, width: 3.2, over: 0, amp: 0.4 })
  // Goal crease, a semicircle out from the goal line.
  const crease = `M${cx - 6 * k} ${gl}${arc(6 * k, cx + 6 * k, gl, 0, sw)}`
  lines.push({ d: crease, ghost: false, over: 0, amp: 0.25 })
  tints.push({ d: `${crease}Z`, opacity: 0.12 })
  // End-zone faceoff circles with their hash marks and dots.
  const fy = y(31 * k)
  for (const fx of [cx - 22 * k, cx + 22 * k]) {
    lines.push({
      d: `M${fx - faceR} ${fy}${arc(faceR, fx + faceR, fy, 1, 1)}${arc(faceR, fx - faceR, fy, 1, 1)}`,
      ghost: false,
    })
    const hy = 2.9 * k
    const hx = Math.sqrt(faceR * faceR - hy * hy)
    for (const s of [-1, 1]) {
      lines.push({
        d: `M${fx + s * hx} ${fy - hy}h${s * 2 * k}`,
        tone: 'dim',
        ghost: false,
        over: 0,
        amp: 0.15,
      })
      lines.push({
        d: `M${fx + s * hx} ${fy + hy}h${s * 2 * k}`,
        tone: 'dim',
        ghost: false,
        over: 0,
        amp: 0.15,
      })
    }
    dots.push({ x: fx, y: fy, r: dotR })
    // Neutral-zone dots, 5 ft outside the blue line.
    dots.push({ x: fx, y: y(80 * k), r: dotR })
  }
  // The goal: 6 ft mouth on the goal line, the net bulging back toward the boards.
  const gw = 3 * k
  const gd = 3.4 * k
  const goal: FieldLine = {
    d: `M${cx - gw} ${gl}V${gl - end * (gd - 3)}Q${cx - gw} ${gl - end * gd} ${cx - gw + 4} ${gl - end * gd}H${cx + gw - 4}Q${cx + gw} ${gl - end * gd} ${cx + gw} ${gl - end * (gd - 3)}V${gl}`,
    ghost: false,
    over: 0,
    amp: 0.2,
    width: 2.2,
  }
  if (end === 1)
    finishMarks.push(goal, {
      d: `M${cx - gw} ${gl}H${cx + gw}`,
      ghost: false,
      over: 0,
      amp: 0.1,
      width: 3,
    })
  else lines.push({ ...goal, tone: 'dim' })
}

const goalLine = T + 11 * k

export const iceHockeyBoard: SportBoardSpec = {
  sport: 'ice-hockey',
  name: 'Ice Hockey',
  ...SPORT_BOARDS['ice-hockey'],
  firstEvent: 'First game',
  seed: 41,
  tints,
  lines,
  dots,
  finishMarks,
  // Stickhandle up the left wing over the blue line, cut across the top of the circles, drive to the slot.
  route: {
    legs: ['M96 330 Q62 290 104 240', 'M104 240 Q170 256 228 198', 'M228 198 Q240 150 196 128'],
    styles: ['dribble', 'cut', 'cut'],
    ends: ['arrow', 'arrow', 'arrow'],
  },
  target: { x: cx, y: goalLine - 4 },
  shotStop: 6,
  ballRest: { x: cx + 5, y: goalLine - 6 },
  // Keep the rounded end boards, goal and top blue line inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: T - 6, x1: R + 6, y1: T + 75 * k + 12 },
  ballProp: { name: 'puck', r: 6 },
}
