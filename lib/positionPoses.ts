'worklet'
// How the ball or the icon gets to a picked position, one move for each. `t` runs
// from 0 to 1 and is only ever inside it: at 1 the mark is simply on its name.
// Distances are in points. Everything here runs on the UI thread, hence the
// directive for the whole file. The names and lengths are in positionMoves.ts.
import { FLOAT_SPOTS, ROPE_Y } from './laneRope'
import { arc, bump, easeBoth, easeOut, keyframes, short, span } from './motionCurves'
import type { Pt } from './sportBoards'

interface At {
  x: number
  y: number
}

/** One trip, and the name it ends at. */
export interface Trip {
  from: At
  to: At
  /** The straight way between them: its length, its angle in degrees, and which way it goes. */
  distance: number
  angle: number
  side: 1 | -1
  /** The mark's size. */
  size: number
  /** The picked name's middle, left edge and box, with its type size. */
  name: At & { left: number; width: number; height: number; type: number }
  /** How far a loaded name steps aside, so its plates stay on the screen. */
  aside: number
}

export interface TripPose {
  /** How far along the way, 0 to 1. */
  along?: number
  /** Off the ground, to one side of the line, and plain offsets. */
  up?: number
  aside?: number
  x?: number
  y?: number
  /** Past the end of the line, as a glove gives. */
  push?: number
  /** Its own path, in place of the way between the two. */
  at?: At
  turn?: number
  scaleX?: number
  scaleY?: number
  /** Turns about the ball's long axis. */
  spiral?: number
  /** The icon's own move, this far in. */
  icon?: number
  /** A barbell's plates, this far apart on the mark's grid. */
  apart?: number
}

export interface NamePose {
  x?: number
  y?: number
  turn?: number
  scaleX?: number
  scaleY?: number
  /** Squashed toward its foot, not its middle. */
  low?: boolean
}

/** A lane rope: how far out it is, and the wave on it as shares of the name's width and type. */
export interface RopePose {
  out: number
  at: number
  width: number
  height: number
}

const PI = Math.PI

/** When a bat, a club or a stick meets the ball. */
export const STRIKE = 0.27

// ─── Volleyball ─────────────────────────────────────────────────────────────

export function outsideHit(t: number, trip: Trip): TripPose {
  const hit = 0.62
  const top = 58
  if (t < hit) {
    return {
      along: easeBoth(span(t, 0, hit - 0.08)),
      up: top * easeOut(span(t, 0, hit - 0.1), 2) + 22 * arc(span(t, 0, hit)),
      turn: 300 * trip.side * span(t, 0, hit),
    }
  }
  const squash = bump(t, hit + 0.12, 0.05)
  return {
    up:
      t < hit + 0.11
        ? top * (1 - span(t, hit, hit + 0.11) ** 1.4)
        : 11 * arc(span(t, hit + 0.13, 1)),
    turn: 300 * trip.side + 60 * trip.side * easeOut(span(t, hit, 1), 2),
    scaleX: 1 + 0.26 * squash,
    scaleY: 1 - 0.34 * squash,
  }
}

export function set(t: number, trip: Trip): TripPose {
  const hands = 0.34
  const came = span(t, 0, hands)
  const spun = 120 * trip.side
  if (t < hands) return { along: easeOut(came, 1.6), up: 12 * arc(came), turn: spun * came }
  const p = span(t, hands, 1)
  return {
    up: p < 0.1 ? -5 * arc(p / 0.1) : 74 * arc(span(p, 0.1, 1)),
    turn: spun * (1 - easeBoth(p)),
    scaleY: p < 0.1 ? 1 - 0.16 * arc(p / 0.1) : 1,
  }
}

export function dig(t: number, trip: Trip): TripPose {
  const floor = 0.36
  if (t < floor) {
    const u = t / floor
    return { along: u ** 1.5, up: -13 * u ** 3, turn: 500 * trip.side * t }
  }
  const p = span(t, floor, 1)
  const squash = 1 - span(p, 0, 0.14)
  return {
    up: -13 * (1 - span(p, 0, 0.12)) + 46 * arc(span(p, 0, 0.9)),
    turn: 180 * trip.side * (1 - p),
    scaleX: 1 + 0.22 * squash,
    scaleY: 1 - 0.32 * squash,
  }
}

