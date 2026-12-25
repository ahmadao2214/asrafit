'worklet'
// How each sport's icon moves, once, after it is drawn on. A pose says where the
// icon's parts are at `t`, from 0 to 1, on the mark's 100-unit grid. The parts
// themselves are in sportIconMoves.ts. Everything here runs on the UI thread,
// hence the directive for the whole file, and `t` is only ever inside 0 to 1:
// at both ends the icon is simply its drawing.
import { ropeFloats, ropeLine, waterLine } from './laneRope'
import { arc, bump, easeBoth, easeOut, keyframes, span } from './motionCurves'

export interface PartPose {
  x?: number
  y?: number
  /** Degrees, clockwise, about the part's pivot. */
  turn?: number
  scale?: number
  scaleX?: number
  scaleY?: number
  /** Only for what shows up during the move. It is hidden unless this says otherwise. */
  opacity?: number
  /** Turns about a ball's long axis, for its seams. */
  spiral?: number
  /** Three gaps in a ring, each this share of a third, and how far round they are. */
  gap?: number
  round?: number
  /** The part's line this frame, for water and rope. */
  d?: string
  /** Pulled longer along a line at this tilt. */
  stretch?: number
  tilt?: number
}
export type IconPose = Readonly<Record<string, PartPose>>

const PI = Math.PI

function roll(t: number, turn: number, height = 0): IconPose {
  return { all: { turn: turn * easeBoth(t), y: -height * arc(t) } }
}

export function basketball(t: number): IconPose {
  return roll(t, 360, 12)
}
export function rollForward(t: number): IconPose {
  return roll(t, 360)
}
export function rollBack(t: number): IconPose {
  return roll(t, -360)
}

export function volleyball(t: number): IconPose {
  return {
    all: {
      y: keyframes(
        t,
        [0, 0],
        [0.16, 5, 'out'],
        [0.5, -24, 'out'],
        [0.84, 0, 'in'],
        [0.92, -3],
        [1, 0]
      ),
      turn: 360 * easeBoth(t),
      scaleY: t < 0.24 ? 1 - 0.12 * arc(span(t, 0.02, 0.24)) : 1,
    },
  }
}

export function tennis(t: number): IconPose {
  const bounce =
    -16 * arc(span(t, 0, 0.55)) - (t > 0.55 && t < 0.85 ? 5 * arc(span(t, 0.55, 0.85)) : 0)
  return { all: { y: bounce, turn: 360 * easeBoth(t), scaleY: 1 - 0.14 * bump(t, 0.55, 0.08) } }
}

/** Drifts forward along its nose, with the small wobble a thrown ball has. */
function thrown(t: number, tilt: number): PartPose {
  const forward = 7 * Math.sin(t * PI)
  const angle = (tilt * PI) / 180
  return {
    x: forward * Math.cos(angle),
    y: forward * Math.sin(angle),
    turn: 2.5 * Math.sin(t * PI * 6) * (1 - t),
  }
}
export function football(t: number): IconPose {
  const ball = thrown(t, -36)
  const seams = { ...ball, spiral: 3 * easeBoth(t) }
  return { ball, seam: seams, laces: seams }
}
export function rugby(t: number): IconPose {
  const ball = thrown(t, -30)
  const seams = { ...ball, spiral: 2 * easeBoth(t) }
  return { ball, seam: seams, second: seams }
}

export function ultimate(t: number): IconPose {
  const disc = {
    x: 3 * Math.sin(t * 2 * PI),
    y: -9 * arc(t),
    turn: -7 * Math.sin(t * 2 * PI) * (1 - t * 0.5),
  }
  return {
    disc,
    ring: { ...disc, gap: 0.17 * Math.min(1, arc(t) * 2.4), round: 2.33 * easeOut(t, 2) },
    middle: disc,
  }
}

