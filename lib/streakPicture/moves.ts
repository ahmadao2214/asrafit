/**
 * The nine sports with no ball: the app's own athlete does the sport's move.
 * Most of the motions are the ones the plan reveal and the exercise demos
 * play; this says which part of each the streak shows, and from where.
 */
import type { SportSlug } from '../sportTokens'

/** Poses are read this many times a second; a move's frames count in these. */
export const MOVE_FPS = 30

/** What the fire follows: a joint, a barbell's plate, or the ground behind the feet. */
export type Lead = 'foot_r' | 'hand_l' | 'hand_r' | 'plate_l' | 'plate_r' | 'prop' | 'ground'

interface MoveFilm {
  clip: string
  /** Degrees the camera is turned round the athlete. */
  yaw: number
  /** Seconds into the motion of the first frame. */
  from: number
  /** The number of the last frame; the first is 0. */
  last: number
  /** Metres the motion's zero is above the picture's. */
  above?: number
  /**
   * The sport's own gear or partner comes from the plan reveal, so the motion
   * is read on that reveal's clock, which runs this many seconds ahead.
   */
  reveal?: { ahead: number; place: boolean }
  /** The motion carries the wrestling dummy. */
  dummy?: boolean
}

/** One strike. It ends on its best moment and stays there. */
export interface StrikeMove extends MoveFilm {
  kind: 'strike'
  leads: readonly Lead[]
}

/** Laps or strides that come round again. */
export interface CycleMove extends MoveFilm {
  kind: 'cycle'
  water: boolean
  /** Seconds and metres for one time round. */
  seconds: number
  metres: number
}

/** A back tuck, from standing to standing. */
export interface TuckMove extends MoveFilm {
  kind: 'tuck'
}

/** Sitting on the floor, still. */
export interface SitMove extends MoveFilm {
  kind: 'sit'
}

export type Move = StrikeMove | CycleMove | TuckMove

/** How the athlete waits by the campfire while the streak is on hold, whatever the sport. */
export const SITTING: SitMove = { kind: 'sit', clip: 'hip_90_90', yaw: -60, from: 2.5, last: 2 }

const MOVES = {
  'martial-arts': {
    kind: 'strike',
    clip: 'roundhouse',
    yaw: -60,
    from: 0.8,
    last: 12,
    leads: ['foot_r'],
    reveal: { ahead: 2.1, place: false },
  },
  wrestling: {
    kind: 'strike',
    clip: 'double_leg_lift',
    yaw: -90,
    from: 0.56,
    last: 30,
    leads: ['hand_l'],
    dummy: true,
  },
  'track-sprints-jumps': {
    kind: 'strike',
    clip: 'block_start',
    yaw: -90,
    from: 0.6,
    last: 13,
    leads: ['ground'],
    reveal: { ahead: 2.1, place: false },
  },
  cheerleading: {
    kind: 'strike',
    clip: 'toe_touch',
    yaw: 0,
    from: 0.8,
    last: 7,
    leads: ['hand_l', 'hand_r'],
    reveal: { ahead: 2.1, place: false },
  },
  weightlifting: {
    kind: 'strike',
    clip: 'clean_and_jerk',
    yaw: 0,
    from: 0.3,
    last: 38,
    leads: ['plate_l', 'plate_r'],
    reveal: { ahead: 2.2, place: true },
  },
  'general-fitness': {
    kind: 'strike',
    clip: 'kettlebell_swing',
    yaw: -90,
    from: 0.66,
    last: 21,
    leads: ['prop'],
  },
  swimming: {
    kind: 'cycle',
    clip: 'front_crawl',
    yaw: -90,
    from: 0.32,
    last: 36,
    above: 3,
    water: true,
    seconds: 1.2,
    metres: 2.65,
  },
  running: {
    kind: 'cycle',
    clip: 'course_run',
    yaw: -90,
    from: 0.4,
    last: 19,
    water: false,
    seconds: 0.61,
    metres: 2.65,
  },
  gymnastics: { kind: 'tuck', clip: 'back_tuck', yaw: -90, from: 0.36, last: 45 },
} as const satisfies Partial<Record<SportSlug, Move>>

export function moveOf(sport: SportSlug): Move | null {
  return (MOVES as Partial<Record<SportSlug, Move>>)[sport] ?? null
}
