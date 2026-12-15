import { SPORT_BOARDS } from '../../drawingSlots'
import type { FieldLine, SportBoardSpec, TintZone } from '../types'

// Portrait baseball field, home plate at the top (the finish sits at the top on
// every board). Seen from centre field, first base is on the left.
// Scaled so the full fan — both foul poles and the complete outfield wall —
// sits cleanly inside 0 0 340 700 with nothing chopped off.
const s = 1.2
const home = { x: 170, y: 104 }
const d = (90 * s) / Math.SQRT2
const first = { x: home.x - d, y: home.y + d }
const second = { x: home.x, y: home.y + 2 * d }
const third = { x: home.x + d, y: home.y + d }
const mound = { x: home.x, y: home.y + 60.5 * s }
const L = 16
const R = 324
const arc = (r: number, x: number, y: number, large = 0, sweep = 0) =>
  `A${r} ${r} 0 ${large} ${sweep} ${x} ${y}`

// Foul lines run 45° from home to the left- and right-field foul poles.
const foulT = home.x - L
const foulY = home.y + foulT
// Outfield fence: smooth ballpark curve connecting both foul poles, deepest in centre field.
const fenceCtrlY = 532
const fenceCenterY = 0.5 * foulY + 0.5 * fenceCtrlY
const trackInset = 14
// The skin (infield dirt) edge: 95 ft about the mound, between the foul lines.
const skinR = 95 * s
const mh = mound.y - home.y
const skinT = (mh * Math.SQRT2 + Math.sqrt(2 * mh * mh - 4 * (mh * mh - skinR * skinR))) / 2
const skinOff = skinT / Math.SQRT2
const skinL = { x: home.x - skinOff, y: home.y + skinOff }
const skinRt = { x: home.x + skinOff, y: home.y + skinOff }

const diamond = `M${home.x} ${home.y}L${first.x} ${first.y}L${second.x} ${second.y}L${third.x} ${third.y}Z`
const skin = `M${home.x} ${home.y}L${skinL.x} ${skinL.y}${arc(skinR, skinRt.x, skinRt.y, 0, 0)}Z`
const outfield = `M${home.x} ${home.y}L${L} ${foulY}Q${home.x} ${fenceCtrlY} ${R} ${foulY}Z`

const tints: TintZone[] = [
  { d: outfield, opacity: 0.05 },
  { d: skin + diamond, opacity: 0.1, evenOdd: true },
  { d: diamond, opacity: 0.05 },
]

const base = (p: { x: number; y: number }, r = 4.5) =>
  `M${p.x} ${p.y - r}L${p.x + r} ${p.y}L${p.x} ${p.y + r}L${p.x - r} ${p.y}Z`

const lines: FieldLine[] = [
  { d: `M${home.x} ${home.y}L${L} ${foulY}` },
  { d: `M${home.x} ${home.y}L${R} ${foulY}` },
  // Outfield wall connecting left-field foul pole to right-field foul pole.
  { d: `M${L} ${foulY}Q${home.x} ${fenceCtrlY} ${R} ${foulY}` },
  // Warning track inside the outfield wall.
  {
    d: `M${L + trackInset} ${foulY - trackInset}Q${home.x} ${fenceCtrlY - trackInset * 2} ${R - trackInset} ${foulY - trackInset}`,
    tone: 'dim',
    ghost: false,
  },
  // Infield dirt arc and basepaths.
  { d: `M${skinL.x} ${skinL.y}${arc(skinR, skinRt.x, skinRt.y, 0, 0)}`, tone: 'dim', ghost: false },
  { d: `M${first.x} ${first.y}L${second.x} ${second.y}L${third.x} ${third.y}`, tone: 'dim' },
  { d: base(first), ghost: false, over: 0, amp: 0.3 },
  { d: base(second), ghost: false, over: 0, amp: 0.3 },
  { d: base(third), ghost: false, over: 0, amp: 0.3 },
  // Pitcher's mound and rubber.
  {
    d: `M${mound.x - 11.5} ${mound.y}${arc(11.5, mound.x + 11.5, mound.y, 1, 1)}${arc(11.5, mound.x - 11.5, mound.y, 1, 1)}`,
    ghost: false,
  },
  { d: `M${mound.x - 3.5} ${mound.y}H${mound.x + 3.5}`, ghost: false, over: 0, amp: 0 },
  // Home-plate circle and batter's boxes.
  {
    d: `M${home.x - 17} ${home.y}${arc(17, home.x + 17, home.y, 1, 1)}${arc(17, home.x - 17, home.y, 1, 1)}`,
    tone: 'dim',
    ghost: false,
  },
  { d: `M${home.x - 14} ${home.y - 8}h8v16h-8Z`, tone: 'dim', ghost: false, over: 0 },
  { d: `M${home.x + 6} ${home.y - 8}h8v16h-8Z`, tone: 'dim', ghost: false, over: 0 },
]

export const baseballBoard: SportBoardSpec = {
  sport: 'baseball',
  name: 'Baseball',
  ...SPORT_BOARDS.baseball,
  firstEvent: 'First game',
  seed: 11,
  tints,
  lines,
  // Foul poles at the left and right corners of the outfield wall.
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
  // Rounding the bases from first: 1B → 2B → 3B → home, swung wide of the base paths.
  route: {
    legs: [
      `M${first.x} ${first.y} Q${first.x + 22} ${second.y - 22} ${second.x} ${second.y}`,
      `M${second.x} ${second.y} Q${third.x - 22} ${second.y - 22} ${third.x} ${third.y}`,
      `M${third.x} ${third.y} Q${third.x - 21} ${home.y + 19} ${home.x + 12} ${home.y + 9}`,
    ],
    styles: ['cut', 'cut', 'cut'],
    ends: ['arrow', 'arrow', 'arrow'],
  },
  target: { x: home.x, y: home.y },
  shotStop: 2,
  ballRest: { x: home.x - 23, y: home.y - 11 },
  // Keep home plate, both foul poles, and the full outfield wall inside stage and paywall frames.
  frameBounds: { x0: L - 6, y0: home.y - 24, x1: R + 6, y1: Math.ceil(fenceCenterY + 10) },
  ballProp: { name: 'baseball', r: 6 },
}