/** One lap of the oval, from the middle of the home straight. */
export function track(t: number): IconPose {
  const [straight, radius] = [24.2, 28]
  const bend = PI * radius
  let run = easeBoth(t) * 2 * (straight + bend)
  let x = 37.9
  let y = 78
  if (run < straight / 2) x = 50 + run
  else if ((run -= straight / 2) < bend) {
    x = 62.1 + radius * Math.sin(run / radius)
    y = 50 + radius * Math.cos(run / radius)
  } else if ((run -= bend) < straight) {
    x = 62.1 - run
    y = 22
  } else if ((run -= straight) < bend) {
    x = 37.9 - radius * Math.sin(run / radius)
    y = 50 - radius * Math.cos(run / radius)
  } else x = 37.9 + (run - bend)
  return { runner: { x: x - 50, y, opacity: Math.min(1, arc(t) * 8) } }
}

/** A clean: the bar levels off, goes up with the plates lagging, and comes down. */
export function weightlifting(t: number): IconPose {
  const y = keyframes(
    t,
    [0, 0],
    [0.12, 7, 'out'],
    [0.42, -30],
    [0.64, -30],
    [0.84, 3, 'in'],
    [0.92, -2],
    [1, 0]
  )
  const turn = 12 * Math.min(1, span(t, 0.02, 0.16), 1 - span(t, 0.86, 1))
  const lag = keyframes(t, [0, 0], [0.12, 0], [0.24, 4], [0.42, -4, 'out'], [0.52, 1.5], [0.6, 0])
  const plates = { turn, y: y + lag }
  return { bar: { turn, y }, left: plates, right: plates }
}

/** The kettlebell is lifted and set down. */
export function generalFitness(t: number): IconPose {
  return {
    all: {
      y: keyframes(
        t,
        [0, 0],
        [0.12, 6, 'out'],
        [0.42, -30],
        [0.6, -30],
        [0.82, 2, 'in'],
        [0.9, -2],
        [1, 0]
      ),
      turn: -7 * arc(span(t, 0.1, 0.8)),
      scaleY: 1 - 0.08 * bump(t, 0.82, 0.07),
    },
  }
}

/** The racket sends the shuttle away, and it floats back down. */
export function badminton(t: number): IconPose {
  const hit = 0.3
  const racket = {
    x: 14,
    y: -18,
    turn: keyframes(
      t,
      [0, 58],
      [hit - 0.06, 74, 'out'],
      [hit + 0.03, -46, 'in'],
      [0.48, -84, 'out']
    ),
    opacity: span(t, 0, 0.06) * (1 - span(t, 0.42, 0.54)),
  }
  if (t < hit) {
    const wait = span(t, 0, hit)
    return { racket, shuttle: { x: 3 * wait, y: -7 * easeBoth(wait) } }
  }
  if (t < 0.48) {
    const away = span(t, hit, 0.44)
    return { racket, shuttle: { x: 3 - 150 * away, y: -7 + 135 * away } }
  }
  return {
    racket,
    shuttle: {
      x: keyframes(t, [0.48, 10], [0.62, -7], [0.78, 5], [1, 0]),
      y: keyframes(t, [0.48, -110], [1, 0, 'out']),
      turn: keyframes(t, [0.48, 14], [0.62, -16], [0.78, 9], [1, 0]),
    },
  }
}

/** A stick or a bat held at the top is square to the ball here. */
const SQUARE = -14

export function fieldHockey(t: number): IconPose {
  const hit = 0.36
  const stick = {
    turn: keyframes(
      t,
      [0, 0],
      [hit - 0.1, 36, 'out'],
      [hit, SQUARE, 'in'],
      [hit + 0.14, -44, 'out'],
      [0.78, 0]
    ),
  }
  if (t < hit) return { stick }
  if (t < 0.56) {
    const away = span(t, hit, 0.5)
    return { stick, ball: { x: 115 * away, y: -10 * away } }
  }
  return {
    stick,
    ball: {
      x: keyframes(t, [0.56, 90], [1, 0, 'out']),
      turn: keyframes(t, [0.56, 500], [1, 0, 'out']),
    },
  }
}