// ─── Kicked, thrown and hit ─────────────────────────────────────────────────

/** As far as a ball turns over a distance, in whole turns, so it stops as it is drawn. */
function rolled(degrees: number): number {
  return 360 * Math.max(1, Math.round(degrees / 360))
}

export function bendingPass(t: number, { distance, side }: Trip): TripPose {
  const along = easeOut(t, 2.4)
  return {
    along,
    aside: Math.min(44, distance * 0.26) * Math.sin(PI * along),
    turn: side * rolled(distance * 2.6) * along,
  }
}

export function bouncePass(t: number): TripPose {
  const floor = 0.56
  const u = t < floor ? t / floor : (t - floor) / (1 - floor)
  const hit = bump(t, floor, 0.07)
  return {
    along: t,
    up: t < floor ? -30 * u * u : -30 * (1 - u) ** 2,
    turn: -360 * t,
    scaleX: 1 + 0.2 * hit,
    scaleY: 1 - 0.24 * hit,
  }
}

/** Turns the ball so its long axis lies along the throw, whichever end is nearer. */
function noseFirst(angle: number, axis: number): number {
  let turn = angle - axis
  while (turn > 90) turn -= 180
  while (turn < -90) turn += 180
  return turn
}

function spiralThrow(
  t: number,
  trip: Trip,
  axis: number,
  height: number,
  wobble: number
): TripPose {
  const along = easeBoth(t) * 0.3 + t * 0.7
  const held = Math.min(1, t / 0.12) * (1 - span(t, 0.86, 1))
  const near = 1 + 0.35 * arc(along)
  return {
    along,
    up: height * arc(along),
    turn: (noseFirst(trip.angle, axis) + wobble) * held,
    scaleX: near,
    scaleY: near,
  }
}
export function footballSpiral(t: number, trip: Trip): TripPose {
  return { ...spiralThrow(t, trip, -36, 30, 2.5 * Math.sin(t * 30)), spiral: 3 * easeOut(t, 1.3) }
}
export function rugbySpiral(t: number, trip: Trip): TripPose {
  return { ...spiralThrow(t, trip, -30, 26, 2 * Math.sin(t * 26)), spiral: 2 * easeOut(t, 1.3) }
}

/** On a line, with a pop in the glove. */
export function throwOnALine(t: number): TripPose {
  const along = span(t, 0, 0.66)
  const caught = span(t, 0.66, 1)
  const pop = Math.sin(PI * caught) * (1 - caught)
  return {
    along,
    up: 6 * arc(along),
    turn: 720 * along,
    scaleX: 1 + 0.35 * pop,
    scaleY: 1 + 0.35 * pop,
    push: 7 * pop,
  }
}

export function riseball(t: number): TripPose {
  return { along: t, up: -18 * Math.sin(2 * PI * t) * (1 - 0.2 * t), turn: -720 * t }
}

/** Waits for the bat, then goes high and deep. */
export function offTheBat(t: number, { distance }: Trip): TripPose {
  if (t < STRIKE) return { along: 0 }
  const u = span(t, STRIKE, 1)
  const flown = Math.min(1, u / 0.9)
  return {
    along: flown,
    up: (46 + distance * 0.12) * arc(flown) + (u > 0.9 ? 5 * arc((u - 0.9) / 0.1) : 0),
    turn: 1080 * u,
  }
}

/** The stick whacks it along the turf, skipping a little. */
export function alongTheTurf(t: number, { distance, side }: Trip): TripPose {
  if (t < STRIKE) return { along: 0 }
  const along = easeOut(span(t, STRIKE, 1), 2.2)
  return {
    along,
    up: 7 * Math.abs(Math.sin(3 * PI * along)) * (1 - along),
    turn: side * rolled(distance * 2) * along,
  }
}

