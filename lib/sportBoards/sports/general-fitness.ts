import { SPORT_BOARDS } from '../../drawingSlots'
import type { ChalkDot, FieldLabel, FieldLine, SportBoardSpec } from '../types'

// A functional training floor: a 25 m sled turf lane hashed every metre and
// marked every 5 m, flanked by subtle rubber-floor training bays kept clear of
// the phase and finish labels. The athlete finishes cleanly AT the 25 m line
// inside the gym floor boundary. 1 m = m board units along the lane.
const L = 16
const R = 324
const T = 64
const B = 386
const cx = 150
const lane = 40
const tL = cx - lane
const tR = cx + lane
const turfT = T + 10
const turfB = B - 8
const y0 = B - 16
const y25 = T + 32
const m = (y0 - y25) / 25
const at = (metres: number) => y0 - metres * m
const rect = (x0: number, y0r: number, x1: number, y1: number) => `M${x0} ${y0r}H${x1}V${y1}H${x0}Z`

const lines: FieldLine[] = [
  // Outer gym floor boundary.
  { d: rect(L, T, R, B), tone: 'dim', ghost: false, amp: 0.4 },
  // 25 m sled turf lane borders.
  { d: `M${tL} ${turfT}V${turfB}`, amp: 0.3, width: 1.8 },
  { d: `M${tR} ${turfT}V${turfB}`, amp: 0.3, width: 1.8 },
]

// Metre hashes on both turf edges; full transverse lines every 5 m (25 m is in finishMarks).
for (let i = 0; i < 25; i++) {
  const y = at(i)
  if (i % 5 === 0) {
    lines.push({
      d: `M${tL} ${y}H${tR}`,
      tone: i === 0 ? 'line' : 'dim',
      ghost: false,
      over: 0,
      amp: 0.2,
    })
  } else {
    lines.push({
      d: `M${tL} ${y}H${tL + 6}`,
      tone: 'dim',
      ghost: false,
      over: 0,
      amp: 0.1,
      width: 1.2,
    })
    lines.push({
      d: `M${tR - 6} ${y}H${tR}`,
      tone: 'dim',
      ghost: false,
      over: 0,
      amp: 0.1,
      width: 1.2,
    })
  }
}

// Subtle flanking training bays pushed to the perimeter so phase/finish labels
// sit in the open corridor (x = 190..268) and never cover bay geometry.
const bayL0 = L + 8
const bayL1 = 76
const bayR0 = 268
const bayR1 = R - 8
const bays = [0, 1, 2].map((i) => ({ y0: T + 18 + i * 98, y1: T + 18 + i * 98 + 82 }))
const dots: ChalkDot[] = []

for (const b of bays) {
  lines.push({
    d: rect(bayL0, b.y0, bayL1, b.y1),
    tone: 'dim',
    ghost: false,
    amp: 0.25,
    width: 1.1,
  })
  lines.push({
    d: rect(bayR0, b.y0, bayR1, b.y1),
    tone: 'dim',
    ghost: false,
    amp: 0.25,
    width: 1.1,
  })
  // Subtle rack crossbar in the left bays.
  lines.push({
    d: `M${bayL0 + 10} ${b.y0 + 20}H${bayL1 - 10}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.15,
    width: 1.1,
  })
  // Subtle kettlebell / dumbbell spots in the right perimeter bays.
  for (const dx of [0.32, 0.68]) {
    dots.push({ x: bayR0 + dx * (bayR1 - bayR0), y: (b.y0 + b.y1) / 2, r: 2.2, tone: 'dim' })
  }
}

const labels: FieldLabel[] = [0, 5, 10, 15, 20, 25].map((i) => ({
  text: `${i}`,
  x: tL - 7,
  y: at(i) + 5,
  anchor: 'end',
}))

export const generalFitnessBoard: SportBoardSpec = {
  sport: 'general-fitness',
  name: 'General Fitness',
  ...SPORT_BOARDS['general-fitness'],
  firstEvent: 'First meet',
  seed: 71,
  tints: [
    { d: rect(L, T, R, B), opacity: 0.05 },
    { d: rect(tL, turfT, tR, turfB), opacity: 0.16 },
    // Subtle finish zone past the 25 m line, inside the turf end.
    { d: rect(tL, turfT, tR, y25), opacity: 0.08 },
  ],
  lines,
  dots,
  labels,
  finishMarks: [{ d: `M${tL} ${y25}H${tR}`, ghost: false, over: 0, amp: 0.2, width: 3.4 }],
  route: {
    // Sled push: drive off 0 m, hold rhythm through mid-turf, finish cleanly at 25 m.
    legs: [
      `M${cx - 10} ${at(0.6)} Q${cx - 14} ${at(4.8)} ${cx - 4} ${at(8.8)}`,
      `M${cx - 4} ${at(8.8)} Q${cx + 12} ${at(12.8)} ${cx + 6} ${at(16.8)}`,
      `M${cx + 6} ${at(16.8)} Q${cx + 1} ${at(20.6)} ${cx} ${at(23.2)}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  // Athlete rests cleanly AT the 25 m turf finish line, well inside the top floor edge.
  runOut: { x: cx, y: y25 },
  // Keep the whole floor, flanking bays and turf lane inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: T - 6, x1: R + 6, y1: B + 6 },
}
