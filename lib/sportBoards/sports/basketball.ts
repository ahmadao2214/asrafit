import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Vertical court from play-reference.html: hoop and backboard at the top.
// 1 ft = k board units.
const k = 6.32
const L = 12
const R = 328
const T = 64
const B = T + 94 * k
const cx = 170
const keyW = (16 * k) / 2
const keyD = 19 * k
const r3 = 23.75 * k
const arc = (r: number, x: number, y: number, large = 0, sweep = 0) =>
  `A${r} ${r} 0 ${large} ${sweep} ${x} ${y}`

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  { d: `M${L} ${T + 47 * k}H${R}` },
  {
    d: `M${cx - 6 * k} ${T + 47 * k}${arc(6 * k, cx + 6 * k, T + 47 * k, 1, 1)}${arc(6 * k, cx - 6 * k, T + 47 * k, 1, 1)}`,
  },
]
const finishMarks: FieldLine[] = []
for (const end of [1, -1] as const) {
  const base = end === 1 ? T : B
  const y = (v: number) => base + end * v
  const ry = y(5.25 * k)
  const sw = end === 1 ? 0 : 1
  const cornerX = 3 * k
  const dy = Math.sqrt(r3 * r3 - (cx - L - cornerX) ** 2)
  lines.push(
    { d: `M${cx - keyW} ${base}V${y(keyD)}H${cx + keyW}V${base}` },
    { d: `M${cx - 6 * k} ${y(keyD)}${arc(6 * k, cx + 6 * k, y(keyD), 0, sw)}` },
    // The far half of the free-throw circle is dashed.
    {
      d: `M${cx - 6 * k} ${y(keyD)}${arc(6 * k, cx + 6 * k, y(keyD), 0, 1 - sw)}`,
      tone: 'dim',
      ghost: false,
      dash: [5, 5],
    },
    {
      d: `M${L + cornerX} ${base}V${ry + end * dy}${arc(r3, R - cornerX, ry + end * dy, 0, sw)}V${base}`,
    },
    { d: `M${cx - 4 * k} ${ry}${arc(4 * k, cx + 4 * k, ry, 0, sw)}`, ghost: false },
    // Backboard.
    { d: `M${cx - 3 * k} ${y(4 * k)}H${cx + 3 * k}`, over: 0, ghost: false }
  )
  const rim: FieldLine = {
    d: `M${cx - 6} ${ry}${arc(6, cx + 6, ry, 1, 1)}${arc(6, cx - 6, ry, 1, 1)}`,
    amp: 0.25,
    ghost: false,
  }
  if (end === 1) finishMarks.push(rim)
  else lines.push(rim)
}

const tints: TintZone[] = [
  { d: `M${L} ${T}H${R}V${B}H${L}Z`, opacity: 0.04 },
  { d: `M${cx - keyW} ${T}h${keyW * 2}v${keyD}h${-keyW * 2}Z`, opacity: 0.08 },
  { d: `M${cx - keyW} ${B - keyD}h${keyW * 2}v${keyD}h${-keyW * 2}Z`, opacity: 0.08 },
]

export const basketballBoard: SportBoardSpec = {
  sport: 'basketball',
  name: 'Basketball',
  ...SPORT_BOARDS.basketball,
  firstEvent: 'First game',
  seed: 11,
  tints,
  lines,
  finishMarks,
  route: {
    legs: ['M58 394 Q26 316 66 232', 'M66 232 Q150 318 254 268', 'M254 268 Q302 214 214 172'],
    styles: ['cut', 'dribble', 'cut'],
    ends: ['screen', 'arrow', 'arrow'],
  },
  target: { x: cx, y: T + 5.25 * k },
  shotStop: 9,
  // Keep the top baseline and backboard inside stage and paywall frames.
  frameBounds: { x0: L - 4, y0: T - 6, x1: R + 4, y1: 404 },
  ballProp: { name: 'basketball', r: 7.5 },
}
