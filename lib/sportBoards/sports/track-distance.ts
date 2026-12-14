import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec } from '../types'

// Vertical 400 m oval for the distance events. The same stadium as the
// sprints board, read the way a distance runner reads it: the curved
// waterfall start, the break line where the field cuts in to lane 1, the
// steeplechase water jump on the inside of the bottom bend, and the 100 m
// split ticks. The finish line is on the home straight, top right.
const cx = 170
const top = 166
const bot = 290
const rin = 58
const lane = 7
const n = 6
const rout = rin + lane * n
const arc = (r: number, x: number, y: number, large = 0, sweep = 0) =>
  `A${r} ${r} 0 ${large} ${sweep} ${x} ${y}`
const oval = (r: number) =>
  `M${cx + r} ${bot}V${top}${arc(r, cx - r, top, 0, 0)}V${bot}${arc(r, cx + r, bot, 0, 0)}Z`
const lane3 = cx + rin + lane * 2.5

const lines: FieldLine[] = []
for (let i = 0; i <= n; i++) {
  const edge = i === 0 || i === n
  lines.push({ d: oval(rin + lane * i), tone: edge ? 'line' : 'dim', ghost: edge, amp: 0.5 })
}
// The break line: a curve across lanes 2–6 at the top of the back straight.
{
  const x0 = cx - rin - lane
  const x1 = cx - rout
  lines.push({
    d: `M${x0} ${top + 30}Q${(x0 + x1) / 2} ${top + 22} ${x1} ${top + 6}`,
    ghost: false,
    over: 0,
    amp: 0.3,
  })
}
// The waterfall start: an arc across every lane, just after the home-straight finish.
{
  const a0 = -Math.PI / 2 + 0.5
  const pt = (r: number, a: number) => ({ x: cx + r * Math.cos(a), y: top + r * Math.sin(a) })
  const p0 = pt(rin, a0)
  const p1 = pt(rout, a0 - 0.18)
  const c = pt((rin + rout) / 2, a0 - 0.02)
  lines.push({
    d: `M${p0.x.toFixed(1)} ${p0.y.toFixed(1)}Q${c.x.toFixed(1)} ${c.y.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`,
    ghost: false,
    over: 0,
    amp: 0.3,
  })
}
// 100 m split ticks on the outer kerb, where each bend meets a straight.
for (const [x, y] of [
  [cx - rout, top],
  [cx - rout, bot],
  [cx + rout, bot],
]) {
  const dir = x < cx ? -1 : 1
  lines.push({ d: `M${x} ${y}H${x + dir * 7}`, ghost: false, over: 0, amp: 0 })
}
// Steeplechase water jump on the inside of the bottom bend, with its barrier
// and the detour lane in and out of the oval.
const pit = { x0: cx - 26, x1: cx + 26, y0: bot + 22, y1: bot + 36 }
lines.push({
  d: `M${pit.x0} ${pit.y0}H${pit.x1}V${pit.y1}H${pit.x0}Z`,
  tone: 'dim',
  ghost: false,
  over: 0,
  amp: 0.3,
})
lines.push({ d: `M${pit.x0} ${pit.y0}H${pit.x1}`, ghost: false, over: 0, amp: 0.2, width: 2.4 })
lines.push({
  d: `M${cx - rin + 6} ${bot + 8}Q${pit.x0 - 4} ${pit.y0 - 10} ${pit.x0 + 6} ${pit.y0 - 6}`,
  tone: 'dim',
  ghost: false,
  over: 0,
  dash: [3, 4],
})
lines.push({
  d: `M${pit.x1 - 6} ${pit.y0 - 6}Q${pit.x1 + 4} ${pit.y0 - 10} ${cx + rin - 6} ${bot + 8}`,
  tone: 'dim',
  ghost: false,
  over: 0,
  dash: [3, 4],
})

export const trackDistanceBoard: SportBoardSpec = {
  sport: 'track-distance',
  name: 'Track Distance',
  ...SPORT_BOARDS['track-distance'],
  firstEvent: 'First meet',
  seed: 37,
  tints: [
    { d: oval(rout) + oval(rin), opacity: 0.16, evenOdd: true },
    { d: `M${pit.x0} ${pit.y0}H${pit.x1}V${pit.y1}H${pit.x0}Z`, opacity: 0.14 },
  ],
  lines,
  labels: [{ text: 'Finish', x: cx + rout + 6, y: top + 4, anchor: 'start' }],
  finishMarks: [{ d: `M${cx + rin} ${top}H${cx + rout}`, ghost: false, over: 1.5, width: 3 }],
  // From the break line down the back straight in lane 2, tucked into lane 1
  // round the bottom bend, then a kick wide into lane 3 up the home straight.
  route: {
    legs: [
      `M${cx - rin - lane * 1.5} ${top + 20} V${bot}`,
      `M${cx - rin - lane * 1.5} ${bot} ${arc(rin + lane * 1.5, cx + rin + lane * 1.5, bot, 0, 0)}`,
      `M${cx + rin + lane * 1.5} ${bot} Q${cx + rin + lane * 1.5} ${bot - 64} ${lane3} ${bot - 96} V${top + 3}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['split', 'split', 'arrow'],
  },
  runOut: { x: lane3, y: top - 18 },
  // Keep the entire oval (top and bottom bends) and the Finish word inside stage and paywall frames.
  frameBounds: { x0: cx - rout - 4, y0: top - rout - 4, x1: cx + rout + 4, y1: bot + rout + 4 },
}