export function slapShot(t: number): TripPose {
  if (t < STRIKE) return { along: 0 }
  const along = easeOut(span(t, STRIKE, 1))
  return { along, turn: 18 * Math.sin(PI * along) }
}

/** Pitches late, then stays low. */
export function offThePitch(t: number): TripPose {
  const pitch = 0.7
  const u = t < pitch ? t / pitch : (t - pitch) / (1 - pitch)
  return {
    along: t,
    up: t < pitch ? 10 * arc(u) - 24 * u * u : -24 * (1 - u),
    turn: 720 * t,
    scaleY: 1 - 0.2 * bump(t, pitch, 0.06),
  }
}

export function stickToStick(t: number): TripPose {
  return { along: t, up: 50 * arc(t ** 0.66), turn: 360 * t }
}

/** The spin a struck stick shows: wound up, square at the ball, and through. */
export function toolSwing(t: number): { turn: number; opacity: number } {
  return {
    turn: keyframes(
      t,
      [0, 8],
      [STRIKE - 0.07, 52, 'out'],
      [STRIKE, -14, 'in'],
      [STRIKE + 0.13, -60, 'out']
    ),
    opacity: span(t, 0, 0.05) * (1 - span(t, STRIKE + 0.12, STRIKE + 0.26)),
  }
}

// ─── Track and cheerleading ─────────────────────────────────────────────────

/** Low hops one after another, each `[share of the time, height]`. */
function hops(t: number, each: readonly (readonly [number, number])[]): number {
  let start = 0
  for (const [share, height] of each) {
    if (t <= start + share) return height * arc((t - start) / share)
    start += share
  }
  return 0
}

export function sprint(t: number): TripPose {
  const step = (t * 5) % 1
  return {
    along: easeBoth(t) * 0.4 + t * 0.6,
    up: 9 * arc(step),
    turn: -20 * Math.cos(step * 2 * PI) * Math.min(1, arc(t) * 4),
  }
}

export function hopStepJump(t: number): TripPose {
  const up = hops(t, [
    [0.26, 16],
    [0.24, 11],
    [0.5, 46],
  ])
  return {
    along: t,
    up,
    turn: t < 0.5 ? -12 * Math.sin((t / 0.25) * PI) : -24 * Math.sin(((t - 0.5) / 0.5) * 2 * PI),
    scaleY:
      1 - 0.14 * Math.max(0, 1 - up / 2) * Math.min(1, span(t, 0, 0.02), 1 - span(t, 0.98, 1)),
  }
}

export function baseLift(t: number): TripPose {
  const came = keyframes(t, [0, 0], [0.3, 1])
  return {
    along: came,
    icon: span(t, 0.25, 1),
    up: came < 1 ? 18 * arc(came) : t < 0.5 ? -9 * arc(span(t, 0.3, 0.5)) : 0,
  }
}
export function baseName(t: number): NamePose {
  return { y: keyframes(t, [0, 0], [0.34, 0], [0.44, 5, 'out'], [0.62, -24], [0.76, -24], [1, 0]) }
}

export function flyer(t: number, { distance }: Trip): TripPose {
  const flown = span(t, 0, 0.88)
  return {
    along: easeBoth(span(t, 0, 0.8)),
    up: (64 + distance * 0.1) * arc(flown),
    turn: 720 * easeBoth(flown),
    icon: span(t, 0.8, 1),
  }
}
export function flyerName(t: number): NamePose {
  return { y: keyframes(t, [0, 0], [0.86, 0], [0.92, 5, 'out'], [1, 0]) }
}