/** The bat goes back and taps the ball, which hops off it and rolls back. */
export function cricket(t: number): IconPose {
  const hit = 0.5
  return {
    bat: {
      turn: keyframes(t, [0, 0], [0.34, 24, 'out'], [hit, -25, 'in'], [0.62, -31, 'out'], [1, 0]),
    },
    ball: {
      x: keyframes(t, [hit, 0], [0.72, 15, 'out'], [1, 0]),
      y: -14 * arc(span(t, hit, 0.86)),
      turn: keyframes(t, [hit, 0], [0.72, 100, 'out'], [1, 0]),
    },
  }
}

/** A slap shot off the tile, and the puck slides back in from the other side. */
export function iceHockey(t: number): IconPose {
  const hit = 0.32
  const stick = {
    x: -66,
    y: -28,
    scale: 1.15,
    turn: keyframes(
      t,
      [0, 20],
      [hit - 0.09, 62, 'out'],
      [hit, SQUARE, 'in'],
      [hit + 0.14, -58, 'out']
    ),
    opacity: span(t, 0, 0.06) * (1 - span(t, 0.42, 0.52)),
  }
  if (t < hit) return { stick }
  if (t < 0.52) {
    const away = span(t, hit, 0.44)
    return { stick, puck: { x: 125 * away, y: -6 * away } }
  }
  const back = span(t, 0.52, 1)
  return {
    stick,
    puck: {
      x: keyframes(t, [0.52, -125], [1, 0, 'out']),
      turn: 14 * Math.sin(back * PI * 3) * (1 - back),
    },
  }
}

/** Driven off the tee, which rocks. The ball drops back onto it. */
export function golf(t: number): IconPose {
  const hit = 0.34
  const club = {
    turn: keyframes(t, [0, 24], [hit - 0.12, 78, 'out'], [hit, 0, 'in'], [hit + 0.16, -88, 'out']),
    opacity: span(t, 0, 0.06) * (1 - span(t, 0.46, 0.56)),
  }
  if (t < hit) return { club }
  const rock = span(t, hit, 0.7)
  const tee = { turn: 16 * Math.sin(rock * PI * 4) * (1 - rock) }
  if (t < 0.56) {
    const away = span(t, hit, 0.46)
    return { club, tee, ball: { x: 150 * away, y: -95 * away, turn: 300 * away } }
  }
  const y = t < 0.82 ? -120 * (1 - span(t, 0.56, 0.82) ** 2) : -8 * arc(span(t, 0.82, 1))
  return { club, tee, ball: { y } }
}

/** The ball drops into the net, is slung away, and comes back beside it. */
export function lacrosse(t: number): IconPose {
  const shot = 0.46
  const turn = keyframes(
    t,
    [0, 0],
    [0.3, -44, 'out'],
    [0.36, -46],
    [shot, 20, 'in'],
    [0.6, 34, 'out'],
    [0.86, 0]
  )
  const stick = { turn }
  if (t < shot) {
    // The net's middle, from the end of the handle that the stick turns about.
    const a = (turn * PI) / 180
    const net = [16 + 36 * Math.cos(a) + 50 * Math.sin(a), 86 + 36 * Math.sin(a) - 50 * Math.cos(a)]
    const caught = span(t, 0, 0.2)
    const into = easeBoth(caught)
    return { stick, ball: { x: (net[0] - 82) * into, y: (net[1] - 26) * into - 14 * arc(caught) } }
  }
  if (t < 0.66) {
    const away = span(t, shot, 0.6)
    return { stick, ball: { x: 16 + 110 * away, y: 14 - 46 * away } }
  }
  const back = span(t, 0.66, 1)
  return { stick, ball: { x: 60 * (1 - back), y: -52 * arc(back * 0.5 + 0.5) } }
}

/** Both rings swing on their straps, the right one a moment behind. */
export function gymnastics(t: number): IconPose {
  const swing = (u: number) => 13 * Math.sin(u * PI * 4) * (1 - u) ** 1.2
  return { left: { turn: swing(span(t, 0, 0.94)) }, right: { turn: swing(span(t, 0.045, 1)) } }
}

