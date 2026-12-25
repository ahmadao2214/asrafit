/** The poses of the stuck jar, as numbers: the ways they try, and what they do in between. */
import { clamp, sat, smooth } from './space'

/** Each number has its own spring, so any pose runs into any other from wherever they are. */
export const READY = {
  // The body: along the way they face, down, leaning and turning
  y: 0.02,
  drop: 0.03,
  pitch: 0.02,
  bank: 0,
  hip: 0,
  chest: 0,
  arch: -0.02,
  shrug: 0,
  lookYaw: 0,
  lookPitch: 0.2,
  lookBank: 0,
  heelL: 0,
  heelR: 0,
  // The jar's middle from the top of the back, its tilt, and how far the knees have it
  jarX: 0,
  jarY: 0,
  jarZ: -0.2,
  tiltX: 0,
  tiltY: 0,
  knees: 0,
  // The left hand: how far round the glass, how high, how far on the lid; then its elbow
  leftTurn: 0,
  leftHeight: 0.42,
  leftOnLid: 0,
  leftPoleX: 1,
  leftPoleY: 0.15,
  leftPoleZ: -0.15,
  // The right: how far round the lid, flat on top of it, off it and where; then its elbow
  rightTurn: 0,
  rightTop: 0,
  rightFree: 0,
  rightX: -0.33,
  rightY: -0.3,
  rightZ: -0.12,
  rightPoleX: -1,
  rightPoleY: 0.1,
  rightPoleZ: -0.35,
  /** How far the lid is off. */
  open: 0,
  effort: 0,
}
export type Pose = typeof READY
export type PoseKey = keyof Pose
export const POSE_KEYS = Object.keys(READY) as PoseKey[]

/** The ways of trying, in the order a finger gets them. */
export type Try = 'strain' | 'smack' | 'hug' | 'knees'
/** What they are doing. `proud` is the moment it opens, `gulp` the sight of a bigger one. */
export type Beat = 'rest' | Try | 'shake' | 'stare' | 'proud' | 'gulp'

const pose = (change: Partial<Pose>): Pose => ({ ...READY, ...change })

export interface JarSize {
  /** 0 for the smallest jar and 1 for the biggest. */
  big: number
  /** How far in front the jar's middle is. */
  front: number
  /** Both hands hold the lid when the knees have a jar this big. */
  bothOnLid: number
}

const readyPose = ({ big, front }: JarSize) => pose({ jarY: front, jarZ: -0.23 - 0.02 * big })

/** The hands alone. `effort` runs from 0 to 1. */
const strain = ({ big, front }: JarSize, effort: number): Pose =>
  pose({
    y: 0.03,
    drop: 0.05 + 0.07 * effort,
    pitch: 0.05 + 0.15 * effort,
    arch: 0.02 + 0.09 * effort,
    chest: 0.3 * effort,
    hip: -0.12 * effort,
    shrug: 0.17 * effort,
    lookYaw: 0.3 * effort,
    lookPitch: 0.32 + 0.16 * effort,
    lookBank: -0.28 * effort,
    jarY: front + 0.012,
    jarZ: -0.15 - 0.05 * big,
    leftHeight: 0.5,
    tiltX: 0.05,
    leftPoleX: 1,
    leftPoleY: 0.05,
    leftPoleZ: 0.1,
    rightPoleX: -1,
    rightPoleY: 0.05,
    rightPoleZ: 0.25,
    leftTurn: -0.12 * effort,
    rightTurn: 0.3 * effort,
    heelR: 0.12 * effort,
    effort,
  })

/** The back helps: the jar under one arm. */
const hug = ({ big, front }: JarSize, effort: number): Pose =>
  pose({
    y: 0.05,
    drop: 0.15 + 0.05 * effort,
    pitch: 0.3 + 0.1 * effort,
    bank: 0.13 + 0.07 * effort,
    arch: 0.08,
    hip: -0.3 * effort,
    chest: 0.12 + 0.52 * effort,
    shrug: 0.18 * effort,
    lookYaw: 0.65 * effort,
    lookPitch: 0.4,
    lookBank: 0.28 * effort,
    jarX: 0.05 - 0.05 * big,
    jarY: front + 0.05,
    jarZ: -0.25 - 0.02 * big,
    tiltX: -0.25 + 0.17 * big,
    tiltY: -0.22 + 0.12 * big,
    leftHeight: 0.42,
    leftTurn: 0,
    leftPoleX: 1,
    leftPoleY: 0.1,
    leftPoleZ: 0.3,
    rightTurn: (0.6 - 0.35 * big) * effort,
    rightPoleX: -1,
    rightPoleY: 0.15,
    rightPoleZ: 0.55,
    heelR: 0.55 * effort,
    effort,
  })

/** The jar between the knees. */
const knees = ({ big, front, bothOnLid }: JarSize, effort: number): Pose =>
  pose({
    y: 0.19,
    drop: 0.29 + 0.03 * effort,
    pitch: 0.9 - 0.1 * big + 0.05 * effort,
    arch: 0.14,
    hip: -0.1 * effort,
    chest: (0.24 + 0.1 * big) * effort,
    bank: 0,
    shrug: 0.06 * effort,
    lookYaw: 0.35 * effort,
    lookPitch: 0.8,
    lookBank: -0.15 * effort,
    jarY: front,
    knees: 1,
    leftOnLid: bothOnLid,
    leftHeight: 0.62,
    leftTurn: bothOnLid ? 0.2 * effort : 0.35 - 0.2 * effort,
    leftPoleX: 1,
    leftPoleY: 0,
    leftPoleZ: 0.5,
    rightTurn: 0.42 * effort,
    rightPoleX: -1,
    rightPoleY: 0.3,
    rightPoleZ: 0.35,
    heelL: 0.1,
    heelR: 0.1,
    effort,
  })