const TUMBLE = 0.2
/** Up onto the name, then over and over along it. */
export function tumbler(t: number, { from, to, name, size }: Trip): TripPose {
  const top = name.y - name.type * 0.5 - size * 0.34
  if (t < TUMBLE) {
    return {
      at: {
        x: keyframes(t, [0, from.x], [TUMBLE, name.left]),
        y: keyframes(t, [0, from.y], [TUMBLE, top]),
      },
    }
  }
  const p = span(t, TUMBLE, 1)
  return {
    at: {
      x: name.left + (to.x - name.left) * p,
      y: top + (to.y - top) * span(p, 0.76, 1) ** 2,
    },
    up: hops(p, [
      [0.26, 24],
      [0.25, 24],
      [0.25, 24],
      [0.24, 16],
    ]),
    turn: 1080 * p,
  }
}
/** Each letter gives as the pom-poms land on it. `place` is how far along the name it is. */
export function tumblerLetter(t: number, place: number): number {
  const near = Math.max(0, 1 - Math.abs(span(t, TUMBLE, 1) * 1.18 - place) * 9)
  // The first letter waits for them to land on it.
  return 5 * near * span(t, TUMBLE - 0.05, TUMBLE)
}

// ─── Martial arts ───────────────────────────────────────────────────────────

export function punch(t: number): TripPose {
  return {
    along: easeBoth(span(t, 0, 0.28)),
    x: keyframes(t, [0, 0], [0.2, 0], [0.42, 26, 'out'], [0.5, -15, 'in'], [0.6, -13], [0.84, 0]),
    turn: keyframes(t, [0, 0], [0.42, 8, 'out'], [0.5, -3, 'in'], [0.84, 0]),
  }
}
export function punchedName(t: number): NamePose {
  if (t < 0.5) return {}
  return {
    x:
      -22 * easeOut(span(t, 0.5, 0.56)) * (1 - easeBoth(span(t, 0.6, 0.92))) +
      2.5 * Math.sin(t * 90) * (1 - span(t, 0.5, 0.72)),
    turn: -3 * (1 - span(t, 0.5, 0.9)),
    scaleX: 1 - 0.07 * (1 - span(t, 0.5, 0.7)),
  }
}

export function flip(t: number, { name }: Trip): TripPose {
  const under = -name.width * 0.45
  return {
    along: easeBoth(span(t, 0, 0.24)),
    x: keyframes(t, [0, 0], [0.24, 0], [0.36, under], [0.64, under], [0.86, 0]),
    y: keyframes(t, [0, 0], [0.24, 0], [0.36, 34, 'out'], [0.5, 14], [0.64, 30], [0.86, 0]),
    turn: keyframes(t, [0, 0], [0.3, 0], [0.42, 20], [0.64, 20], [0.86, 0]),
  }
}
export function flippedName(t: number): NamePose {
  return {
    y: keyframes(
      t,
      [0, 0],
      [0.34, 0],
      [0.5, -54, 'out'],
      [0.66, 4, 'in'],
      [0.74, -5, 'out'],
      [0.82, 0]
    ),
    turn: -360 * keyframes(t, [0.34, 0], [0.66, 1]),
    scaleY: 1 - 0.22 * bump(t, 0.67, 0.05),
  }
}

export function punchThenFlip(t: number, { name }: Trip): TripPose {
  const under = -name.width * 0.42
  return {
    along: easeBoth(span(t, 0, 0.18)),
    x: keyframes(
      t,
      [0, 0],
      [0.16, 0],
      [0.28, 24, 'out'],
      [0.34, -15, 'in'],
      [0.44, 0],
      [0.54, under],
      [0.74, under],
      [0.92, 0]
    ),
    y: keyframes(t, [0, 0], [0.44, 0], [0.54, 32, 'out'], [0.64, 14], [0.74, 30], [0.92, 0]),
    turn: keyframes(
      t,
      [0, 0],
      [0.28, 8],
      [0.34, -3, 'in'],
      [0.44, 0],
      [0.56, 20],
      [0.74, 20],
      [0.92, 0]
    ),
  }
}
export function punchedThenFlippedName(t: number): NamePose {
  return {
    x: t < 0.34 ? 0 : -20 * easeOut(span(t, 0.34, 0.39)) * (1 - easeBoth(span(t, 0.41, 0.52))),
    y: keyframes(
      t,
      [0, 0],
      [0.53, 0],
      [0.65, -50, 'out'],
      [0.78, 4, 'in'],
      [0.84, -4, 'out'],
      [0.9, 0]
    ),
    turn: -360 * keyframes(t, [0.53, 0], [0.78, 1]),
    scaleY: 1 - 0.2 * bump(t, 0.79, 0.04),
  }
}

