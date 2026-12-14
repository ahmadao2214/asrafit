import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec } from '../types'

// Vertical six-lane oval from play-reference.html: the finish line on the
// home straight, at the top of the right-hand side.
const cx = 170
const top = 166
const bot = 300
const rin = 60
const lane = 7
const n = 6
const rout = rin + lane * n
const arc = (r: number, x: number, y: number, large = 0, sweep = 0) =>
  `A${r} ${r} 0 ${large} ${sweep} ${x} ${y}`
const oval = (r: number) =>
  `M${cx + r} ${bot}V${top}${arc(r, cx - r, top, 0, 0)}V${bot}${arc(r, cx + r, bot, 0, 0)}Z`

const lines: FieldLine[] = []
for (let i = 0; i <= n; i++) {
  const edge = i === 0 || i === n
  lines.push({ d: oval(rin + lane * i), tone: edge ? 'line' : 'dim', ghost: edge, amp: 0.5 })
}
// Staggered start ticks on the back straight.
for (let i = 0; i < n; i++) {
  const x = cx - rin - lane * i - 0.5
  lines.push({ d: `M${x} ${top + 12 + i * 9}H${x - lane + 1}`, tone: 'dim', ghost: false, over: 0 })
}

export const trackSprintsJumpsBoard: SportBoardSpec = {
  sport: 'track-sprints-jumps',
  name: 'Track',
  ...SPORT_BOARDS['track-sprints-jumps'],
  firstEvent: 'First meet',
  seed: 11,
  tints: [{ d: oval(rout) + oval(rin), opacity: 0.16, evenOdd: true }],
  lines,
  labels: [{ text: 'Finish', x: cx + rout + 6, y: top + 4, anchor: 'start' }],
  finishMarks: [{ d: `M${cx + rin} ${top}H${cx + rout}`, ghost: false, over: 1.5, width: 3 }],
  route: {
    legs: ['M92.5 166 V300', 'M92.5 300 A77.5 77.5 0 0 0 247.5 300', 'M247.5 300 V166'],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  runOut: { x: 247.5, y: 148 },
  // Keep the entire oval (top and bottom curves) inside stage and paywall frames.
  frameBounds: { x0: cx - rout - 4, y0: top - rout - 4, x1: cx + rout + 4, y1: bot + rout + 4 },
}
