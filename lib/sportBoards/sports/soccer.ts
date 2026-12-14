import { SPORT_BOARDS } from '../../drawingSlots'
import type { ChalkDot, FieldLine, SportBoardSpec, TintZone } from '../types'

// Vertical pitch from play-reference.html: the goal and its net at the top.
// 1 m = k board units.
const k = 316 / 68
const L = 12
const R = 328
const T = 78
const B = T + 105 * k
const cx = 170
const half = T + 52.5 * k
const arc = (r: number, x: number, y: number, large = 0, sweep = 0) =>
  `A${r} ${r} 0 ${large} ${sweep} ${x} ${y}`

const tints: TintZone[] = []
for (let i = 0; i < 9; i += 2) {
  const y0 = T + (i * (B - T)) / 9
  tints.push({ d: `M${L} ${y0}H${R}V${y0 + (B - T) / 9}H${L}Z`, opacity: 0.05 })
}

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  { d: `M${L} ${half}H${R}` },
  {
    d: `M${cx - 9.15 * k} ${half}${arc(9.15 * k, cx + 9.15 * k, half, 1, 1)}${arc(9.15 * k, cx - 9.15 * k, half, 1, 1)}`,
  },
]
const dots: ChalkDot[] = [{ x: cx, y: half, r: 1.8 }]
const finishMarks: FieldLine[] = []
const gw = (7.32 * k) / 2
const depth = 14
for (const end of [1, -1] as const) {
  const base = end === 1 ? T : B
  const y = (v: number) => base + end * v
  const sw = end === 1 ? 0 : 1
  const pa = (40.32 * k) / 2
  const pd = 16.5 * k
  const ga = (18.32 * k) / 2
  const gd = 5.5 * k
  const ar = 9.15 * k
  const dx = Math.sqrt(ar * ar - (pd - 11 * k) ** 2)
  lines.push(
    { d: `M${cx - pa} ${base}V${y(pd)}H${cx + pa}V${base}` },
    { d: `M${cx - ga} ${base}V${y(gd)}H${cx + ga}V${base}`, ghost: false },
    { d: `M${cx - dx} ${y(pd)}${arc(ar, cx + dx, y(pd), 0, sw)}`, ghost: false }
  )
  dots.push({ x: cx, y: y(11 * k), r: 1.8 })
  const goal: FieldLine = {
    d: `M${cx - gw} ${base}V${y(-depth)}H${cx + gw}V${base}`,
    over: 0,
    ghost: false,
    amp: 0.3,
  }
  if (end === 1) finishMarks.push(goal)
  else lines.push(goal)
}
// The net behind the top goal.
for (let i = 1; i < 7; i++) {
  lines.push({
    d: `M${cx - gw + (i * gw) / 3.5} ${T - depth}V${T}`,
    tone: 'dim',
    amp: 0,
    over: 0,
    ghost: false,
    width: 0.8,
  })
}
for (const f of [0.33, 0.66]) {
  lines.push({
    d: `M${cx - gw} ${T - depth * f}H${cx + gw}`,
    tone: 'dim',
    amp: 0,
    over: 0,
    ghost: false,
    width: 0.8,
  })
}
for (const [x, yy] of [
  [L, T],
  [R, T],
  [L, B],
  [R, B],
] as const) {
  const r = 1.2 * k
  const sx = x === L ? 1 : -1
  const sy = yy === T ? 1 : -1
  lines.push({
    d: `M${x + sx * r} ${yy}${arc(r, x, yy + sy * r, 0, sx * sy > 0 ? 1 : 0)}`,
    ghost: false,
    over: 0,
  })
}

export const soccerBoard: SportBoardSpec = {
  sport: 'soccer',
  name: 'Soccer',
  ...SPORT_BOARDS.soccer,
  firstEvent: 'First game',
  seed: 11,
  tints,
  lines,
  dots,
  finishMarks,
  route: {
    legs: ['M60 394 Q28 312 80 238', 'M80 238 Q160 312 254 264', 'M254 264 Q302 212 206 178'],
    styles: ['cut', 'dribble', 'cut'],
    ends: ['arrow', 'arrow', 'arrow'],
  },
  target: { x: cx, y: 70 },
  shotStop: 2,
  ballProp: { name: 'soccer ball', r: 7 },
}