// ─── Swimming ───────────────────────────────────────────────────────────────

/** The most a wave lifts the rope, as a share of the name's type. */
export const ROPE_WAVE = 0.42
export function oneLength(t: number): RopePose {
  return {
    out: keyframes(t, [0, 0], [0.2, 1, 'out'], [0.8, 1], [1, 0]),
    at: keyframes(t, [0.16, -0.2], [0.74, 1.25, 'steady']),
    width: 0.17,
    height: ROPE_WAVE * arc(span(t, 0.1, 0.84)) ** 0.35,
  }
}
export function thereAndBack(t: number): RopePose {
  return {
    out: keyframes(t, [0, 0], [0.11, 1, 'out'], [0.89, 1], [1, 0]),
    at:
      t < 0.5
        ? keyframes(t, [0.08, -0.35], [0.49, 1.02])
        : keyframes(t, [0.51, 1.02], [0.9, -0.35]),
    width: 0.3,
    height: 0.3 * arc(span(t, 0.04, 0.94)) ** 0.3,
  }
}

// ─── Weightlifting ──────────────────────────────────────────────────────────

/** How loaded the bar is: 0 as the icon it is at rest, 1 with a plate past each end of the name. */
function load(t: number, on: number, off: number): number {
  return keyframes(t, [0, 0], [on, 1], [off, 1], [1, 0])
}

/** The bar slides out past both ends of the name, so the name is the weight. */
function loadedBar(t: number, trip: Trip, loaded: number, offset: number, lift: number): TripPose {
  const { from, to, name, size, aside } = trip
  const end = t < 0.5 ? from : to
  const scale = 1 + 0.5 * loaded
  return {
    at: {
      x: end.x + (name.x + aside - end.x) * loaded,
      y: end.y + (name.y + offset - end.y) * loaded + lift,
    },
    turn: 12 * loaded,
    scaleX: scale,
    scaleY: scale,
    apart: ((loaded * (name.width / 2 + 4)) / (size * scale)) * 100 - loaded * 20,
  }
}

function overhead(t: number, type: number): number {
  return keyframes(
    t,
    [0, 0],
    [0.18, 6],
    [0.36, -type * 0.55, 'out'],
    [0.44, -type * 0.5],
    [0.5, -type * 0.42],
    [0.62, -type * 1.25, 'out'],
    [0.74, -type * 1.25],
    [0.82, 3, 'in'],
    [0.86, 0]
  )
}
export function floorToOverhead(t: number, trip: Trip): TripPose {
  const { height, type } = trip.name
  return loadedBar(t, trip, load(t, 0.16, 0.84), height * 0.5, overhead(t, type))
}
export function liftedName(t: number, { name, aside }: Trip): NamePose {
  return { x: aside * load(t, 0.16, 0.84), y: overhead(t, name.type) }
}

function squatDepth(t: number): number {
  return keyframes(t, [0, 1], [0.16, 1], [0.4, 0.42], [0.46, 0.42], [0.66, 1.04, 'out'], [0.72, 1])
}
export function squat(t: number, trip: Trip): TripPose {
  const { height, type } = trip.name
  const top = type * 0.1 - height * 0.5
  return loadedBar(t, trip, load(t, 0.18, 0.82), top, height * 0.76 * (1 - squatDepth(t)))
}
export function squattingName(t: number, { aside }: Trip): NamePose {
  return { x: aside * load(t, 0.18, 0.82), scaleY: squatDepth(t), low: true }
}

// ─── Where it all ends up ───────────────────────────────────────────────────

export interface Placed {
  x: number
  y: number
  turn: number
  scaleX: number
  scaleY: number
}

