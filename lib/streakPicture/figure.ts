/**
 * The app's own athlete doing a streak's move: where the joints are, for the
 * fire to follow, and the frames for the GPU. It loads the figure, so ask for
 * it only for a sport that needs one.
 */
import {
  MOTION_BASE64,
  PAYOFF_MOTION_BASE64,
  STREAK_MOTION_BASE64,
} from '../../assets/exercise-figure'
import { clamp, lerp, type Point } from '../boardInk'
import type { Athlete } from '../exerciseFigure/athlete'
import { createPayoffSequencePlayer } from '../exerciseFigure/chalk/payoffSequence'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { PROP_MATRIX, REST } from '../exerciseFigure/chalk/pose'
import { BONE_FLOATS, createChalkRenderer } from '../exerciseFigure/chalk/renderer'
import { JOINT_NAMES } from '../exerciseFigure/motion'
import type { ClipConsts, CreateFigureRenderer } from '../exerciseFigure/types'
import type { SportSlug } from '../sportTokens'
import { MOVE_FPS, moveOf, type Move } from './moves'

/** The camera looks down this many degrees. */
const PITCH = (3 * Math.PI) / 180
/** The chalk line the player draws under the shoes: the streak has its own floor. */
const LINE_WIDTH = BONE_FLOATS + 67
/** Poses are read about every other frame and joined up between. */
const READ_EVERY = 2
/** From the middle of the hands to the middle of a plate. */
const PLATE = 0.72
/** The wrestling dummy stands this tall. */
const DUMMY = 1.6

const JOINTS = [
  'pelvis',
  'spine_03',
  'head',
  'hand_l',
  'hand_r',
  'foot_l',
  'foot_r',
  'ball_l',
  'ball_r',
] as const

/** Places in the picture, in metres: right and up. */
export type PoseName =
  | (typeof JOINTS)[number]
  | 'prop'
  | 'plate_l'
  | 'plate_r'
  /** The ends of the wrestling dummy. */
  | 'dummy_top'
  | 'dummy_foot'
  /** Behind the feet, on the ground. It never goes back. */
  | 'ground'
export type Pose = Readonly<Record<PoseName, Point>>

/** Where the camera points, in the same metres, and how many of them fit across. */
export interface MoveView {
  center: Point
  width: number
}

export interface MoveFigure {
  /** The pose at a frame, whole or between two. */
  pose(frame: number): Pose
  /** The GPU's block for a frame. The next call reuses the array. */
  packed(frame: number, view: MoveView): Float32Array
  createRenderer: CreateFigureRenderer<Float32Array>
  /** What the figure holds, for its grip. */
  prop: ClipConsts['prop']
}

/** What plays the motion: the block at a frame's time, and the scene it is drawn with. */
function sourceOf(
  sport: SportSlug,
  move: Move,
  athlete: Athlete
): { block: (frame: number) => Float32Array; scene: ClipConsts; athlete: Athlete } {
  if (move.reveal) {
    const { ahead, place } = move.reveal
    const player = createPayoffSequencePlayer({ sport, athlete })
    return {
      block: (frame) => player.moveAt(move.from + ahead + frame / MOVE_FPS),
      scene: place ? player.consts : { ...player.consts, env: null },
      athlete: player.athlete,
    }
  }
  // Read one motion: each is decoded from its file when it is asked for
  const [motions] = [STREAK_MOTION_BASE64, PAYOFF_MOTION_BASE64, MOTION_BASE64].filter(
    (all) => move.clip in all
  ) as Record<string, string>[]
  const player = createChalkPlayer(move.clip, motions[move.clip], { athlete })
  const { consts } = player.motion
  return {
    block: (frame) => player.packed(move.from + frame / MOVE_FPS),
    // The dummy belongs to the wrestling mat, which stays hidden: nothing here places it
    scene: move.dummy ? { ...consts, prop: null, env: 'wrestling_mat' } : consts,
    athlete: player.athlete,
  }
}

export function createMoveFigure(sport: SportSlug, athlete: Athlete): MoveFigure | null {
  const move = moveOf(sport)
  if (!move) return null
  const source = sourceOf(sport, move, athlete)

  const yaw = (move.yaw * Math.PI) / 180
  const x = Math.cos(yaw)
  const y = Math.sin(yaw)
  const slope = Math.sin(PITCH)
  const upright = Math.cos(PITCH)
  const above = (move.above ?? 0) * upright

  /** A point carried by one of the block's matrices, as the camera sees it. */
  const seen = (block: Float32Array, matrix: number, [a, b, c]: readonly number[]): Point => {
    const at = (row: number) =>
      block[matrix + row] * a +
      block[matrix + 4 + row] * b +
      block[matrix + 8 + row] * c +
      block[matrix + 12 + row]
    const [px, py, pz] = [at(0), at(1), at(2)]
    return [x * px + y * py, (py * x - px * y) * slope + pz * upright - above]
  }

  const poseOf = (block: Float32Array): Pose => {
    const joints = Object.fromEntries(
      JOINTS.map((name) => [name, seen(block, JOINT_NAMES.indexOf(name) * 16, REST[name])])
    ) as Record<(typeof JOINTS)[number], Point>
    const { hand_l: l, hand_r: r, foot_l, foot_r } = joints
    const middle = (l[0] + r[0]) / 2
    const height = (l[1] + r[1]) / 2
    const out = l[0] > middle ? PLATE : -PLATE
    return {
      ...joints,
      prop: seen(block, PROP_MATRIX, [0, 0, 0]),
      dummy_top: seen(block, PROP_MATRIX, [0, 0, DUMMY]),
      dummy_foot: seen(block, PROP_MATRIX, [0, 0, 0]),
      plate_l: [middle + out, height],
      plate_r: [middle - out, height],
      ground: [Math.min(foot_l[0], foot_r[0]), 0.07],
    }
  }

  const spans = Math.ceil(move.last / READ_EVERY)
  let poses: Pose[] | null = null
  const read = () => {
    let behind = -Infinity
    return Array.from({ length: spans + 1 }, (_, i): Pose => {
      const pose = poseOf(source.block((i * move.last) / spans))
      behind = Math.max(behind, pose.ground[0])
      return { ...pose, ground: [behind, pose.ground[1]] }
    })
  }

  return {
    pose(frame) {
      poses ??= read()
      const whole = (clamp(frame, 0, move.last) * spans) / move.last
      const i = Math.min(spans - 1, Math.floor(whole))
      const a = poses[i]
      const b = poses[i + 1]
      const share = whole - i
      const between = {} as Record<PoseName, Point>
      for (const name of Object.keys(a) as PoseName[]) {
        between[name] = [lerp(a[name][0], b[name][0], share), lerp(a[name][1], b[name][1], share)]
      }
      return between
    },
    packed(frame, { center, width }) {
      const block = source.block(clamp(frame, 0, move.last))
      block.set(
        // Three rows of four: the camera's right, up and depth, each with its shift or scale
        [
          [x, y, 0, center[0]],
          [y * upright, -x * upright, slope, center[1] + above],
          [-y * slope, x * slope, upright, 2 / width],
        ].flat(),
        BONE_FLOATS
      )
      block[LINE_WIDTH] = 0
      return block
    },
    createRenderer: (device, options) =>
      createChalkRenderer(device, options, source.scene, source.athlete, true),
    prop: source.scene.prop,
  }
}
