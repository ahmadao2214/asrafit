import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Vertical pitch: 100 m try line to try line, 70 m wide, 10 m in-goal at each
// end, the attacking posts at the top. 1 m = k board units.
const k = 316 / 70
const L = 12
const R = 328
const T = 56
const inGoal = 10 * k
const tryTop = T + inGoal
const tryBot = tryTop + 100 * k
const B = tryBot + inGoal
const cx = 170
const half = tryTop + 50 * k
// The posts are 5.6 m apart, the crossbar 3 m up.
const postW = (5.6 * k) / 2
const barH = 13
const postH = 40

const tints: TintZone[] = [
  { d: `M${L} ${T}H${R}V${tryTop}H${L}Z`, opacity: 0.1 },
  { d: `M${L} ${tryBot}H${R}V${B}H${L}Z`, opacity: 0.08 },
]
// Mowed 10 m stripes, every other band.
for (let i = 0; i < 10; i += 2) {
  const y0 = tryTop + i * 10 * k
  tints.push({ d: `M${L} ${y0}H${R}V${y0 + 10 * k}H${L}Z`, opacity: 0.045 })
}

const lines: FieldLine[] = [
  // Dead-ball lines and touchlines.
  { d: `M${L} ${T}H${R}` },
  { d: `M${R} ${T}V${B}` },
  { d: `M${L} ${T}V${B}` },
  { d: `M${L} ${B}H${R}` },
  { d: `M${L} ${tryBot}H${R}` },
  { d: `M${L} ${half}H${R}` },
  // Halfway mark.
  { d: `M${cx} ${half - 1.5 * k}V${half + 1.5 * k}`, over: 0, ghost: false, amp: 0 },
]
for (const end of [1, -1] as const) {
  const base = end === 1 ? tryTop : tryBot
  const y = (v: number) => base + end * v
  lines.push(
    { d: `M${L} ${y(22 * k)}H${R}` },
    { d: `M${L} ${y(40 * k)}H${R}`, tone: 'dim', ghost: false, dash: [8, 7] },
    { d: `M${L} ${y(5 * k)}H${R}`, tone: 'dim', ghost: false, amp: 0.4, dash: [3, 12] }
  )
}
// The 5 m and 15 m lines in from each touchline, dashed between the 5 m lines.
for (const x of [L + 5 * k, L + 15 * k, R - 15 * k, R - 5 * k]) {
  lines.push({
    d: `M${x} ${tryTop + 5 * k}V${tryBot - 5 * k}`,
    tone: 'dim',
    ghost: false,
    amp: 0.4,
    dash: [4, 16],
  })
}
// The far posts.
lines.push(
  { d: `M${cx - postW} ${tryBot}V${tryBot + postH}`, over: 0, ghost: false, amp: 0.3 },
  { d: `M${cx + postW} ${tryBot}V${tryBot + postH}`, over: 0, ghost: false, amp: 0.3 },
  { d: `M${cx - postW} ${tryBot + barH}H${cx + postW}`, over: 0, ghost: false, amp: 0.3 }
)

// The finish: the top try line and the H posts.
const finishMarks: FieldLine[] = [
  { d: `M${L} ${tryTop}H${R}`, ghost: false },
  { d: `M${cx - postW} ${tryTop}V${tryTop - postH}`, over: 0, ghost: false, amp: 0.3 },
  { d: `M${cx + postW} ${tryTop}V${tryTop - postH}`, over: 0, ghost: false, amp: 0.3 },
  { d: `M${cx - postW} ${tryTop - barH}H${cx + postW}`, over: 0, ghost: false, amp: 0.3 },
]

export const rugbyBoard: SportBoardSpec = {
  sport: 'rugby',
  name: 'Rugby',
  ...SPORT_BOARDS.rugby,
  firstEvent: 'First game',
  seed: 53,
  tints,
  lines,
  finishMarks,
  // A sidestep off the right wing, a carry back across the 22 with an offload, then the line break to the posts.
  route: {
    legs: ['M272 400 Q304 330 254 284', 'M254 284 Q176 324 102 268', 'M102 268 Q70 200 154 156'],
    styles: ['cut', 'dribble', 'cut'],
    ends: ['arrow', 'split', 'arrow'],
  },
  // The conversion: over the bar, between the posts.
  target: { x: cx, y: tryTop - (barH + postH) / 2 },
  shotStop: 4,
  // Keep the dead-ball line, the posts and both touchlines inside stage and paywall frames.
  frameBounds: { x0: L - 4, y0: T - 6, x1: R + 4, y1: 410 },
  ballProp: { name: 'rugby ball', r: 8 },
}
