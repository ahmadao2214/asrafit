import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Portrait softball field, home plate at the top (the finish sits at the top on
// every board). Same ballpark grammar as baseball, but the softball scale:
// 60 ft basepaths, a 43 ft pitching distance inside an 8 ft pitcher's circle,
// an all-dirt infield, a shorter fence and the double first base.
// 1 ft = s board units.
const s = 1.5
const home = { x: 170, y: 104 }
const d = (60 * s) / Math.SQRT2
const first = { x: home.x - d, y: home.y + d }
const second = { x: home.x, y: home.y + 2 * d }
const third = { x: home.x + d, y: home.y + d }
const rubber = { x: home.x, y: home.y + 43 * s }
const L = 30
const R = 310
const arc = (r: number, x: number, y: number, large = 0, sweep = 0) =>
  `A${r} ${r} 0 ${large} ${sweep} ${x} ${y}`

// Foul lines run 45° from home to the foul poles; the fence is a short, round arc.
const foulT = home.x - L
const foulY = home.y + foulT
const fenceCtrlY = 468
const fenceCenterY = 0.5 * foulY + 0.5 * fenceCtrlY
const trackInset = 12
// The all-dirt skin: a 60 ft arc about the front of the rubber, between the foul lines.
const skinR = 60 * s
const mh = rubber.y - home.y
const skinT = (mh * Math.SQRT2 + Math.sqrt(2 * mh * mh - 4 * (mh * mh - skinR * skinR))) / 2
const skinOff = skinT / Math.SQRT2
const skinL = { x: home.x - skinOff, y: home.y + skinOff }
const skinRt = { x: home.x + skinOff, y: home.y + skinOff }
const circleR = 8 * s

const diamond = `M${home.x} ${home.y}L${first.x} ${first.y}L${second.x} ${second.y}L${third.x} ${third.y}Z`
const skin = `M${home.x} ${home.y}L${skinL.x} ${skinL.y}${arc(skinR, skinRt.x, skinRt.y, 0, 0)}Z`
const outfield = `M${home.x} ${home.y}L${L} ${foulY}Q${home.x} ${fenceCtrlY} ${R} ${foulY}Z`

const tints: TintZone[] = [
  { d: outfield, opacity: 0.05 },
  // No grass inside the bases: the whole infield is one dirt skin.
  { d: skin, opacity: 0.14 },
]

const base = (p: { x: number; y: number }, r = 4) =>
  `M${p.x} ${p.y - r}L${p.x + r} ${p.y}L${p.x} ${p.y + r}L${p.x - r} ${p.y}Z`
// The double (safety) first base sits beside the bag, in foul territory.
const safety = { x: first.x - 4, y: first.y - 4 }

const lines: FieldLine[] = [
  { d: `M${home.x} ${home.y}L${L} ${foulY}` },
  { d: `M${home.x} ${home.y}L${R} ${foulY}` },
  // The fence, pole to pole.
  { d: `M${L} ${foulY}Q${home.x} ${fenceCtrlY} ${R} ${foulY}` },
  // Warning track inside the fence.
  {
    d: `M${L + trackInset} ${foulY - trackInset}Q${home.x} ${fenceCtrlY - trackInset * 2} ${R - trackInset} ${foulY - trackInset}`,
    tone: 'dim',
    ghost: false,
  },
  // Skin edge and basepaths.
  { d: `M${skinL.x} ${skinL.y}${arc(skinR, skinRt.x, skinRt.y, 0, 0)}`, tone: 'dim', ghost: false },
  { d: `M${first.x} ${first.y}L${second.x} ${second.y}L${third.x} ${third.y}`, tone: 'dim' },
  { d: base(first), ghost: false, over: 0, amp: 0.3 },
  { d: base(safety), tone: 'dim', ghost: false, over: 0, amp: 0.2 },
  { d: base(second), ghost: false, over: 0, amp: 0.3 },
  { d: base(third), ghost: false, over: 0, amp: 0.3 },
  // The 8 ft pitcher's circle, flat ground, and the rubber.
  {
    d: `M${rubber.x - circleR} ${rubber.y}${arc(circleR, rubber.x + circleR, rubber.y, 1, 1)}${arc(circleR, rubber.x - circleR, rubber.y, 1, 1)}`,
    ghost: false,
  },
  { d: `M${rubber.x - 3.5} ${rubber.y}H${rubber.x + 3.5}`, ghost: false, over: 0, amp: 0 },
  // The 3 ft running lane up the first-base line.
  {
    d: `M${home.x - (30 * s) / Math.SQRT2 - 3} ${home.y + (30 * s) / Math.SQRT2 - 3}L${first.x - 3} ${first.y - 3}`,
    tone: 'dim',
    ghost: false,
    over: 0,
    amp: 0.3,
  },
  // Batter's boxes.
  { d: `M${home.x - 13} ${home.y - 7}h7v14h-7Z`, tone: 'dim', ghost: false, over: 0 },
  { d: `M${home.x + 6} ${home.y - 7}h7v14h-7Z`, tone: 'dim', ghost: false, over: 0 },
]

export const softballBoard: SportBoardSpec = {
  sport: 'softball',
  name: 'Softball',
  ...SPORT_BOARDS.softball,
  firstEvent: 'First game',
  seed: 23,
  tints,
  lines,
  // Foul poles at both ends of the fence.
  dots: [
    { x: L, y: foulY, r: 2.2 },
    { x: R, y: foulY, r: 2.2 },
  ],
  // Home plate is the active finish.
  finishMarks: [
    {
      d: `M${home.x - 4.5} ${home.y + 2}V${home.y - 1.5}L${home.x} ${home.y - 5.5}L${home.x + 4.5} ${home.y - 1.5}V${home.y + 2}Z`,
      ghost: false,
      over: 0,
      amp: 0.2,
      width: 2,
    },
  ],
  // Rounding the bases from first: 1B → 2B → 3B → home, swung wide of the basepaths.
  route: {
    legs: [
      `M${first.x} ${first.y} Q${first.x + 18} ${second.y - 18} ${second.x} ${second.y}`,
      `M${second.x} ${second.y} Q${third.x - 18} ${second.y - 18} ${third.x} ${third.y}`,
      `M${third.x} ${third.y} Q${third.x - 17} ${home.y + 16} ${home.x + 11} ${home.y + 8}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['arrow', 'arrow', 'arrow'],
  },
  target: { x: home.x, y: home.y },
  shotStop: 2,
  ballRest: { x: home.x - 22, y: home.y - 11 },
  // Keep home plate, both foul poles and the whole fence inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: home.y - 24, x1: R + 6, y1: Math.ceil(fenceCenterY + 10) },
  ballProp: { name: 'softball', r: 7 },
}
