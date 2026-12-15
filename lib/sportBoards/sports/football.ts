import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Vertical high-school gridiron: 120 yd end line to end line, 53⅓ yd wide,
// the top end zone and its goalpost at the top. 1 yd = k board units.
const k = 5
const cx = 170
const halfW = (160 / 3 / 2) * k
const L = cx - halfW
const R = cx + halfW
const T = 56
const B = T + 120 * k
const goalTop = T + 10 * k
const goalBot = B - 10 * k
// High-school hashes sit 53 ft 4 in in from each sideline.
const hash = (160 / 3 / 2 - 160 / 9) * k
// High-school uprights are 23 ft 4 in apart; the crossbar stands just behind the end line.
const postW = ((70 / 3 / 3) * k) / 2
const barY = 10
const postH = 28

const tints: TintZone[] = [
  // End zones read a shade deeper than the field.
  { d: `M${L} ${T}H${R}V${goalTop}H${L}Z`, opacity: 0.1 },
  { d: `M${L} ${goalBot}H${R}V${B}H${L}Z`, opacity: 0.1 },
]
// Mowed 10-yard stripes, every other band.
for (let i = 0; i < 10; i += 2) {
  const y0 = goalTop + i * 10 * k
  tints.push({ d: `M${L} ${y0}H${R}V${y0 + 10 * k}H${L}Z`, opacity: 0.05 })
}

const lines: FieldLine[] = [
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  { d: `M${L} ${goalBot}H${R}` },
]
// Yard lines every five yards between the goal lines; the tens read bolder.
for (let yd = 5; yd < 100; yd += 5) {
  const y = goalTop + yd * k
  lines.push(
    yd % 10 === 0 ? { d: `M${L} ${y}H${R}` } : { d: `M${L} ${y}H${R}`, tone: 'dim', ghost: false }
  )
}
// The hashes, drawn the way a play sheet does: a dashed column, one dash a yard.
for (const x of [cx - hash, cx + hash]) {
  lines.push({
    d: `M${x} ${goalTop + k}V${goalBot - k}`,
    tone: 'dim',
    amp: 0.3,
    over: 0,
    ghost: false,
    dash: [2.4, k - 2.4],
    width: 1.2,
  })
}
// Try marks on the three-yard line.
for (const [y, end] of [
  [goalTop, 1],
  [goalBot, -1],
] as const) {
  lines.push({ d: `M${cx - 3} ${y + end * 3 * k}H${cx + 3}`, amp: 0, over: 0, ghost: false })
}
// The far goalpost, below the bottom end line.
lines.push(
  { d: `M${cx} ${B}V${B + barY}`, over: 0, ghost: false, amp: 0.3 },
  {
    d: `M${cx - postW} ${B + postH}V${B + barY}H${cx + postW}V${B + postH}`,
    over: 0,
    ghost: false,
    amp: 0.3,
  }
)

// The finish: the top goal line and the goalpost (stem, crossbar, uprights).
const finishMarks: FieldLine[] = [
  { d: `M${L} ${goalTop}H${R}`, ghost: false },
  { d: `M${cx} ${T}V${T - barY}`, over: 0, ghost: false, amp: 0.3 },
  {
    d: `M${cx - postW} ${T - postH}V${T - barY}H${cx + postW}V${T - postH}`,
    over: 0,
    ghost: false,
    amp: 0.3,
  },
]

export const footballBoard: SportBoardSpec = {
  sport: 'football',
  name: 'Football',
  ...SPORT_BOARDS.football,
  firstEvent: 'First game',
  seed: 23,
  tints,
  lines,
  finishMarks,
  // A receiver's stem, the slant break across the middle, then yards after the catch.
  route: {
    legs: ['M78 374 Q70 332 82 290', 'M82 290 Q140 282 198 242', 'M198 242 Q258 208 222 158'],
    styles: ['cut', 'cut', 'dribble'],
    ends: ['split', 'screen', 'arrow'],
  },
  // Through the uprights.
  target: { x: cx, y: T - (barY + postH) / 2 - 2 },
  shotStop: 4,
  // Keep the goalpost, the end zone and both sidelines inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: T - postH - 6, x1: R + 6, y1: 386 },
  ballProp: { name: 'football', r: 8 },
}
