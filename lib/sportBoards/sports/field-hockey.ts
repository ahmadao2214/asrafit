import { SPORT_BOARDS } from '../../drawingSlots'
import type { ChalkDot, FieldLine, SportBoardSpec, TintZone } from '../types'

// Vertical pitch, 91.4 × 55 m, the attacking goal and its circle at the top.
// 1 m = k board units.
const k = 316 / 55
const L = 12
const R = 328
const T = 74
const B = T + 91.4 * k
const cx = 170
const half = T + 45.7 * k
const arc = (r: number, x: number, y: number, large = 0, sweep = 0) =>
  `A${r} ${r} 0 ${large} ${sweep} ${x} ${y}`

const gw = (3.66 * k) / 2
const depth = 1.2 * k
// The shooting circle: 14.63 m quarter arcs from each post, joined by a straight.
const D = 14.63 * k
// The dashed outer arc, 5 m beyond the circle.
const D5 = 19.63 * k
const quarter = 22.9 * k

// The D for one end: from the backline, round the post, across, and back to the backline.
const dPath = (base: number, end: 1 | -1, r: number) => {
  const sw = end === 1 ? 0 : 1
  return `M${cx - gw - r} ${base}${arc(r, cx - gw, base + end * r, 0, sw)}H${cx + gw}${arc(r, cx + gw + r, base, 0, sw)}`
}

const tints: TintZone[] = [{ d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.04 }]
for (const end of [1, -1] as const) {
  const base = end === 1 ? T : B
  tints.push({ d: `${dPath(base, end, D)}Z`, opacity: end === 1 ? 0.1 : 0.07 })
}

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  { d: `M${L} ${half}H${R}` },
]
const dots: ChalkDot[] = []
const finishMarks: FieldLine[] = []
for (const end of [1, -1] as const) {
  const base = end === 1 ? T : B
  const y = (v: number) => base + end * v
  lines.push(
    { d: `M${L} ${y(quarter)}H${R}` },
    { d: dPath(base, end, D) },
    { d: dPath(base, end, D5), tone: 'dim', ghost: false, dash: [6, 6] }
  )
  // Penalty-corner marks on the backline, 5 m and 10 m from each post.
  for (const off of [5, 10]) {
    for (const sx of [-1, 1]) {
      const x = cx + sx * (gw + off * k)
      lines.push({ d: `M${x} ${base}V${y(1.6 * k)}`, over: 0, ghost: false, amp: 0 })
    }
  }
  // Long-corner marks on each sideline, 5 m from the backline.
  for (const x of [L, R]) {
    lines.push({
      d: `M${x} ${y(5 * k)}H${x + (x === L ? 1 : -1) * 1.6 * k}`,
      over: 0,
      ghost: false,
      amp: 0,
    })
  }
  dots.push({ x: cx, y: y(6.475 * k), r: 1.6 })
  const goal: FieldLine = {
    d: `M${cx - gw} ${base}V${y(-depth)}H${cx + gw}V${base}`,
    over: 0,
    ghost: false,
    amp: 0.3,
  }
  if (end === 1)
    finishMarks.push(goal, { d: `M${cx - gw} ${base}H${cx + gw}`, over: 0, ghost: false, amp: 0.2 })
  else lines.push(goal)
}
// The net behind the top goal.
for (let i = 1; i < 4; i++) {
  lines.push({
    d: `M${cx - gw + (i * gw) / 2} ${T - depth}V${T}`,
    tone: 'dim',
    amp: 0,
    over: 0,
    ghost: false,
    width: 0.8,
  })
}

export const fieldHockeyBoard: SportBoardSpec = {
  sport: 'field-hockey',
  name: 'Field Hockey',
  ...SPORT_BOARDS['field-hockey'],
  firstEvent: 'First game',
  seed: 41,
  tints,
  lines,
  dots,
  finishMarks,
  // Up the left channel, an Indian dribble across the 23, then a cut into the circle to shoot.
  route: {
    legs: ['M58 404 Q34 330 86 272', 'M86 272 Q168 304 240 252', 'M240 252 Q270 196 198 150'],
    styles: ['cut', 'dribble', 'cut'],
    ends: ['split', 'arrow', 'arrow'],
  },
  target: { x: cx, y: T - 3 },
  shotStop: 2,
  // Keep the goal, the whole circle and both sidelines inside stage and paywall frames.
  frameBounds: { x0: L - 4, y0: T - depth - 6, x1: R + 4, y1: 412 },
  ballProp: { name: 'field hockey ball', r: 5.5 },
}