/** Two pom-poms, shaken. */
export function cheerleading(t: number): IconPose {
  const left = 1 - t
  const ripple = 0.09 * Math.sin(t * PI * 8) * left
  return {
    left: {
      turn: 30 * Math.sin(t * PI * 8) * left,
      y: -9 * Math.abs(Math.sin(t * PI * 3)) * left,
      scaleX: 1 + ripple,
    },
    right: {
      turn: -30 * Math.sin(t * PI * 8 + 2) * left * Math.min(1, t * 8),
      y: -9 * Math.abs(Math.cos(t * PI * 3)) * left * Math.min(1, t * 8),
      scaleY: 1 + ripple,
    },
  }
}

/** A jab: drawn back, thrown, and the air it leaves. */
export function martialArts(t: number): IconPose {
  return {
    glove: {
      x: keyframes(t, [0, 0], [0.34, -20, 'out'], [0.48, 20, 'in'], [0.6, 18], [1, 0]),
      turn: keyframes(t, [0, 0], [0.34, -9, 'out'], [0.48, 4, 'in'], [1, 0]),
      scaleX: keyframes(t, [0, 1], [0.34, 0.93], [0.47, 1.12, 'in'], [0.54, 0.9], [0.7, 1]),
    },
    air: {
      x: 16,
      opacity: t > 0.46 && t < 0.76 ? 1 - span(t, 0.58, 0.76) : 0,
      scale: 0.6 + 0.5 * easeOut(span(t, 0.46, 0.62)),
    },
  }
}

/** One stride: heel up, through the air, and down on the heel. */
export function running(t: number): IconPose {
  return {
    all: {
      x: keyframes(
        t,
        [0, 0],
        [0.16, 5],
        [0.38, -12],
        [0.6, 17],
        [0.7, 17],
        [0.86, 2, 'steady'],
        [1, 0]
      ),
      y: keyframes(t, [0, 0], [0.16, -6], [0.38, -26], [0.6, -3], [0.7, 6], [0.86, 7], [1, 0]),
      turn: keyframes(
        t,
        [0, 0],
        [0.16, 16],
        [0.38, 34],
        [0.6, -42],
        [0.7, -24, 'in'],
        [0.86, -22],
        [1, 0]
      ),
    },
  }
}

/** A swell runs down the lane rope and through the water under it. */
export function swimming(t: number): IconPose {
  const height = 7 * Math.min(1, arc(t) * 1.6)
  const phase = -4 * PI * easeBoth(t)
  return {
    rope: { d: ropeLine(phase, height) },
    floats: { d: ropeFloats(phase, height) },
    near: { d: waterLine(68, 4, 97, phase, 4 + 1.5 * arc(t)) },
    far: { d: waterLine(82, 12, 90, phase) },
  }
}

/** The mat lands flat, and the shock runs out through its circles. */
export function wrestling(t: number): IconPose {
  const lands = 0.3
  const after = span(t, lands, 1)
  const mat = {
    y: keyframes(
      t,
      [0, 0],
      [lands - 0.08, -16, 'out'],
      [lands, 0, 'in'],
      [lands + 0.1, -3],
      [lands + 0.2, 0]
    ),
    turn: t > lands ? 3 * Math.sin(after * PI * 6) * (1 - after) : 0,
    scaleY: 1 - 0.1 * bump(t, lands, 0.06),
  }
  return {
    mat,
    inner: { ...mat, scale: t < lands ? 1 : 1 + 1.1 * arc(span(after, 0, 0.4)) },
    outer: { ...mat, scale: 1 + 0.2 * arc(span(after, 0.14, 0.54)) * (1 - after * 0.4) },
  }
}

/** A barbell with its plates `apart` from where they are drawn, along its own tilt. */
export function loadedBar(apart: number): IconPose {
  const x = apart * Math.cos((12 * PI) / 180)
  const y = -apart * Math.sin((12 * PI) / 180)
  return {
    bar: { stretch: 1 + Math.max(0, apart) / 45, tilt: -12 },
    left: { x: -x, y: -y },
    right: { x, y },
  }
}