/** While a finger turns the lid (`across`) and lifts or pushes the jar (`up`), in metres. */
export function draggedPose(size: JarSize, across: number, up: number): Pose {
  const effort = sat(Math.abs(across) * 1.8 + 0.6 * Math.abs(up))
  if (up < -0.34) {
    const p = knees(size, effort)
    p.chest *= 0.3
    return p
  }
  const p = strain(size, 0.35 + 0.65 * effort)
  const lift = clamp(up, -0.34, 0.3)
  const raised = Math.max(0, lift)
  p.jarZ += 0.24 * raised
  p.drop += -0.55 * Math.min(0, lift) - 0.05 * sat(3 * lift)
  p.heelL += 1.2 * raised
  p.heelR += 1.2 * raised
  p.pitch -= 0.5 * lift
  p.lookPitch -= 1.1 * raised
  p.chest = p.hip = p.rightTurn = 0
  return p
}

/** While a finger holds on: the hands, then the back, then the knees. `won` is how far along it is. */
export function heldPose(size: JarSize, press: number, won: number): Pose {
  if (press < 0.16) return strain(size, 0.35)
  const effort = 0.4 + 0.6 * sat(press / 1.2)
  const heave = Math.sin(press * 4.2)
  const p = (won < 0.38 ? strain : won < 0.68 ? hug : knees)(size, effort)
  p.chest += 0.1 * heave * effort
  p.rightTurn += 0.08 * heave
  p.drop += 0.012 * heave
  return p
}

/** The pose of a beat, `t` seconds in. `kneesHaveIt`: it opened while the knees held it. */
export function beatPose(beat: Beat, t: number, size: JarSize, kneesHaveIt: boolean): Pose {
  const { big, front } = size
  const ready = readyPose(size)
  switch (beat) {
    case 'rest':
      return ready
    case 'strain':
      return strain(size, t < 0.16 ? 0.25 : t < 0.8 ? 0.55 + 0.45 * smooth(0.16, 0.6, t) : 0.1)
    case 'hug':
      return hug(size, t < 0.2 ? 0.05 : t < 0.88 ? 0.6 + 0.4 * smooth(0.2, 0.7, t) : 0.1)
    case 'knees': {
      const hard = t < 0.36 ? 0 : t < 1.08 ? 1 : 0.1
      return knees(size, hard * (0.72 + 0.28 * Math.sin((t - 0.36) * 11)))
    }
    case 'smack': {
      if (t > 0.92) return { ...ready, rightTop: 1 }
      // Up, down, up, down: the flat of the hand on the lid
      const down = (t > 0.27 && t < 0.42) || (t > 0.67 && t < 0.86)
      return pose({
        y: 0.02,
        drop: down ? 0.1 : 0.04,
        pitch: down ? 0.12 : 0.03,
        arch: down ? 0.06 : -0.02,
        shrug: down ? 0 : 0.08,
        chest: down ? 0.1 : -0.14,
        lookPitch: 0.42,
        lookYaw: 0.05,
        jarY: front + 0.015,
        jarZ: -0.2 - 0.03 * big,
        leftHeight: 0.46,
        leftTurn: 0.14 * (1 - big),
        leftPoleZ: -0.2,
        rightTop: 1,
        rightFree: down ? 0 : 1,
        rightX: -0.13,
        rightY: front - 0.01,
        rightZ: 0.1 + 0.16 * big,
        rightPoleX: -1,
        rightPoleY: 0.15,
        rightPoleZ: 0.1,
        effort: 0.25,
      })
    }
    case 'shake':
      return {
        ...ready,
        rightFree: 1,
        leftTurn: 0.12,
        rightX: -0.38,
        rightY: -0.36,
        rightZ: -0.06,
        rightPoleZ: -0.6,
        lookYaw: -0.42,
        lookPitch: 0.3,
        lookBank: 0.06,
        chest: -0.12,
        shrug: 0.04,
      }
    case 'stare': {
      const k = smooth(0.1, 0.5, t)
      return {
        ...ready,
        y: 0,
        drop: 0.015,
        pitch: 0.05,
        arch: 0.07 * k,
        shrug: -0.1 * k,
        jarZ: ready.jarZ - 0.025 * k,
        jarY: front + 0.02,
        lookPitch: 0.5,
        lookBank: 0.2 * k,
      }
    }
    case 'gulp':
      return {
        ...ready,
        drop: 0.08 - 0.05 * smooth(0.2, 0.5, t),
        lookPitch: 0.52,
        lookBank: 0.12 * smooth(0.3, 0.6, t),
        arch: 0.03,
      }
    case 'proud': {
      // For one small moment they are very pleased
      const k = kneesHaveIt
      const p: Pose = {
        ...ready,
        y: k ? 0.19 : 0.05,
        drop: k ? 0.29 : 0.03,
        pitch: k ? 0.78 : -0.09,
        arch: k ? 0 : -0.1,
        knees: k ? 1 : 0,
        leftHeight: k ? 0.62 : 0.42,
        leftPoleZ: k ? 0.5 : -0.15,
        chest: k ? -0.2 : -0.1,
        jarZ: ready.jarZ + 0.05,
        jarY: front + 0.02,
        leftTurn: k ? 0.3 : 0.15,
        shrug: 0.03,
        lookYaw: -0.25,
        lookPitch: t < 0.28 ? 0.15 : -0.16,
        lookBank: 0.08,
        open: 1,
        rightPoleZ: -0.5,
      }
      if (t > 0.78) {
        p.open = 0
        p.lookPitch = 0.35
        p.lookYaw = 0
        p.chest = 0
        if (k) p.pitch = 0.86
      }
      return p
    }
  }
}