/** The mark's place on the page. On a field, a ball higher up is nearer and drawn larger. */
export function placed(trip: Trip, pose: TripPose, onField: boolean): Placed {
  const { from, to, distance } = trip
  const dx = to.x - from.x
  const dy = to.y - from.y
  const along = (pose.along ?? 1) + (pose.push ?? 0) / distance
  const up = pose.up ?? 0
  const aside = (pose.aside ?? 0) / distance
  const near = onField ? Math.min(1.4, Math.max(0.66, 1 + up * 0.011)) : 1
  const x = pose.at ? pose.at.x : from.x + dx * along - dy * aside + (pose.x ?? 0)
  const y = pose.at ? pose.at.y : from.y + dy * along + dx * aside + (pose.y ?? 0)
  return {
    x,
    y: y - up,
    turn: pose.turn ?? 0,
    scaleX: (pose.scaleX ?? 1) * near,
    scaleY: (pose.scaleY ?? 1) * near,
  }
}

export const nowhere: Trip = {
  from: { x: 0, y: 0 },
  to: { x: 0, y: 0 },
  distance: 1,
  angle: 0,
  side: 1,
  size: 0,
  name: { x: 0, y: 0, left: 0, width: 1, height: 1, type: 1 },
  aside: 0,
}

/** The short way back from a turn, so nothing unwinds through whole circles. */
export function nearestTurn(turn: number): number {
  return turn - 360 * Math.round(turn / 360)
}

export interface RopeShape {
  /** How far down the rope lies. Its paths are drawn from here. */
  y: number
  line: string
  lineWidth: number
  floats: string
  floatWidth: number
}

/** The line's half length on the mark's grid, its height over the middle, and its floats. */
const HALF = 47
const RISE = 50 - ROPE_Y
const FLOATS = 12

/** How far the wave lifts the rope at `x`, and with it a letter of the name. */
export function ropeLift(rope: RopePose, trip: Trip, x: number): number {
  const { left, width, type } = trip.name
  const off = ((x - left) / width - rope.at) / rope.width
  return -rope.height * type * Math.exp(-off * off * 1.6) * rope.out
}

/** The middle of the rope, or of the icon it is drawn from. */
export function ropeMiddle({ out }: RopePose, { from, to, name }: Trip, leaving: boolean): Pt {
  const end = leaving ? from : to
  return {
    x: end.x + (name.left + name.width / 2 - end.x) * out,
    y: end.y + (name.y + name.type * 0.5 - end.y) * out,
  }
}

/** One rope: from the icon it was, out under the name, and back into the icon it becomes. */
export function ropeShape(rope: RopePose, trip: Trip, leaving: boolean): RopeShape {
  const { from, to, size, name } = trip
  const { out } = rope
  const unit = size / 100
  const end = leaving ? from : to
  const mix = (a: number, b: number) => a + (b - a) * out
  const left = name.left - 8
  const right = name.left + name.width + 8
  const x0 = mix(end.x - HALF * unit, left)
  const x1 = mix(end.x + HALF * unit, right)
  const y = ropeMiddle(rope, trip, leaving).y - RISE * unit * (1 - out)
  let line = ''
  for (let i = 0; i <= 40; i++) {
    const x = x0 + ((x1 - x0) * i) / 40
    line += `${line ? 'L' : 'M'}${short(x)} ${short(ropeLift(rope, trip, x))}`
  }
  const scale = unit * mix(1, 1.15)
  let floats = ''
  for (let i = 0; i < FLOATS; i++) {
    const spot = FLOAT_SPOTS[Math.floor(i / 3)]
    const x = mix(end.x + (spot - 50) * unit, left + ((right - left) * (i + 0.5)) / FLOATS)
    const lift = ropeLift(rope, trip, x)
    const tilt = Math.atan2(ropeLift(rope, trip, x + 3) - ropeLift(rope, trip, x - 3), 6)
    const [c, s] = [Math.cos(tilt) * scale, Math.sin(tilt) * scale]
    const corner = (cx: number, cy: number) =>
      `${short(x + cx * c - cy * s)} ${short(lift + cx * s + cy * c)}`
    floats += `M${corner(-6, -9)}L${corner(6, -9)}L${corner(6, 9)}L${corner(-6, 9)}Z`
  }
  return { y, line, lineWidth: mix(4 * unit, 3), floats, floatWidth: 4 * scale }
}
