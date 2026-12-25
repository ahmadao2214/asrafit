/**
 * The plan payoff: one athlete performing the three phases of the plan as one continuous move,
 * on one canvas. Every sport finishes with a move of its own (basketball squats, jumps, dunks and
 * lands back in the squat). A sport not listed here runs its training category's chain, from motions
 * the app already ships.
 *
 * It differs from `player.ts` in one way: each frame can blend two motions. Everything after the
 * blend (skinning, renderer, ponytail physics) is the exercise figure's own.
 *
 * Metres, z up, floor at z = 0. Every motion faces -Y. Times are seconds.
 */
import { MOTION_BASE64, PAYOFF_MOTION_BASE64 } from '../../../assets/exercise-figure'
import { resolveSportSlug, type Sport } from '../../sportTokens'
import type { Athlete } from '../athlete'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  sampleMotion,
  type Motion,
} from '../motion'
import { JOINT_ORDER, PARENT_INDEX } from '../motion/skeleton'
import type {
  ClipConsts,
  CreateFigureRenderer,
  EnvKind,
  FrameInputs,
  PropKind,
  Vec3,
} from '../types'
import { VENUE } from '../rig/constants'
import { narrow } from './female'
import { CHALK_MUSCLE_REGIONS } from './muscles'
import { PONYTAIL_POINTS, createPonytail } from './ponytail'
import {
  PROP_MATRIX,
  adapt,
  add,
  basis,
  cross,
  dot,
  len,
  mix,
  mul,
  rollTable,
  sat,
  smooth,
  sub,
  unit,
  type RollTable,
} from './pose'
import { BLOCK_FLOATS, BONE_FLOATS, SCENE_HAIR, SCENE_TAIL, createChalkRenderer } from './renderer'
import { TAIL_BONE } from './tail'

export const PAYOFF_PHASES = ['build', 'train', 'sharpen'] as const
export type PayoffPhase = (typeof PAYOFF_PHASES)[number]
/** What the words beside the figure are about: a phase, or `ready` once the opening has landed. */
export type PayoffCue = PayoffPhase | 'ready'
/** `endurance`, `power`, `rotation` and `strength` are training categories 1 to 4. */
export type PayoffChainId =
  | 'basketball'
  | SportChainId
  | 'endurance'
  | 'power'
  | 'rotation'
  | 'strength'
/** The sports, besides basketball, whose third phase is their own move. */
type SportChainId =
  | 'badminton'
  | 'baseball'
  | 'fitness'
  | 'football'
  | 'pickleball'
  | 'soccer'
  | 'softball'
  | 'tennis'
  | 'sprints'
  | 'volleyball'
  | 'weightlifting'
  | 'course'
  | 'roundhouse'
  | 'shot'
  | 'tuck'
  | 'toetouch'
  | 'block'
  | 'corner'
  | 'layout'
  | 'golf'
  | 'cricket'
  | 'field-hockey'
  | 'ice-hockey'
  | 'lacrosse'

export interface PayoffPhaseInfo {
  /** What is playing: the opening, or one phase the athlete chose. */
  mode: 'open' | PayoffPhase
  phase: PayoffPhase
  /** The named moment inside the phase, for haptics or captions. */
  beat: string
  cue: PayoffCue
  /** How full each phase's bar is, 0 to 1, in PAYOFF_PHASES order. */
  progress: [number, number, number]
}

/** The opening's clock: when each phase takes over, and when the athlete is back in the base. */
export const PAYOFF_TIMES = { train: 1.45, sharpen: 2.45, land: 4.35 } as const

// ---------------------------------------------------------------- keyed curves

type Track = (t: number) => number

/** A monotone cubic through `[time, value]` keys: smooth, and it never overshoots a key. */
function track(keys: readonly (readonly [number, number])[]): Track {
  const n = keys.length
  const slope = keys.map(([t, v], i) => {
    if (!i || i === n - 1) return 0
    const a = (v - keys[i - 1][1]) / (t - keys[i - 1][0])
    const b = (keys[i + 1][1] - v) / (keys[i + 1][0] - t)
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return (t) => {
    if (t <= keys[0][0]) return keys[0][1]
    if (t >= keys[n - 1][0]) return keys[n - 1][1]
    let i = 0
    while (t > keys[i + 1][0]) i++
    const h = keys[i + 1][0] - keys[i][0]
    const s = (t - keys[i][0]) / h
    const r = s * s
    const c = r * s
    return (
      (2 * c - 3 * r + 1) * keys[i][1] +
      (c - 2 * r + s) * h * slope[i] +
      (3 * r - 2 * c) * keys[i + 1][1] +
      (c - r) * h * slope[i + 1]
    )
  }
}

const lerp = (a: number, b: number, u: number) => a + (b - a) * u

// ---------------------------------------------------------------- motions and how each is shown

/** The muscles inked while a motion plays. A supporting one is a solid, weaker tint of the same Ember. */
interface Ink {
  primary: readonly string[]
  supporting: readonly string[]
}
const LEGS: Ink = { primary: ['quads', 'glutes', 'calves'], supporting: ['core'] }
const BASE: Ink = { primary: ['quads', 'glutes'], supporting: ['core'] }
const TRUNK: Ink = { primary: ['core'], supporting: [] }

/** A camera: turn and tilt in degrees, the point it centres on, and the metres that must fit. */
interface Shot {
  yaw: number
  pitch: number
  y: number
  z: number
  height: number
  width: number
}

interface Direction {
  ink: Ink
  /** How brightly the inked muscles glow, 0 (plain skin and kit) to 1, by motion time. */
  effort: Track
  shot: (t: number) => Shot
  /** Another motion whose arms it takes, and that motion's time by its own. */
  arms?: { from: keyof typeof MOTION_BASE64; time: Track }
}

const still =
  (yaw: number, pitch: number, y: number, z: number, height: number, width: number) =>
  (): Shot => ({
    yaw,
    pitch,
    y,
    z,
    height,
    width,
  })

const DUNK = 'basketball_dunk'
/** The ball's centre along the run as it touches the net's near top corner. */
const NET_AT = -2.8
/** Clip seconds at which a move built by `build-sport-payoffs.py` is on its base motion. */
const TOUCHDOWN = 2.25
/** The base motion's own frames after that, for the blend into it. */
const TAIL = 0.45
/** Clip seconds at which a run has left the picture, in the same script. */
const AWAY = 2.08
/** Lit from `on` until the contact at `hit`: the drive glows, the strike and the finish are clean. */
const drive = (on: number, hit: number): Track =>
  track([
    [on, 0],
    [on + 0.2, 1],
    [hit - 0.2, 1],
    [hit, 0],
  ])
/** A camera at one turn and size that rides along the run. */
const riding =
  (yaw: number, pitch: number, along: Track, z: Track, height: Track, width: number) =>
  (t: number): Shot => ({
    yaw,
    pitch,
    y: along(t),
    z: z(t),
    height: height(t),
    width,
  })
const always =
  (v: number): Track =>
  () =>
    v
/** The dunk ends on this frame of `bodyweight_squat`, to 0.19 mm. */
const SQUAT_BOTTOM = 1.733

// Along the run-up the camera rides with the athlete, always on the front of the board: past
// -90 degrees toward 0 it would show the board's back.
const dunkShot = {
  yaw: track([
    [0, -111],
    [0.55, -111],
    [0.95, -117],
    [1.5, -112],
    [2, -112],
  ]),
  y: track([
    [0, 2.1],
    [0.3, 1.2],
    [0.55, 0.5],
    [0.82, 0.32],
    [1.355, 0.08],
    [1.5, 0.02],
    [2, 0.05],
  ]),
  z: track([
    [0, 1.38],
    [0.6, 1.74],
  ]),
  height: track([
    [0, 3],
    [0.6, 3.76],
  ]),
}
const soccerShot = {
  yaw: track([
    [0, -116],
    [0.7, -118],
    [1.4, -140],
  ]),
  y: track([
    [0, 3.7],
    [0.6, 2.1],
    [1.1, 0.3],
    [1.5, -1.1],
    [2.7, -1.1],
  ]),
  z: track([
    [0, 0.95],
    [1.4, 1.2],
  ]),
  height: track([
    [0, 2.5],
    [0.7, 2.6],
    [1.4, 3.6],
  ]),
}
const broadShotY = track([
  [0, -0.1],
  [0.5, 0],
  [1.15, -0.9],
  [1.6, -0.95],
  [2.6, -0.1],
])

/** One pulse per full sprint stride (0.5 s loop), centred on ground contact to stay under 3 flashes/s. */
const STRIKE = { at: 0.09, every: 0.5 } as const
const stride: Track = (t) =>
  0.575 + 0.425 * Math.cos((2 * Math.PI * (t - STRIKE.at)) / STRIKE.every)

/** One trip is seen from the side while they load, and from the front once the arms are out. */
const tripShot = { pitch: 5, y: -0.1, z: 1.1, height: 2.42, width: 2.2 }
const tripYaw = track([
  [0.3, -50],
  [0.9, -33],
])

const DIRECTIONS = {
  bodyweight_squat: {
    ink: BASE,
    // The engine charges on the way down and drives up.
    effort: track([
      [0.5, 0],
      [0.85, 1],
      [1.85, 1],
      [2.45, 0.35],
      [2.85, 0],
    ]),
    shot: still(-36, 7, 0, 0.86, 2.12, 1.4),
  },
  jump_squat: {
    ink: LEGS,
    // Dip, push off, soft in the air, a quick catch, then loaded again for the next rep.
    effort: track([
      [0, 0.4],
      [0.25, 0.4],
      [0.45, 1],
      [0.95, 1],
      [1.25, 0.2],
      [1.85, 0.2],
      [2.2, 0.55],
      [2.6, 0.05],
      [2.8333, 0.4],
    ]),
    shot: still(-56, 5, -0.06, 1.24, 2.84, 1.7),
  },
  [DUNK]: {
    ink: LEGS,
    // Clean on the run-up, lit through the two-foot plant and takeoff, clean again for the slam.
    effort: track([
      [0.52, 0],
      [0.74, 1],
      [1.05, 1],
      [1.28, 0],
      [1.7, 0],
      [1.86, 0.45],
      [2, 0],
    ]),
    shot: (t: number): Shot => ({
      yaw: dunkShot.yaw(t),
      pitch: 3,
      y: dunkShot.y(t),
      z: dunkShot.z(t),
      height: dunkShot.height(t),
      width: 2.8,
    }),
  },
  one_trip: {
    ink: { primary: ['front_delts', 'side_delts'], supporting: ['traps'] },
    // The shoulders load with the crouch and burn while the arms are out. Clean once the bags hang.
    effort: track([
      [0.05, 0],
      [0.45, 1],
      [1.1, 1],
      [1.5, 0],
    ]),
    shot: (t: number): Shot => ({ ...tripShot, yaw: tripYaw(t) }),
  },
  box_jump: {
    ink: LEGS,
    // The push off the floor, out by the time both feet are on the box.
    effort: track([
      [0.02, 0],
      [0.14, 1],
      [0.36, 1],
      [0.56, 0],
    ]),
    shot: still(-54, 8, 0.12, 1.08, 2.62, 1.9),
  },
  lunge: {
    ink: BASE,
    // From the front foot's plant, through the bottom, to standing.
    effort: track([
      [0.75, 0],
      [1.05, 1],
      [1.4, 1],
      [2.1, 0],
    ]),
    shot: still(-52, 6, 0.3, 0.88, 2.2, 1.9),
  },
  high_knees: {
    ink: LEGS,
    // A pulse for each knee, brightest as it comes up: 1.8 a second.
    effort: (t: number) => 0.575 + 0.425 * Math.cos((2 * Math.PI * (t - 0.03)) / 0.55),
    // The demo holds both arms straight out. Here they pump, each with the other side's knee.
    arms: { from: 'a_skip', time: (t: number) => 0.72 + (t - 0.03) * (13 / 15 / 1.1) },
    shot: still(-62, 5, 0, 0.98, 2.3, 1.7),
  },
  sprint: {
    ink: LEGS,
    effort: stride,
    shot: still(-68, 4, 0, 0.92, 2.3, 1.8),
  },
  woodchop: {
    ink: TRUNK,
    // The chop itself. The bell comes back up unlit.
    effort: track([
      [0.15, 0],
      [0.5, 1],
      [1.2, 1],
      [1.75, 0],
    ]),
    shot: still(-34, 7, 0.06, 0.72, 1.86, 1.6),
  },
  split_squat_jump: {
    ink: LEGS,
    // The push off the floor, out at the top.
    effort: track([
      [0.1, 0],
      [0.25, 1],
      [0.42, 1],
      [0.62, 0],
    ]),
    shot: still(-54, 5, 0.04, 1.08, 2.6, 1.8),
  },
  broad_jump: {
    ink: LEGS,
    // The launch, out in flight.
    effort: track([
      [0.42, 0],
      [0.54, 1],
      [0.66, 1],
      [0.9, 0],
    ]),
    shot: (t: number): Shot => ({
      yaw: -60,
      pitch: 5,
      y: broadShotY(t),
      z: 1.02,
      height: 2.5,
      width: 1.9,
    }),
  },
  volleyball_spike: {
    ink: LEGS,
    // The two-foot plant and the jump.
    effort: drive(0.78, 1.4),
    shot: riding(
      -71,
      3,
      track([
        [0, 1.0],
        [0.6, 0.75],
        [1.3, -0.1],
        [2.7, -0.2],
      ]),
      track([
        [0, 1.25],
        [1.2, 1.64],
      ]),
      track([
        [0, 2.7],
        [1.2, 3.55],
      ]),
      2.3
    ),
  },
  soccer_strike: {
    ink: LEGS,
    // The last step, the plant and the swing.
    effort: drive(0.55, 1.13),
    // Beside the run-up, then round behind the shot as it goes in.
    shot: (t: number): Shot => ({
      yaw: soccerShot.yaw(t),
      pitch: 5,
      y: soccerShot.y(t),
      z: soccerShot.z(t),
      height: soccerShot.height(t),
      width: 2.9,
    }),
  },
  pickleball_drop: {
    ink: BASE,
    // Down into the lunge, then a soft hand.
    effort: drive(0.72, 1.34),
    // Back far enough to see the ball drop over the net.
    shot: riding(
      -108,
      5,
      track([
        [0, -0.4],
        [0.45, -0.58],
        [1.5, -0.58],
        [2.2, -0.4],
      ]),
      track([
        [0, 1.05],
        [0.45, 1.2],
        [1.5, 1.2],
        [2.2, 1.05],
      ]),
      track([
        [0, 2.75],
        [0.45, 3.3],
        [1.5, 3.3],
        [2.2, 2.75],
      ]),
      2.3
    ),
  },
  tennis_forehand: {
    ink: LEGS,
    // The load on the back leg and the push off it.
    effort: drive(0.72, 1.34),
    shot: riding(
      -108,
      4,
      // Back far enough to see the ball drop over the net.
      track([
        [0, 0.12],
        [0.5, -0.2],
        [1.0, -0.2],
        [1.6, -0.36],
      ]),
      track([
        [0, 1.1],
        [0.5, 1.3],
        [1.5, 1.3],
        [2.2, 1.1],
      ]),
      track([
        [0, 2.85],
        [0.5, 3.6],
        [1.5, 3.6],
        [2.2, 2.85],
      ]),
      2.3
    ),
  },
  badminton_smash: {
    ink: LEGS,
    effort: drive(0.7, 1.34),
    shot: riding(
      -71,
      3,
      track([
        [0, 0.9],
        [0.9, 1.25],
        [1.2, 1.2],
        [1.75, 0.3],
        [2.25, -0.25],
        [2.7, -0.25],
      ]),
      track([
        [0, 1.05],
        [0.6, 1.72],
      ]),
      track([
        [0, 2.5],
        [0.6, 3.75],
      ]),
      2.3
    ),
  },
  baseball_swing: {
    ink: LEGS,
    // The stride and the turn of the hips.
    effort: drive(0.74, 1.37),
    shot: riding(-100, 5, always(0.12), always(1.08), always(2.6), 2.2),
  },
  softball_swing: {
    ink: LEGS,
    effort: drive(0.72, 1.34),
    shot: riding(-100, 5, always(0.08), always(1.08), always(2.6), 2.2),
  },
  block_start: {
    ink: LEGS,
    // Set, and the push out of the blocks.
    effort: drive(0.4, 1.02),
    // It rides out with the sprinter, then holds still and lets them go.
    shot: riding(
      -108,
      5,
      track([
        [0, 2.6],
        [0.7, 2.45],
        [1.1, 1.35],
        [1.5, -0.45],
        [1.75, -0.95],
        [2.1, -1],
      ]),
      track([
        [0, 0.8],
        [1.5, 1],
      ]),
      track([
        [0, 2.2],
        [1.5, 2.6],
      ]),
      2.3
    ),
  },
  gridiron_catch: {
    ink: LEGS,
    effort: drive(0.3, 1),
    // Beside the run while the pass drops in from behind, then on ahead to the goal line.
    shot: riding(
      -78,
      9,
      track([
        [0, 6.45],
        [0.5, 3.6],
        [0.9, 1.3],
        [1.25, -0.9],
        [1.6, -1.8],
        [2.1, -1.8],
      ]),
      track([
        [0, 1.2],
        [0.5, 1.45],
        [1.2, 1.4],
        [1.8, 1.2],
      ]),
      track([
        [0, 2.7],
        [0.5, 3.3],
        [1.2, 3.3],
        [1.8, 2.9],
      ]),
      2.6
    ),
  },
  block_dive: {
    ink: LEGS,
    effort: drive(0.72, 1.18),
    shot: riding(
      -98,
      5,
      track([
        [0.5, -0.35],
        [0.95, -0.5],
        [1.6, -2.15],
        [1.9, -2.5],
      ]),
      track([
        [0.5, 0.42],
        [1.1, 0.4],
        [1.7, 0.05],
      ]),
      always(2.5),
      2.9
    ),
  },
  try_dive: {
    ink: LEGS,
    effort: drive(0.5, 1),
    // Alongside, then a little ahead. High enough that the corner stands above the slide.
    shot: riding(
      -84,
      8,
      track([
        [0.4, 3.3],
        [0.9, 0.6],
        [1.15, -0.35],
        [1.4, -1.5],
        [1.7, -2.4],
        [2, -2.75],
      ]),
      track([
        [0.5, 1.05],
        [0.9, 0.95],
        [1.4, 0.62],
      ]),
      always(2.6),
      3.1
    ),
  },
  layout_grab: {
    ink: LEGS,
    effort: drive(0.5, 1),
    // Alongside, then a little ahead, and low for the slide.
    shot: riding(
      -84,
      6,
      track([
        [0.4, 2.7],
        [0.9, 0.35],
        [1.15, -0.45],
        [1.4, -1.75],
        [1.7, -2.7],
        [2, -3.1],
      ]),
      track([
        [0.5, 1.05],
        [0.9, 0.95],
        [1.4, 0.62],
      ]),
      always(2.6),
      3.1
    ),
  },
  toe_touch: {
    ink: LEGS,
    effort: drive(0.6, 1.05),
    // From the front, where the legs open to both sides.
    shot: riding(-24, 4, always(-0.1), always(1.05), always(2.7), 2.5),
  },
  back_tuck: {
    ink: LEGS,
    // The jump: the flip is only as high as the push.
    effort: drive(0.6, 1.08),
    shot: riding(-98, 5, always(-0.12), always(1.12), always(2.9), 2.3),
  },
  double_leg: {
    ink: LEGS,
    // The push off the back foot into the shot.
    effort: drive(0.62, 1.1),
    // A little from the front, so both arms are seen to close. It stays wide of the athlete, on the
    // side the dummy falls to.
    shot: riding(
      -66,
      7,
      track([
        [0.3, 1.2],
        [0.72, 0.85],
        [0.98, 0.35],
        [1.3, -0.35],
        [1.8, -0.75],
      ]),
      always(0.84),
      always(2.8),
      2.2
    ),
  },
  roundhouse: {
    ink: LEGS,
    // The push off the back foot and the turn of the hip.
    effort: drive(0.55, 1.14),
    // From the front quarter, so the shin is seen to travel across the picture.
    shot: riding(-45, 5, always(-0.24), always(1), always(2.75), 2.45),
  },
  course_run: {
    ink: LEGS,
    // The last strides, past the last flag.
    effort: drive(0.55, 1.4),
    // Alongside. It stops just past the flag, and the runner does not.
    shot: riding(
      -104,
      7,
      track([
        [0, 4.7],
        [0.5, 2.5],
        [1.1, 0.35],
        [1.45, -0.5],
        [1.75, -0.75],
        [2.1, -0.8],
      ]),
      always(1.02),
      always(2.75),
      2.4
    ),
  },
  golf_drive: {
    ink: LEGS,
    // The turn off the back foot. The hips lead the club down.
    effort: drive(0.76, 1.35),
    shot: riding(-97, 14, always(0), always(1.12), always(2.95), 2.6),
  },
  lacrosse_shot: {
    ink: LEGS,
    // The step in, and the turn that throws the stick.
    effort: drive(0.72, 1.35),
    shot: riding(
      -112,
      5,
      track([
        [0, 0.05],
        [1.05, 0],
        [1.45, -0.66],
        [1.8, -0.66],
        [2.4, -0.45],
      ]),
      always(1.2),
      track([
        [0, 2.9],
        [0.7, 3.1],
        [1.45, 3.6],
        [2.4, 3.4],
      ]),
      3.5
    ),
  },
  slap_shot: {
    ink: LEGS,
    // The wind-up onto the back leg, then through the puck.
    effort: drive(0.6, 1.35),
    // Beside the glide, then along with the puck into the net.
    shot: riding(
      -112,
      8,
      track([
        [0, 2.1],
        [1.05, 0.7],
        [1.55, -0.5],
        [1.8, -0.5],
        [2.4, -0.4],
      ]),
      always(1.1),
      track([
        [0, 3],
        [0.95, 3.4],
        [2.4, 3.3],
      ]),
      3.75
    ),
  },
  field_hockey_hit: {
    ink: LEGS,
    // The step in over the ball.
    effort: drive(0.72, 1.35),
    // Beside the ball, then along with it into the goal.
    shot: riding(
      -112,
      8,
      track([
        [0, 0.05],
        [1.05, 0],
        [1.45, -0.5],
        [1.8, -0.5],
        [2.4, -0.4],
      ]),
      always(1.1),
      track([
        [0, 2.9],
        [0.7, 3.1],
        [1.45, 3.35],
        [2.4, 3.3],
      ]),
      3.2
    ),
  },
  cricket_drive: {
    ink: LEGS,
    // The stride onto the front foot.
    effort: drive(0.72, 1.35),
    shot: riding(-60, 6, always(0.22), always(1), always(2.7), 2.6),
  },
  clean_and_jerk: {
    ink: LEGS,
    // The pull off the floor, then the dip and drive. The lockout is clean.
    effort: track([
      [0.05, 0],
      [0.25, 1],
      [0.42, 1],
      [0.66, 0.1],
      [0.9, 0.1],
      [1.08, 1],
      [1.2, 1],
      [1.42, 0],
    ]),
    shot: riding(-42, 5, always(-0.05), always(1.12), always(2.62), 1.95),
  },
} satisfies Record<string, Direction>
type ClipId = keyof typeof DIRECTIONS

/** The payoff's own motions, which play once, and the seconds each performs for. */
const PERFORMED: Partial<Record<ClipId, number>> = {
  // The dunk file closes its loop after 2.00 s, but the performance ends there.
  [DUNK]: 2,
  one_trip: 2.1,
  volleyball_spike: TOUCHDOWN + TAIL,
  soccer_strike: TOUCHDOWN + TAIL,
  pickleball_drop: TOUCHDOWN + TAIL,
  tennis_forehand: TOUCHDOWN + TAIL,
  badminton_smash: TOUCHDOWN + TAIL,
  baseball_swing: TOUCHDOWN + TAIL,
  softball_swing: TOUCHDOWN + TAIL,
  gridiron_catch: AWAY + 0.1,
  slap_shot: TOUCHDOWN + TAIL,
  lacrosse_shot: TOUCHDOWN + TAIL,
  block_start: AWAY + 0.1,
  course_run: AWAY + 0.1,
  roundhouse: TOUCHDOWN + TAIL,
  double_leg: TOUCHDOWN + TAIL,
  back_tuck: TOUCHDOWN + TAIL,
  toe_touch: TOUCHDOWN + TAIL,
  block_dive: AWAY + 0.1,
  try_dive: AWAY + 0.1,
  layout_grab: AWAY + 0.1,
  clean_and_jerk: TOUCHDOWN + TAIL,
  golf_drive: TOUCHDOWN + TAIL,
  cricket_drive: TOUCHDOWN + TAIL,
  field_hockey_hit: TOUCHDOWN + TAIL,
}

interface Clip extends Omit<Direction, 'arms'> {
  id: ClipId
  motion: Motion
  rolls: RollTable
  /** Seconds in the loop, or in the one-shot performance. */
  duration: number
  loop: boolean
  /** The hips' place along the run, by motion time, and their height. */
  hips: Track
  high: Track
  arms?: { motion: Motion; rolls: RollTable; frame: FrameInputs; time: Track }
}

const clips = new Map<ClipId, Clip>()

/** Decoded once and shared: samples are written to the caller's frame. */
function loadClip(id: ClipId): Clip {
  let clip = clips.get(id)
  if (clip) return clip
  const performed = PERFORMED[id]
  const loop = performed === undefined
  // The lookup is what loads a payoff's file, so only the chain that plays it pays for it.
  const data = loop
    ? MOTION_BASE64[id]
    : PAYOFF_MOTION_BASE64[id as keyof typeof PAYOFF_MOTION_BASE64]
  const motion = decodeMotion(base64ToBytes(data))
  const { fps } = motion.consts
  const { arms, ...direction }: Direction = DIRECTIONS[id]
  const lent = arms && decodeMotion(base64ToBytes(MOTION_BASE64[arms.from]))
  const frame = createFrameInputs(motion)
  const hips = Array.from({ length: motion.loopFrames }, (_, i) => {
    const [, y, z] = sampleMotion(motion, i / fps, frame).joints.pelvis
    return [y, z]
  })
  const read = (axis: 0 | 1) => (t: number) => {
    const s = t * fps
    const i = Math.floor(s)
    return lerp(hips[i % hips.length][axis], hips[(i + 1) % hips.length][axis], s - i)
  }
  clip = {
    id,
    motion,
    rolls: rollTable(motion),
    duration: performed ?? motion.loopFrames / fps,
    loop,
    hips: read(0),
    high: read(1),
    arms: lent && {
      motion: lent,
      rolls: rollTable(lent),
      frame: createFrameInputs(lent),
      time: arms.time,
    },
    ...direction,
  }
  clips.set(id, clip)
  return clip
}

function wrap(clip: Clip, t: number): number {
  if (!clip.loop) return Math.max(0, Math.min(clip.duration, t))
  return ((t % clip.duration) + clip.duration) % clip.duration
}

const ARM = /^(clavicle|upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/

/** A motion's pose at one of its times, with the arms it borrows hung from its own chest. */
function sampleClip({ motion, arms }: Clip, t: number, out: FrameInputs): FrameInputs {
  sampleMotion(motion, t, out)
  if (!arms) return out
  const from = sampleMotion(arms.motion, arms.time(t), arms.frame).joints
  for (const { name, parent } of BONES)
    if (parent && ARM.test(name))
      out.joints[name] = add(out.joints[parent], sub(from[name], from[parent]))
  return out
}

// ---------------------------------------------------------------- the chains

interface Segment {
  clip: ClipId
  /** When its pose starts to blend in, and how long the blend takes. */
  at: number
  blend: number
  /** The same for its camera, which moves more slowly so that no cut shows. */
  cameraAt: number
  cameraBlend: number
  /** Chain clock to motion time. */
  time: Track
  /** Moves the motion along the run, so a foot planted in both motions stays put. */
  shift: number
  /** Joins with a small hop this high: the feet that move are carried over the floor. */
  hop?: number
  /** Joins with a step instead: this foot stays down and turns on its ball, and the other steps. */
  pivot?: 'l' | 'r'
  /** That step is a run's first: the foot that stays down then pushes off. */
  runs?: boolean
  /** Replaces the motion's own glow, where the chain cuts away before the motion ends. */
  effort?: Track
  /** The base again: the glow of its first rep, which only absorbs the landing. */
  landing?: Track
  /** How far everything drawn has faded into the board, 0 to 1, by motion time. */
  gone?: Track
}

interface Chain {
  /** The moving props (what is held, then the ball it meets) and the one piece of apparatus. */
  prop: PropKind
  prop2?: PropKind
  env: EnvKind
  /** The third move starts somewhere else: the opening moves are stood there (`standAtStart`). */
  apart?: boolean
  /** What the opening moves hold, where the sport's own move holds something else. */
  opens?: 'kettlebell'
  open: [Segment, Segment, Segment, Segment]
  /** Motion time for each phase that loops when chosen. */
  build: Track
  train: Track
  /** Opening time at which the third move begins on its own. */
  sharpenFrom: number
  /** The third move carries the bags of groceries. */
  bags?: boolean
  /** Named moments of the opening. */
  beats: readonly (readonly [number, string])[]
  /** The pose held for each phase under Reduce Motion. */
  held: Record<PayoffPhase, readonly [ClipId, number]>
}

const LAND = PAYOFF_TIMES.land
/** One soft pulse as the legs take the landing, then clean while the athlete settles. */
const absorb = track([
  [0.5, 0],
  [0.9, 0.45],
  [1.6, 0],
])
const first = (clip: ClipId, time: Track): Segment => ({
  clip,
  at: 0,
  blend: 0,
  cameraAt: 0,
  cameraBlend: 0,
  time,
  shift: 0,
})

/** The opening every squat-based chain shares: into the bottom, then up toward the jump. */
const squatIn = track([
  [0, 0.5],
  [0.9, SQUAT_BOTTOM],
  [1.75, 2.8],
])
/** One rep of `jump_squat` at true gravity. The motion is recorded in slow motion. */
const HOP = 2
const hop = track([
  [-0.35, -0.25],
  [0, 0],
  [0.45, 0.42],
  [0.63, 0.733],
  [0.95, 1.567],
  [1.3, 2.167],
  [HOP, 2.8333],
  [HOP + 0.45, 3.25],
])
const hopping: Track = (t) => hop(t % HOP)
/**
 * Joins the squat on its way up, at the same knee bend and hip height. The feet hop in to the
 * jump's width: without `hop` they are dragged there across the floor.
 */
const JUMP_IN = {
  clip: 'jump_squat',
  at: 1.36,
  blend: 0.28,
  hop: 0.05,
  cameraAt: 1.28,
  cameraBlend: 0.72,
} as const

/** The jump squat when the next move takes over in the air: it never lands, so no catch shows. */
const jumpAway = track([
  [0, 0.4],
  [0.25, 0.4],
  [0.45, 1],
  [0.95, 1],
  [1.25, 0.2],
  [1.5, 0],
  [2.6, 0],
  [2.8333, 0.4],
])

/** The jump squat stretched, so that the next move can take over while it is still in the air. */
const HANG = track([
  [1.3, 0.22],
  [1.45, 0.36],
  [1.68, 0.733],
  [2, 1.567],
  [2.42, 2.167],
  [2.75, 2.5],
])
const LUNGE_IN = track([
  [0, 0.75],
  [0.45, 1.2],
  [1.5, 2.44],
])

/** Out of the lunge's bottom, up off the back leg, as high knees take over. */
const LUNGE_DRIVE = first(
  'lunge',
  track([
    [0, 0.75],
    [0.45, 1.2],
    [1.2, 2.1],
    [1.6, 2.44],
  ])
)
const highKnees = (time: Parameters<typeof track>[0]): Segment => ({
  clip: 'high_knees',
  at: 1.18,
  blend: 0.3,
  cameraAt: 1.1,
  cameraBlend: 0.7,
  time: track(time),
  shift: 0,
})

interface Opener extends Pick<Chain, 'build' | 'train'> {
  open: [Segment, Segment]
  at: number
  blend?: number
  pivot?: Segment['pivot']
  runs?: boolean
  /** When the camera leaves for the sport's own shot, if not just before the move. */
  cameraAt?: number
  beats: [string, string]
  held: Omit<Chain['held'], 'sharpen'>
}

/**
 * The two moves each training category opens with, and when a sport's own move may take over from
 * them. They are the category chains' own, on a clock that hands over in the air.
 */
const OPENERS = {
  endurance: {
    open: [first('lunge', LUNGE_IN), { ...JUMP_IN, time: HANG, shift: 0, effort: jumpAway }],
    at: 2.3,
    build: (t) => 0.2 + t,
    train: hopping,
    beats: ['lunge', 'jump'],
    held: { build: ['lunge', 1.2], train: ['jump_squat', 1.5] },
  },
  power: {
    open: [
      first('bodyweight_squat', squatIn),
      { ...JUMP_IN, time: HANG, shift: 0, effort: jumpAway },
    ],
    at: 2.3,
    build: (t) => 0.4 + t,
    train: hopping,
    beats: ['squat', 'jump'],
    held: { build: ['bodyweight_squat', SQUAT_BOTTOM], train: ['jump_squat', 1.5] },
  },
  // For sports played on the feet: `opener: 'field'`. The back leg drives out of the lunge into high
  // knees, and the last one steps back into a move that starts with its left foot down in front.
  field: {
    open: [
      LUNGE_DRIVE,
      // Right, left, right: the third knee is up as the next move takes over.
      highKnees([
        [1.18, 0.9 - 1.1],
        [1.5, -0.05],
        [2.3, 0.98],
        [2.75, 1.14],
      ]),
    ],
    at: 2.3,
    blend: 0.42,
    pivot: 'l',
    build: (t) => 0.2 + t,
    train: (t) => 0.98 + t,
    beats: ['lunge', 'knees'],
    held: { build: ['lunge', 1.2], train: ['high_knees', 0.58] },
  },
  // For runs: `opener: 'run'`. The third knee steps forward, off the left foot, into the first stride.
  // The run has to have its left foot down from .52 to .63 s.
  run: {
    open: [
      LUNGE_DRIVE,
      highKnees([
        [1.18, 0.9 - 1.1],
        [1.5, -0.05],
        [2.46, 0.99],
        [2.8, 1.14],
      ]),
    ],
    at: 2.62,
    blend: 0.2,
    pivot: 'l',
    runs: true,
    cameraAt: 2.1,
    build: (t) => 0.2 + t,
    // As a knee comes down: both thighs hang, so a tap in a dive has no leg to swing over the top.
    train: (t) => 0.15 + t,
    beats: ['lunge', 'knees'],
    held: { build: ['lunge', 1.2], train: ['high_knees', 0.58] },
  },
  rotation: {
    open: [
      first(
        'lunge',
        track([
          [0, 0.2],
          [1.2, 1.15],
          [1.7, 1.25],
        ])
      ),
      {
        clip: 'woodchop',
        at: 1.15,
        blend: 0.4,
        hop: 0.03,
        cameraAt: 1.1,
        cameraBlend: 0.7,
        time: track([
          [1.15, 0],
          [1.5, 0.15],
          [2.25, 1.6],
          [2.8, 1.85],
        ]),
        shift: 0.3,
      },
    ],
    at: 2.3,
    build: (t) => 0.2 + t,
    train: (t) => 0.1 + t,
    beats: ['lunge', 'chop'],
    held: { build: ['lunge', 1.2], train: ['woodchop', 1.1] },
  },
  strength: {
    open: [
      first('bodyweight_squat', squatIn),
      {
        clip: 'broad_jump',
        at: 1.36,
        blend: 0.26,
        hop: 0.04,
        cameraAt: 1.28,
        cameraBlend: 0.7,
        // Still in flight as the next move takes over.
        time: track([
          [1.3, 0.46],
          [1.5, 0.51],
          [1.74, 0.6],
          [2.3, 0.95],
          [2.7, 1.08],
        ]),
        shift: 0,
      },
    ],
    at: 2.3,
    build: (t) => 0.4 + t,
    train: (t) => 0.3 + t,
    beats: ['squat', 'jump'],
    held: { build: ['bodyweight_squat', SQUAT_BOTTOM], train: ['broad_jump', 0.78] },
  },
} satisfies Record<string, Opener>

/** A sport's own move, between its category's two opening moves and the base it lands in. */
interface SportMove {
  clip: ClipId
  opener: keyof typeof OPENERS
  /** The base motion the plan builds on, and its time as the move touches down in it. */
  base: 'bodyweight_squat' | 'lunge'
  into: number
  prop?: PropKind
  prop2?: PropKind
  env: EnvKind
  /** Clip seconds of the drive and of the contact, and what the contact is called. */
  drive: number
  hit: number
  strike: string
  /** The clean pose Reduce Motion holds. */
  held: number
  /** The athlete runs out of the picture instead of landing, and the base fades in without them. */
  leaves?: boolean
  /** It leaves by fading where it lies, sliding on the grass, not by going out of the picture. */
  lies?: boolean
  /** Where the move takes over, and for how long the two blend. */
  at?: number
  blend?: number
  time?: Track
  /** How high the join hops. */
  hop?: number
}

/** No blend at all: shorter than any frame. */
const CUT = 1e-4
const middle = (s: Segment) => s.at + s.blend / 2

function sportChain(move: SportMove): Chain {
  const { clip, base, into, leaves, lies } = move
  const opener: Opener = OPENERS[move.opener]
  const { at = opener.at, blend = opener.blend ?? 0.3 } = move
  const start = LAND - TOUCHDOWN
  const time = move.time ?? ((t: number) => t - start)
  const chainTime = (s: number) => {
    let a = start
    let b: number = LAND
    while (b - a > 1e-3) {
      const mid = (a + b) / 2
      if (time(mid) < s) a = mid
      else b = mid
    }
    return a
  }
  const own: Segment = {
    clip,
    at,
    blend,
    cameraAt: opener.cameraAt ?? at - 0.2,
    cameraBlend: 0.78,
    time,
    shift: 0,
    hop: opener.pivot ? undefined : (move.hop ?? 0.06),
    pivot: opener.pivot,
    runs: opener.runs,
    gone: leaves ? (s) => smooth(AWAY - (lies ? 0.3 : 0.12), AWAY - 0.02, s) : undefined,
  }
  // A run is cut away from once it is out of the picture, so the base never has to be run into.
  const lands: Segment = leaves
    ? {
        clip: base,
        at: start + AWAY,
        blend: CUT,
        cameraAt: start + AWAY,
        cameraBlend: CUT,
        time: (t) => into + Math.max(0, t - start - AWAY),
        shift: 0,
        landing: () => 0,
        gone: (s) => 1 - smooth(into, into + LAND - start - AWAY, s),
      }
    : {
        clip: base,
        at: LAND,
        blend: 0.4,
        cameraAt: LAND - 0.15,
        cameraBlend: 0.95,
        time: (t) => into + Math.max(0, t - LAND),
        shift: 0,
        landing: () => 0,
      }
  const [one, two] = opener.open
  return {
    prop: move.prop ?? null,
    prop2: move.prop2,
    opens: move.opener === 'rotation' ? 'kettlebell' : undefined,
    apart: true,
    env: move.env,
    open: [one, two, own, lands],
    build: opener.build,
    train: opener.train,
    sharpenFrom: Math.max(start, move.time ? at : start),
    beats: [
      [0, opener.beats[0]],
      [PAYOFF_TIMES.train, opener.beats[1]],
      [PAYOFF_TIMES.sharpen, 'approach'],
      [chainTime(move.drive), 'drive'],
      [chainTime(move.hit), move.strike],
      [LAND, 'land'],
    ],
    held: { ...opener.held, sharpen: [clip, move.held] },
  }
}

/**
 * The opening moves, stood where the sport's own move begins. A run-up starts metres away from the
 * spot it ends on, and the camera rides on the hips, so nothing on screen tells the two apart, but
 * without this the feet are dragged across that distance as the motions blend.
 */
function standAtStart(open: Chain['open']): Chain['open'] {
  const [one, two, own, base] = open
  const t = middle(own)
  const place = (s: Segment) => {
    const clip = loadClip(s.clip)
    const time = wrap(clip, s.time(t))
    // A step is taken from the foot that stays down, so that is what has to match.
    if (own.pivot) return sampleMotion(clip.motion, time).joints['ball_' + own.pivot][1] + s.shift
    return clip.hips(time) + s.shift
  }
  const by = place(own) - place(two)
  return [{ ...one, shift: one.shift + by }, { ...two, shift: two.shift + by }, own, base]
}

/** The box, along the way the athlete faces: how far to move its centre, and half its depth, metres. */
const BOX = { y: -0.2, half: 0.215 }

const POWER: Chain = {
  prop: null,
  env: 'box',
  open: [
    first('bodyweight_squat', squatIn),
    {
      ...JUMP_IN,
      time: track([
        [1.3, 0.22],
        [1.45, 0.36],
        [1.66, 0.733],
        [1.92, 1.567],
        [2.2, 2.167],
        [2.5, 2.7],
        [2.7, 2.83],
      ]),
      shift: 0,
    },
    {
      // The landing's crouch is the box jump's own loading crouch, on the same feet.
      clip: 'box_jump',
      at: 2.36,
      blend: 0.22,
      cameraAt: 2.2,
      cameraBlend: 0.7,
      time: track([
        [2.36, 0],
        [2.55, 0.08],
        [2.78, 0.3],
        [3.08, 0.6],
        [3.62, 1.05],
        [4.02, 1.5],
        [LAND, 1.87],
      ]),
      shift: -0.43,
    },
    {
      clip: 'bodyweight_squat',
      at: 4.1,
      blend: 0.25,
      cameraAt: 4.1,
      cameraBlend: 0.9,
      time: (t) => 0.7 + (t - LAND),
      shift: 0,
      landing: absorb,
    },
  ],
  build: (t) => 0.4 + t,
  train: hopping,
  sharpenFrom: 2.36,
  beats: [
    [0, 'squat'],
    [1.45, 'jump'],
    [2.45, 'load'],
    [2.78, 'takeoff'],
    [3.08, 'box'],
    [LAND, 'land'],
  ],
  held: {
    build: ['bodyweight_squat', SQUAT_BOTTOM],
    train: ['jump_squat', 1.5],
    sharpen: ['box_jump', 0.42],
  },
}

/** When One trip takes over from the jump squat. */
const TRIP = 2.3

const CHAINS: Record<PayoffChainId, Chain> = {
  // The bespoke moves. `into` matches the exporter's table.
  soccer: sportChain({
    clip: 'soccer_strike',
    opener: 'endurance',
    base: 'lunge',
    into: 2.02,
    prop: 'soccer_ball',
    env: 'soccer_goal',
    drive: 0.75,
    hit: 1.13,
    strike: 'strike',
    held: 1.38,
  }),
  volleyball: sportChain({
    clip: 'volleyball_spike',
    opener: 'power',
    base: 'bodyweight_squat',
    into: 2.2,
    prop: 'volleyball',
    env: 'volleyball_net',
    drive: 1.05,
    hit: 1.5,
    strike: 'spike',
    held: 1.47,
  }),
  pickleball: sportChain({
    clip: 'pickleball_drop',
    opener: 'rotation',
    base: 'lunge',
    into: 1.95,
    prop: 'pickleball_paddle',
    prop2: 'pickleball',
    env: 'pickleball_net',
    drive: 1.05,
    hit: 1.3,
    strike: 'drop',
    held: 1.33,
  }),
  tennis: sportChain({
    clip: 'tennis_forehand',
    opener: 'rotation',
    base: 'lunge',
    into: 1.95,
    prop: 'tennis_racquet',
    prop2: 'tennis_ball',
    env: 'tennis_net',
    drive: 1.05,
    hit: 1.32,
    strike: 'winner',
    held: 1.335,
  }),
  badminton: sportChain({
    clip: 'badminton_smash',
    opener: 'rotation',
    base: 'lunge',
    into: 1.95,
    prop: 'badminton_racquet',
    prop2: 'shuttle',
    env: 'badminton_net',
    drive: 1,
    hit: 1.3,
    strike: 'smash',
    held: 1.32,
  }),
  baseball: sportChain({
    clip: 'baseball_swing',
    opener: 'rotation',
    base: 'lunge',
    into: 1.95,
    prop: 'baseball_bat',
    prop2: 'baseball',
    env: 'home_plate',
    drive: 1,
    hit: 1.35,
    strike: 'homer',
    held: 1.37,
  }),
  softball: sportChain({
    clip: 'softball_swing',
    opener: 'rotation',
    base: 'lunge',
    into: 1.95,
    prop: 'softball_bat',
    prop2: 'softball',
    env: 'home_plate',
    drive: 1,
    hit: 1.32,
    strike: 'homer',
    held: 1.34,
  }),
  // Track's two events part ways: one starts the race, the other ends it.
  sprints: sportChain({
    clip: 'block_start',
    opener: 'power',
    base: 'bodyweight_squat',
    into: 2.9,
    leaves: true,
    env: 'starting_blocks',
    drive: 0.45,
    hit: 0.74,
    strike: 'start',
    held: 1,
  }),
  roundhouse: sportChain({
    clip: 'roundhouse',
    opener: 'strength',
    base: 'bodyweight_squat',
    into: 2.86,
    env: 'dojo_mat',
    drive: 0.7,
    hit: 1.14,
    strike: 'kick',
    // Just after the hit, so a still shows the board broken.
    held: 1.18,
  }),
  shot: sportChain({
    clip: 'double_leg',
    opener: 'strength',
    base: 'bodyweight_squat',
    into: 2.86,
    env: 'wrestling_mat',
    drive: 0.62,
    hit: 1.1,
    strike: 'shot',
    held: 1.1,
  }),
  tuck: sportChain({
    clip: 'back_tuck',
    opener: 'power',
    base: 'bodyweight_squat',
    into: 2.86,
    env: 'panel_mat',
    drive: 0.72,
    hit: 1.35,
    strike: 'flip',
    held: 1.35,
  }),
  toetouch: sportChain({
    clip: 'toe_touch',
    opener: 'power',
    base: 'bodyweight_squat',
    into: 2.86,
    prop: 'pom_pom',
    env: null,
    prop2: 'pom_pom',
    drive: 0.6,
    hit: 1.27,
    strike: 'jump',
    held: 1.27,
  }),
  block: sportChain({
    clip: 'block_dive',
    opener: 'strength',
    base: 'bodyweight_squat',
    into: 2.86,
    leaves: true,
    env: 'swim_block',
    drive: 0.72,
    hit: 1.34,
    strike: 'dive',
    held: 1.36,
  }),
  corner: sportChain({
    clip: 'try_dive',
    opener: 'run',
    base: 'lunge',
    into: 1.95,
    leaves: true,
    lies: true,
    prop: 'rugby_ball',
    env: 'try_line',
    drive: 0.5,
    hit: 1.41,
    strike: 'try',
    held: 1.2,
  }),
  layout: sportChain({
    clip: 'layout_grab',
    opener: 'endurance',
    base: 'lunge',
    into: 1.95,
    leaves: true,
    lies: true,
    prop: 'disc',
    env: 'disc_field',
    drive: 0.5,
    hit: 1.33,
    strike: 'catch',
    held: 1.33,
  }),
  course: sportChain({
    clip: 'course_run',
    opener: 'run',
    base: 'lunge',
    into: 2.4,
    leaves: true,
    env: 'grass_course',
    drive: 0.6,
    hit: 1.3,
    strike: 'kick',
    held: 1.28,
  }),
  football: sportChain({
    clip: 'gridiron_catch',
    opener: 'strength',
    base: 'bodyweight_squat',
    into: 2.9,
    leaves: true,
    prop: 'football',
    env: 'end_zone',
    drive: 0.5,
    hit: 1,
    strike: 'catch',
    held: 1.03,
  }),
  weightlifting: sportChain({
    clip: 'clean_and_jerk',
    opener: 'strength',
    base: 'bodyweight_squat',
    into: 2.86,
    prop: 'barbell',
    env: 'loaded_bar',
    drive: 0.36,
    hit: 1.4,
    strike: 'lockout',
    held: 1.55,
    // The bar waits on the floor, so the hop lands first and sinks to it.
    at: 2.12,
    blend: 0.3,
    time: track([
      [2.12, 0],
      [2.42, 0.1],
      [2.72, 0.36],
      [3.3, 1.02],
      [3.66, 1.42],
      [LAND, TOUCHDOWN],
    ]),
  }),
  golf: sportChain({
    clip: 'golf_drive',
    opener: 'rotation',
    base: 'lunge',
    into: 2.08,
    prop: 'golf_club',
    prop2: 'golf_ball',
    env: 'golf_tee',
    drive: 1.05,
    hit: 1.35,
    strike: 'launch',
    held: 1.37,
  }),
  'ice-hockey': sportChain({
    clip: 'slap_shot',
    opener: 'strength',
    base: 'bodyweight_squat',
    into: 2.5,
    prop: 'ice_hockey_stick',
    prop2: 'puck',
    env: 'ice_rink',
    drive: 0.95,
    hit: 1.35,
    strike: 'slapshot',
    held: 1.37,
  }),
  lacrosse: sportChain({
    clip: 'lacrosse_shot',
    opener: 'field',
    base: 'lunge',
    into: 2.02,
    prop: 'crosse',
    prop2: 'lacrosse_ball',
    env: 'lacrosse_goal',
    drive: 0.95,
    hit: 1.35,
    strike: 'outside',
    held: 1.37,
  }),
  'field-hockey': sportChain({
    clip: 'field_hockey_hit',
    opener: 'field',
    base: 'lunge',
    into: 2.02,
    prop: 'field_hockey_stick',
    prop2: 'field_hockey_ball',
    env: 'field_hockey_goal',
    drive: 0.95,
    hit: 1.35,
    strike: 'shot',
    held: 1.37,
  }),
  cricket: sportChain({
    clip: 'cricket_drive',
    opener: 'rotation',
    base: 'lunge',
    into: 1.95,
    prop: 'cricket_bat',
    prop2: 'cricket_ball',
    env: 'stumps',
    drive: 0.95,
    hit: 1.35,
    strike: 'stroke',
    held: 1.37,
  }),
  // General fitness carries all its groceries in one trip.
  fitness: {
    ...POWER,
    env: null,
    bags: true,
    open: [
      POWER.open[0],
      POWER.open[1],
      {
        // Out of the landing's crouch, on the same feet.
        clip: 'one_trip',
        at: TRIP,
        blend: 0.25,
        cameraAt: 2.2,
        cameraBlend: 0.7,
        time: (t) => t - TRIP,
        shift: 0,
      },
      // They came down as wide as the squat stands, so nothing has to step.
      POWER.open[3],
    ],
    sharpenFrom: TRIP,
    beats: [
      [0, 'squat'],
      [1.45, 'jump'],
      [2.45, 'load'],
      [TRIP + 0.6, 'heave'],
      [TRIP + 1.03, 'carry'],
      [LAND, 'land'],
    ],
    // Back on the floor, arms straight out, the bags hanging.
    held: { ...POWER.held, sharpen: ['one_trip', 1.25] },
  },
  power: POWER,
  basketball: {
    prop: 'basketball',
    env: 'hoop',
    open: [
      first('bodyweight_squat', squatIn),
      {
        ...JUMP_IN,
        time: track([
          [1.3, 0.22],
          [1.45, 0.36],
          [1.68, 0.733],
          [2, 1.567],
          [2.42, 2.167],
          [2.75, 2.5],
        ]),
        shift: 0,
        effort: jumpAway,
      },
      {
        // Takes over as the jump comes down, on a small hop, so no foot is dragged.
        clip: DUNK,
        at: 2.3,
        blend: 0.3,
        hop: 0.06,
        cameraAt: 2.1,
        cameraBlend: 0.78,
        time: track([
          [1.79, 0],
          [2.12, 0.27],
          [2.45, 0.55],
          [2.78, 0.82],
          [2.92, 0.95],
          [3.4, 1.355],
          [3.58, 1.5],
          [3.92, 1.78],
          [LAND, 2],
        ]),
        shift: 0,
      },
      {
        clip: 'bodyweight_squat',
        at: LAND,
        blend: 0.4,
        cameraAt: LAND - 0.15,
        cameraBlend: 0.95,
        time: (t) => SQUAT_BOTTOM + Math.max(0, t - LAND),
        shift: 0,
        // The dunk has already absorbed the landing, so the athlete stands up clean.
        landing: () => 0,
      },
    ],
    build: (t) => 0.4 + t,
    train: hopping,
    sharpenFrom: 1.79,
    beats: [
      [0, 'squat'],
      [1.45, 'jump'],
      [2.45, 'gather'],
      [2.92, 'takeoff'],
      [3.58, 'slam'],
      [LAND, 'land'],
    ],
    held: {
      build: ['bodyweight_squat', SQUAT_BOTTOM],
      train: ['jump_squat', 1.5],
      sharpen: [DUNK, 1.4],
    },
  },
  endurance: {
    // The lunge is recorded with a kettlebell. Here it is bodyweight, hands at the chest.
    prop: null,
    env: null,
    open: [
      first(
        'lunge',
        track([
          [0, 0.75],
          [0.45, 1.2],
          [1.5, 2.44],
        ])
      ),
      {
        clip: 'jump_squat',
        at: 1.18,
        blend: 0.3,
        cameraAt: 1.18,
        cameraBlend: 0.7,
        time: track([
          [1.18, 2.6],
          [1.45, 3.08],
          [1.7, 3.566],
          [1.96, 4.4],
          [2.24, 5],
          [2.6, 5.4],
        ]),
        shift: 0,
        effort: jumpAway,
      },
      {
        // Joins the stride off the floor and touches down running.
        clip: 'sprint',
        at: 1.98,
        blend: 0.3,
        cameraAt: 2,
        cameraBlend: 0.7,
        time: track([
          [1.9, -0.32],
          [2.28, 0.04],
          [4, 1.95],
          [LAND, 2.3],
        ]),
        shift: 0,
      },
      {
        // The last stride's front foot is already the lunge's.
        clip: 'lunge',
        at: 4.17,
        blend: 0.35,
        cameraAt: 4.1,
        cameraBlend: 0.9,
        time: (t) => 0.5 + (t - LAND),
        shift: -0.24,
        landing: absorb,
      },
    ],
    build: (t) => 0.2 + t,
    train: hopping,
    sharpenFrom: 1.98,
    beats: [
      [0, 'lunge'],
      [1.45, 'jump'],
      [2.45, 'sprint'],
      [LAND, 'land'],
    ],
    held: {
      build: ['lunge', 1.2],
      train: ['jump_squat', 1.5],
      sharpen: ['sprint', 0.24],
    },
  },
  rotation: {
    prop: 'kettlebell',
    env: null,
    open: [
      first(
        'lunge',
        track([
          [0, 0.2],
          [1.2, 1.15],
          [1.7, 1.25],
        ])
      ),
      {
        // Both kneel over the same two feet.
        clip: 'woodchop',
        at: 1.15,
        blend: 0.4,
        hop: 0.03,
        cameraAt: 1.1,
        cameraBlend: 0.7,
        time: track([
          [1.15, 0],
          [1.5, 0.15],
          [2.25, 1.6],
          [2.6, 1.75],
        ]),
        shift: 0.3,
      },
      {
        clip: 'split_squat_jump',
        at: 2.3,
        blend: 0.34,
        cameraAt: 2.15,
        cameraBlend: 0.7,
        time: track([
          [2.3, 0],
          [2.62, 0.12],
          [2.9, 0.38],
          [3.42, 0.96],
          [3.82, 1.5],
          [4.1, 1.88],
          [4.6, 2.44],
        ]),
        shift: 0.24,
      },
      {
        // Both feet leave the floor for the second jump and come down in the lunge.
        clip: 'lunge',
        at: 4.16,
        blend: 0.4,
        cameraAt: 4.1,
        cameraBlend: 0.9,
        time: (t) => 0.8 + Math.max(-0.1, t - 4.5),
        shift: 0,
        landing: absorb,
      },
    ],
    build: (t) => 0.2 + t,
    train: (t) => 0.1 + t,
    sharpenFrom: 2.3,
    beats: [
      [0, 'lunge'],
      [1.45, 'chop'],
      [2.45, 'load'],
      [2.9, 'takeoff'],
      [LAND, 'land'],
    ],
    held: {
      build: ['lunge', 1.2],
      train: ['woodchop', 1.1],
      sharpen: ['split_squat_jump', 0.62],
    },
  },
  strength: {
    prop: null,
    env: null,
    open: [
      first('bodyweight_squat', squatIn),
      {
        clip: 'broad_jump',
        at: 1.36,
        blend: 0.26,
        hop: 0.04,
        cameraAt: 1.28,
        cameraBlend: 0.7,
        time: track([
          [1.3, 0.46],
          [1.45, 0.51],
          [1.64, 0.6],
          [2.12, 1.08],
          [2.3, 1.22],
          [2.7, 1.44],
        ]),
        shift: 0,
      },
      {
        clip: 'sprint',
        at: 2.32,
        blend: 0.32,
        cameraAt: 2.25,
        cameraBlend: 0.7,
        time: track([
          [2.32, 0.03],
          [2.64, 0.18],
          [4, 1.55],
          [LAND, 1.76],
        ]),
        shift: -1.08,
      },
      {
        // A jump stop: both feet come down together under the hips.
        clip: 'bodyweight_squat',
        at: 4.1,
        blend: 0.36,
        cameraAt: 4.05,
        cameraBlend: 0.9,
        time: (t) => 0.8 + (t - LAND),
        shift: -1.13,
        landing: absorb,
      },
    ],
    build: (t) => 0.4 + t,
    train: (t) => 0.3 + t,
    sharpenFrom: 2.32,
    beats: [
      [0, 'squat'],
      [1.45, 'jump'],
      [2.45, 'sprint'],
      [LAND, 'land'],
    ],
    held: {
      build: ['bodyweight_squat', SQUAT_BOTTOM],
      train: ['broad_jump', 0.78],
      sharpen: ['sprint', 0.24],
    },
  },
}

const BY_CATEGORY: Readonly<Record<number, PayoffChainId>> = {
  1: 'endurance',
  2: 'power',
  3: 'rotation',
  4: 'strength',
}

/** The sports with a move of their own, by slug. */
const BY_SPORT: Partial<Record<Sport, SportChainId>> = {
  badminton: 'badminton',
  baseball: 'baseball',
  'general-fitness': 'fitness',
  football: 'football',
  pickleball: 'pickleball',
  soccer: 'soccer',
  softball: 'softball',
  tennis: 'tennis',
  'track-sprints-jumps': 'sprints',
  volleyball: 'volleyball',
  weightlifting: 'weightlifting',
  running: 'course',
  'martial-arts': 'roundhouse',
  wrestling: 'shot',
  gymnastics: 'tuck',
  cheerleading: 'toetouch',
  swimming: 'block',
  rugby: 'corner',
  'ultimate-frisbee': 'layout',
  golf: 'golf',
  cricket: 'cricket',
  'field-hockey': 'field-hockey',
  'ice-hockey': 'ice-hockey',
  lacrosse: 'lacrosse',
}

/** The sport's own chain, or its training category's for a sport not listed. */
export function payoffChainFor(
  sport: Sport | string | null | undefined,
  categoryId?: number | null
): PayoffChainId {
  const category = categoryId == null ? undefined : BY_CATEGORY[categoryId]
  if (sport && /^basketball$/i.test(sport.trim())) return 'basketball'
  const own = sport ? BY_SPORT[resolveSportSlug(sport)] : undefined
  if (own) return own
  // An unknown sport reads as basketball in the sport tokens, so the category answers first.
  return category ?? (sport && resolveSportSlug(sport) !== 'basketball' ? 'power' : 'basketball')
}

/** The motions a chain plays, in order. */
export function payoffClips(chain: PayoffChainId): string[] {
  return CHAINS[chain].open.map((s) => s.clip)
}

// ---------------------------------------------------------------- blending two poses

type Quat = [number, number, number, number]
type Rows = readonly (readonly number[])[]

function toQuat([a, b, c]: Rows): Quat {
  const t = a[0] + b[1] + c[2]
  let q: Quat
  if (t > 0) q = [1 + t, c[1] - b[2], a[2] - c[0], b[0] - a[1]]
  else if (a[0] > b[1] && a[0] > c[2])
    q = [c[1] - b[2], 1 + a[0] - b[1] - c[2], a[1] + b[0], a[2] + c[0]]
  else if (b[1] > c[2]) q = [a[2] - c[0], a[1] + b[0], 1 + b[1] - a[0] - c[2], b[2] + c[1]]
  else q = [b[0] - a[1], a[2] + c[0], b[2] + c[1], 1 + c[2] - a[0] - b[1]]
  const l = Math.hypot(...q)
  return q.map((v) => v / l) as Quat
}

/** With `last`, what it mixed last frame, it keeps to the side it set out on. */
function rotationMix(a: Rows, b: Rows, u: number, last?: Quat[]): [Vec3, Vec3, Vec3] {
  let p = toQuat(a)
  let q = toQuat(b)
  const along = (v: Quat, w: Quat) => v.reduce((s, x, i) => s + x * w[i], 0)
  const facing = (v: Quat, w: Quat) => (along(v, w) < 0 ? (v.map((x) => -x) as Quat) : v)
  if (last) {
    p = facing(p, last[0] ?? p)
    q = facing(q, last[1] ?? p)
    last.splice(0, 2, p, q)
  }
  const d = along(p, q)
  const th = Math.acos(Math.min(1, last ? d : Math.abs(d)))
  const k0 = th < 1e-4 ? 1 - u : Math.sin((1 - u) * th) / Math.sin(th)
  const k1 = (th < 1e-4 ? u : Math.sin(u * th) / Math.sin(th)) * (d < 0 && !last ? -1 : 1)
  const r = p.map((v, i) => v * k0 + q[i] * k1)
  const l = Math.hypot(...r)
  const [w, x, y, z] = r.map((v) => v / l)
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
    [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
    [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)],
  ]
}

/** Which way round one bone turns in a blend: its axis last frame, and whether it goes the long way. */
interface Way {
  axis: Vec3
  long: boolean
}
type Ways = Map<string, Way>

/** What each hand mixed last frame, left then right. */
type Hands = [Quat[], Quat[]]
const FINGER = /^(thumb|index|middle|ring|pinky)_/

/**
 * One hand in a blend. The hand turns as one piece and its fingers bend inside it: turned one by
 * one, some knuckles go one way round and some the other, and a stick in the hand flips.
 */
function palm(A: FrameInputs, B: FrameInputs, s: 'l' | 'r', u: number, last: Quat[]) {
  const [a, b] = [handOf(A, s), handOf(B, s)]
  const now = rotationMix(a, b, u, last)
  const into = (axes: Rows) => (v: Vec3) => axes.map((axis) => dot(axis as Vec3, v)) as Vec3
  const out = (v: Vec3) => [0, 1, 2].map((r) => v.reduce((t, x, i) => t + x * now[i][r], 0)) as Vec3
  return { a: into(a), b: into(b), out }
}

/**
 * Turn unit `a` toward unit `b`. Nearly opposite directions swing through the front.
 *
 * Both keep moving during a blend. When they pass through opposite, the shortest turn changes
 * side, which would throw a hand across the body in one frame. With `ways`, `bone` keeps to the
 * side it set out on.
 */
function turn(a: Vec3, b: Vec3, u: number, ways?: Ways, bone = ''): Vec3 {
  const th = Math.acos(Math.max(-1, Math.min(1, dot(a, b))))
  if (th < 1e-5) return mix(a, b, u)
  const way = ways?.get(bone)
  if (ways && (way || th < 3.1)) {
    const toward = unit(sub(b, mul(a, dot(a, b))))
    const axis = cross(a, toward)
    const crossed = way !== undefined && th > 2 && dot(axis, way.axis) < 0
    const long = crossed ? !way.long : (way?.long ?? false)
    ways.set(bone, { axis, long })
    if (long) {
      const angle = u * (th - 2 * Math.PI)
      return [0, 1, 2].map((i) => a[i] * Math.cos(angle) + toward[i] * Math.sin(angle)) as Vec3
    }
  } else if (th > 3.1) {
    const via: Vec3 = Math.abs(a[1]) < 0.8 ? [0, -1, 0] : [0, 0, 1]
    const side = unit(sub(via, mul(a, dot(via, a))))
    return [0, 1, 2].map((i) => a[i] * Math.cos(u * th) + side[i] * Math.sin(u * th)) as Vec3
  }
  const k0 = Math.sin((1 - u) * th) / Math.sin(th)
  const k1 = Math.sin(u * th) / Math.sin(th)
  return [a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1]
}

/** Per joint in JOINT_ORDER: its name, and its parent's. */
const BONES = JOINT_ORDER.map((name, i) => ({
  name,
  parent: PARENT_INDEX[i] < 0 ? null : JOINT_ORDER[PARENT_INDEX[i]],
}))

/** How feet that have ground to cover get there: how high they are carried, and how far along. */
interface Step {
  height: number
  x: number
  /** The foot that stays down, where only the other one steps. */
  pivot?: 'l' | 'r'
  /** It stays down only until it pushes off into a run. */
  runs?: boolean
}

/**
 * Blend by joint angle: every bone turns between the two poses and keeps its length. Then each
 * leg is solved again to the blend of the two foot positions, so a foot planted in both poses
 * stays planted in between.
 */
function blendPose(
  A: FrameInputs,
  B: FrameInputs,
  u: number,
  out: FrameInputs,
  step?: Step,
  ways?: Ways,
  hands?: Hands,
  handsU = u
): FrameInputs {
  const J = out.joints
  const palms = hands && (['l', 'r'] as const).map((s, i) => palm(A, B, s, handsU, hands[i]))
  // The feet rise softly and come down as feet do, so they are still off the floor while they
  // have ground to cover. The hips only lift a little, and the legs are solved in between.
  const x = step?.x ?? 0
  const over = step ? step.height * 6.75 * x * x * (1 - x) : 0
  const rise = step ? step.height * 0.5 * Math.sin(Math.PI * x) ** 2 : 0
  for (const { name, parent } of BONES) {
    const a = A.joints[name]
    const b = B.joints[name]
    if (!parent) {
      J[name] = mix(a, b, u)
      J[name][2] += rise
      continue
    }
    const da = sub(a, A.joints[parent])
    const db = sub(b, B.joints[parent])
    const l = lerp(len(da), len(db), u)
    const hand = palms && FINGER.test(name) && palms[name.endsWith('_l') ? 0 : 1]
    const d = hand
      ? hand.out(turn(hand.a(unit(da)), hand.b(unit(db)), handsU))
      : turn(unit(da), unit(db), u, ways, name)
    const o = J[parent]
    J[name] = [o[0] + d[0] * l, o[1] + d[1] * l, o[2] + d[2] * l]
  }
  for (const s of ['_l', '_r']) {
    const hip = J['thigh' + s]
    const knee = J['calf' + s]
    const foot = J['foot' + s]
    // In a hop the foot lifts before it travels, and has arrived before it comes down.
    const go = step ? (step.pivot ? smooth(0, 0.86, x) : smooth(0.2, 0.93, x)) : u
    const toe = step
      ? mul(
          turn(
            unit(sub(A.joints['ball' + s], A.joints['foot' + s])),
            unit(sub(B.joints['ball' + s], B.joints['foot' + s])),
            go,
            ways,
            'toe' + s
          ),
          len(sub(J['ball' + s], foot))
        )
      : sub(J['ball' + s], foot)
    const thigh = len(sub(knee, hip))
    const shin = len(sub(foot, knee))
    const from = A.joints['foot' + s]
    const onto = B.joints['foot' + s]
    const foothold = mix(from, onto, go)
    // A foot that is already where it is going stays down.
    foothold[2] += over * sat(Math.hypot(onto[0] - from[0], onto[1] - from[1]) / 0.1)
    if (step?.pivot) {
      // Both feet are placed by their balls: one turns on it, and the other is set down on it.
      const ball = mix(A.joints['ball' + s], B.joints['ball' + s], go)
      ball[2] = lerp(A.joints['ball' + s][2], B.joints['ball' + s][2], smooth(0.2, 1, x))
      // A foot that is about to leave the ground goes to the next move's line once it has.
      if (step.runs && s.endsWith(step.pivot))
        ball[0] = lerp(A.joints['ball' + s][0], B.joints['ball' + s][0], smooth(0.52, 1, x))
      for (let i = 0; i < 3; i++) foothold[i] = ball[i] - toe[i]
    }
    const to = sub(foothold, hip)
    const reach = Math.max(Math.abs(thigh - shin) + 0.005, Math.min(thigh + shin - 0.002, len(to)))
    const d = unit(to)
    const bend = sub(knee, hip)
    const front = unit(sub(bend, mul(d, dot(bend, d))), [0, -1, 0])
    const along = (thigh * thigh - shin * shin + reach * reach) / (2 * reach)
    const out2 = Math.sqrt(Math.max(0, thigh * thigh - along * along))
    for (let i = 0; i < 3; i++) {
      knee[i] = hip[i] + d[i] * along + front[i] * out2
      foot[i] = hip[i] + d[i] * reach
      J['ball' + s][i] = foot[i] + toe[i]
    }
  }
  out.headR = rotationMix(A.headR, B.headR, u)
  out.footUpL = turn(unit(A.footUpL), unit(B.footUpL), u, ways, 'footUpL')
  out.footUpR = turn(unit(A.footUpR), unit(B.footUpR), u, ways, 'footUpR')
  const a = A.propM
  const b = B.propM
  if (a && b) {
    const R = rotationMix(a, b, u)
    out.propM = [...[0, 1, 2].map((r) => [...R[r], lerp(a[r][3], b[r][3], u)]), [0, 0, 0, 1]]
  } else out.propM = a ?? b
  // Only a sport's own move has a second prop, so two are never mixed.
  out.prop2M = B.prop2M ?? A.prop2M
  return out
}

type RollRow = RollTable[number]

/** The limbs' smoothed roll at one motion time. */
function rollAt(
  { rolls, motion, arms }: Pick<Clip, 'rolls' | 'motion' | 'arms'>,
  t: number
): RollRow {
  const n = rolls.length
  const s = (((t * motion.consts.fps) % n) + n) % n
  const i = Math.floor(s) % n
  const row = mixRolls(rolls[i], rolls[(i + 1) % n], s - Math.floor(s))
  if (arms) {
    const lent = rollAt(arms, arms.time(t))
    for (const k of Object.keys(row) as (keyof RollRow)[]) if (ARM.test(k)) row[k] = lent[k]
  }
  return row
}

function mixRolls(a: RollRow, b: RollRow, u: number): RollRow {
  const row = {} as RollRow
  for (const k of Object.keys(a) as (keyof RollRow)[]) row[k] = unit(mix(a[k], b[k], u), b[k])
  return row
}

// ---------------------------------------------------------------- the ponytail

const TICK = 1 / 60
/** Half a second at one pose, so the tail starts hanging, not falling. */
const SETTLE_STEPS = 30
/** A longer gap settles the tail again. */
const MAX_GAP = 0.25

/**
 * The ponytail on a fixed 60 Hz clock, stepped from the matrices that are drawn, so it swings
 * through the blends too. `player.ts` samples its single motion at each tick instead; a blend of
 * two motions has nothing to sample, so ticks between frames are interpolated. `behind` settles
 * it from behind her head (`Ponytail.reset`), for poses that start with the head tipped forward.
 */
export function createTailClock(behind = false) {
  const tail = createPonytail({
    env: null,
    envDims: null,
    envM: null,
    prop: null,
  } as unknown as ClipConsts)
  const prev = new Float32Array(PROP_MATRIX + 16)
  const next = new Float32Array(prev.length)
  const last = new Float32Array(prev.length)
  const cur = new Float32Array(prev.length)
  /** The chain and the head at the tick before the last. */
  const before = new Float64Array(PONYTAIL_POINTS * 3)
  const beforeHead = new Float32Array(16)
  const drawn = new Float64Array(PONYTAIL_POINTS * 3)
  const h = TAIL_BONE * 16
  let since = 0
  let live = false
  function keep() {
    before.set(tail.points)
    for (let i = 0; i < 16; i++) beforeHead[i] = prev[h + i]
  }
  function between(u: number) {
    for (let i = 0; i < BONE_FLOATS; i++) next[i] = last[i] + (cur[i] - last[i]) * u
    for (let b = 0; b < BONE_FLOATS; b += 16) {
      const up: Vec3 = [next[b + 8], next[b + 9], next[b + 10]]
      const [x, y, z] = basis(up, [next[b], next[b + 1], next[b + 2]])
      next.set(x, b)
      next.set(y, b + 4)
      next.set(z, b + 8)
    }
  }
  return {
    /**
     * Advance `dt` seconds to the bones in `block`, then write the chain there. NaN settles the
     * tail afresh. `carry` is how far the simulation runs from the drawn world along Y: moving
     * between two motions recorded in different places is not motion the hair should feel.
     */
    write(block: Float32Array, dt: number, carry: number) {
      tail.setFloor(block[BONE_FLOATS + 64] !== OVER_WATER)
      cur.set(block.subarray(0, BONE_FLOATS))
      for (let b = 13; b < BONE_FLOATS; b += 16) cur[b] += carry
      // Out of the water and back on the floor in one frame: the hair starts again too.
      const moved = Math.abs(cur[h + 14] - last[h + 14]) > 1
      if (!live || !(dt >= 0) || dt > MAX_GAP || moved) {
        prev.set(cur)
        tail.reset(prev, behind)
        for (let i = 0; i < SETTLE_STEPS; i++) tail.step(prev, prev, true)
        keep()
        since = 0
        live = true
      } else {
        let done = 0
        while (since + dt - done >= TICK) {
          done += TICK - since
          since = 0
          between(dt > 0 ? Math.min(1, done / dt) : 1)
          keep()
          tail.step(prev, next)
          prev.set(next)
        }
        since += dt - done
      }
      last.set(cur)
      // Between ticks the head carries the chain, so its root never leaves the tie.
      const u = sat(since / TICK)
      const P = tail.points
      for (let k = 0; k < PONYTAIL_POINTS; k++) {
        const i = k * 3
        for (let r = 0; r < 3; r++) drawn[i + r] = cur[h + 12 + r]
        for (let c = 0; c < 3; c++) {
          let from = 0
          let to = 0
          for (let r = 0; r < 3; r++) {
            from += beforeHead[c * 4 + r] * (before[i + r] - beforeHead[12 + r])
            to += prev[h + c * 4 + r] * (P[i + r] - prev[h + 12 + r])
          }
          const local = lerp(from, to, u)
          for (let r = 0; r < 3; r++) drawn[i + r] += cur[h + c * 4 + r] * local
        }
      }
      tail.clearEquipment(drawn, cur)
      for (let k = 0; k < PONYTAIL_POINTS; k++) {
        const o = BONE_FLOATS + SCENE_TAIL + k * 4
        block[o] = drawn[k * 3]
        block[o + 1] = drawn[k * 3 + 1] - carry
        block[o + 2] = drawn[k * 3 + 2]
      }
    },
  }
}

// ---------------------------------------------------------------- working muscle

/** Offsets of the two muscle rows in the chalk palette (`chalkPalette`). */
const PRIMARY = 8
const SUPPORTING = 24
/** Where the palette says how far the working muscle has faded out (`paint.marker.w`). */
const FADE = 7
/** Where it says how strongly a supporting muscle is tinted (`paint.hatch.w`). At 0 it is hatched. */
const TINT = 67
/** A supporting muscle's share of the marker at full glow. */
export const SUPPORTING_TINT = 0.5
/** Below this the muscles are at rest. */
const RESTING = 0.005

/**
 * The glow fades the pigment, never the muscle flags: the shader draws a dark edge where a mask
 * times its flag nears 0.46, so a flag between 0 and 1 would stain the thigh.
 */
function writeInk(palette: Float32Array, ink: Ink, glow: number) {
  const lit = glow > RESTING
  CHALK_MUSCLE_REGIONS.forEach((name, i) => {
    palette[PRIMARY + i] = Number(lit && ink.primary.includes(name))
    palette[SUPPORTING + i] = Number(lit && ink.supporting.includes(name))
  })
  // Keep payoff slightly under 1 so material stays in 11..13 (zero .999 outline jump); demos pass 0.
  palette[FADE] = Math.max(1 - glow, 0.002)
  palette[TINT] = SUPPORTING_TINT * glow
}

// ---------------------------------------------------------------- the player

/** One motion at one moment. */
interface Moment {
  clip: Clip
  time: number
  shift: number
  /** Its glow by motion time. */
  effort: Track
  /** Set by a tap: whether its ball was in the air. It then stays so for the whole blend. */
  flying?: boolean
  /** Set by a tap: whether its stick had the ball. Its shot then leaves with the stick. */
  carrying?: boolean
  /** How far it has faded into the board, 0 (drawn in full) to 1. */
  gone: number
}
/**
 * A shot whose `y` has become `off`: how far it centres from the athlete's hips. `venue` is how
 * much of the sport's court it shows: it comes and goes with the camera.
 */
type Framing = Omit<Shot, 'y'> & { off: number; venue: number }

interface Sample {
  /** The outgoing motion, while two blend. */
  a: Moment | null
  b: Moment
  u: number
  /** The hop that joins the two, and how far through it the athlete is. */
  step?: Step
  /** Where the hips are along the run. */
  here: number
  framing: Framing
}

/** What a tap interrupted: its motion keeps moving at `rate` while the next one blends in. */
interface Interrupted extends Moment {
  rate: number
  framing: Framing
  /**
   * Nothing can blend from this athlete: they have left the picture, are under the water or down
   * on the grass, or are upside down in the air. They fade where they are.
   */
  out: boolean
}

const ENTRY = 0.3
const ENTRY_CAMERA = 0.72
/** After such a tap: what is still in the picture fades out, then the next motion fades in. */
const CLEAR = 0.1
const APPEAR = 0.17

/**
 * When a move has the body too far over to blend into someone standing, in its own seconds. The head
 * would swing over a metre in one frame.
 */
const UPENDED: Partial<Record<ClipId, readonly [number, number]>> = {
  back_tuck: [0.9, 1.65],
  block_dive: [1.25, Infinity],
  roundhouse: [0.9, 1.2],
}
const upended = ({ clip, time }: Moment) => {
  const [from, to] = UPENDED[clip.id] ?? [Infinity, Infinity]
  return time >= from && time < to
}

const hipsAt = (m: Moment) => m.clip.hips(wrap(m.clip, m.time)) + m.shift

function momentOf(s: Segment, t: number): Moment {
  const clip = loadClip(s.clip)
  const time = s.time(t)
  const effort = (time < clip.duration && s.landing) || s.effort || clip.effort
  return { clip, time, shift: s.shift, effort, gone: s.gone?.(time) ?? 0 }
}

/**
 * The muscles lit at one moment, and how brightly. While two motions that light different
 * muscles blend, the stronger one shows by as much as it leads, so the muscles only change over
 * at a glow of 0 and none snaps on or off.
 */
function glowOf({ a, b, u }: Sample): { ink: Ink; glow: number } {
  const of = (m: Moment) => m.effort(wrap(m.clip, m.time))
  if (!a) return { ink: b.clip.ink, glow: sat(of(b)) }
  const from = (1 - u) * of(a)
  const to = u * of(b)
  if (a.clip.ink === b.clip.ink) return { ink: b.clip.ink, glow: sat(from + to) }
  return { ink: (from > to ? a : b).clip.ink, glow: sat(Math.abs(from - to)) }
}

function framingOf(m: Moment): Framing {
  const time = wrap(m.clip, m.time)
  const { y, ...shot } = m.clip.shot(time)
  return { ...shot, off: y - m.clip.hips(time), venue: Number(!m.clip.loop) }
}

function mixFraming(a: Framing, b: Framing, u: number): Framing {
  return {
    yaw: lerp(a.yaw, b.yaw, u),
    pitch: lerp(a.pitch, b.pitch, u),
    z: lerp(a.z, b.z, u),
    height: lerp(a.height, b.height, u),
    width: lerp(a.width, b.width, u),
    off: lerp(a.off, b.off, u),
    venue: lerp(a.venue, b.venue, u),
  }
}

function sampleChain(chain: readonly Segment[], t: number, from: Interrupted | null): Sample {
  if (from?.out && t < CLEAR) {
    // A body in the air keeps turning as it goes. One that has left stands still.
    const time = from.time + (upended(from) ? from.rate * t : 0)
    const b = { ...from, time, gone: Math.max(from.gone, smooth(0, CLEAR, t)) }
    return { a: null, b, u: 1, here: hipsAt(b), framing: from.framing }
  }
  let i = 0
  let j = 0
  while (i < chain.length - 1 && t >= chain[i + 1].at) i++
  while (j < chain.length - 1 && t >= chain[j + 1].cameraAt) j++
  const b = momentOf(chain[i], t)
  if (from?.out) b.gone = Math.max(b.gone, 1 - smooth(CLEAR, CLEAR + APPEAR, t))
  let a: Moment | null = null
  let u = 1
  let step: Sample['step']
  if (i) {
    const { at, blend, hop: height = 0, pivot, runs } = chain[i]
    u = smooth(at, at + blend, t)
    if (u < 1) a = momentOf(chain[i - 1], t)
    if (a && (height || pivot)) step = { height, x: (t - at) / blend, pivot, runs }
  } else if (from && !from.out && t < ENTRY) {
    u = smooth(0, ENTRY, t)
    a = { ...from, time: from.time + from.rate * t }
  }
  const here = a ? lerp(hipsAt(a), hipsAt(b), u) : hipsAt(b)
  // The camera rides on the hips. Its offset from them eases on its own, slower clock.
  let framing = framingOf(momentOf(chain[j], t))
  if (j) {
    const k = smooth(chain[j].cameraAt, chain[j].cameraAt + chain[j].cameraBlend, t)
    if (k < 1) framing = mixFraming(framingOf(momentOf(chain[j - 1], t)), framing, k)
  } else if (from && !from.out && t < ENTRY_CAMERA) {
    framing = mixFraming(from.framing, framing, smooth(0, ENTRY_CAMERA, t))
  }
  return { a, b, u, step, here, framing }
}

/** Writes a row-major 4x4 to `block` as the shader's column-major one. */
function writeMatrix(block: Float32Array, offset: number, m: Rows | null) {
  for (let col = 0; col < 4; col++)
    for (let row = 0; row < 4; row++) block[offset + col * 4 + row] = m ? m[row][col] : 0
}

const identity = (): number[][] => [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => Number(r === c)))

/** A hand as axes: across the knuckles, out of the palm and along the fingers. */
const handOf = ({ joints: j }: FrameInputs, s: 'l' | 'r' = 'r') =>
  basis(
    sub(mix(j[`middle_01_${s}`], j[`ring_01_${s}`], 0.5), j[`hand_${s}`]),
    sub(j[`index_01_${s}`], j[`pinky_01_${s}`])
  )

/** Where `from`'s prop is once the hand that holds it has moved to its place in `to`. */
function carried(from: FrameInputs, to: FrameInputs): number[][] {
  const [H, K] = [handOf(from), handOf(to)]
  const move = (v: Vec3): Vec3 =>
    [0, 1, 2].map((r) => K.reduce((sum, axis, i) => sum + axis[r] * dot(H[i], v), 0)) as Vec3
  const M = from.propM!
  const col = (c: number): Vec3 => [M[0][c], M[1][c], M[2][c]]
  const at = move(sub(col(3), from.joints.hand_r))
  const axes = [0, 1, 2].map((c) => move(col(c)))
  return [
    ...[0, 1, 2].map((r) => [axes[0][r], axes[1][r], axes[2][r], to.joints.hand_r[r] + at[r]]),
    [0, 0, 0, 1],
  ]
}

/** `m` scaled about `centre` in its own frame. */
function scaled(m: number[][], k: number, [x, y, z]: Vec3): number[][] {
  return m.map((row, i) =>
    i === 3
      ? row
      : [
          row[0] * k,
          row[1] * k,
          row[2] * k,
          row[3] + (1 - k) * (row[0] * x + row[1] * y + row[2] * z),
        ]
  )
}

const PROP2_MATRIX = PROP_MATRIX + 16
/** Hips this low are on the ground: every finish that stays on its feet keeps them higher. */
const LYING = 0.3
/** The scene's equipment flag for a place whose floor ends over water (`scene.flags.x`). */
const OVER_WATER = 3
/** How high the water of a place stands, where it has any. */
const waterOf = (env: EnvKind): number | null => (env === 'swim_block' ? VENUE[env].water : null)
/** Balls that are not in the hands, up to this motion time: a blend leaves them on their own path. */
const FLIES_UNTIL: Partial<Record<ClipId, number>> = {
  soccer_strike: Infinity,
  volleyball_spike: Infinity,
  gridiron_catch: 1,
  layout_grab: 1.33,
}
const inFlight = ({ clip, time, flying }: Moment) => flying ?? time < (FLIES_UNTIL[clip.id] ?? 0)
/** What is put away before the arms come up to the base, which would hold it across the face. */
const PUT_AWAY: Partial<Record<ClipId, readonly [number, number]>> = {
  slap_shot: [1.9, 2.1],
  golf_drive: [1.74, 1.94],
  cricket_drive: [1.74, 1.94],
  field_hockey_hit: [1.74, 1.94],
  lacrosse_shot: [1.74, 1.94],
}
const stillOut = ({ clip, time }: Moment) => {
  const away = PUT_AWAY[clip.id as ClipId]
  return away ? 1 - smooth(...away, time) : 1
}
/** A tap on the move that is playing: its stick and ball leave before the new ones come in. */
const replays = ({ a, b }: Sample) =>
  a !== null && a.clip === b.clip && Boolean(a.clip.motion.consts.prop2 || a.clip.id in FLIES_UNTIL)
/** The first of two things goes in the first half of a blend, and the second comes in the last. */
const handover = (u: number) => (u < 0.5 ? 1 - smooth(0, 0.4, u) : smooth(0.6, 1, u))
/** Then the hands turn over between the two grips, while there is nothing in them to flip. */
const emptyHands = (u: number) => smooth(0.2, 0.62, u)
/** Where the hands hold each prop, in its own frame: it grows from and shrinks into them. */
const HELD_AT: Partial<Record<Exclude<PropKind, null>, Vec3>> = {
  kettlebell: [0, 0, 0.2],
}
/** The middle of the ball while the lacrosse stick carries it, in the stick's frame. */
const POCKET: Vec3 = [0, -0.015, 0.63]
const placed = (m: number[][], p: Vec3) =>
  m.slice(0, 3).map((r) => r[0] * p[0] + r[1] * p[1] + r[2] * p[2] + r[3])
const inPocket = ({ propM, prop2M }: { propM?: number[][] | null; prop2M?: number[][] | null }) =>
  Boolean(propM && prop2M) &&
  Math.hypot(...placed(propM!, POCKET).map((v, i) => v - prop2M![i][3])) < 0.02
const carriesBall = ({ carrying }: Moment, frame: FrameInputs) => carrying ?? inPocket(frame)
/** The shader trims fingers that cut into these handles. */
const GRIP: Partial<Record<Exclude<PropKind, null>, number>> = {
  kettlebell: 1,
  barbell: 2,
}
/** Places with a ground that isn't the floor's flat line. */
const OWN_GROUND: ReadonlySet<EnvKind> = new Set<EnvKind>([
  'grass_course',
  'dojo_mat',
  'wrestling_mat',
  'panel_mat',
  'swim_block',
])

/** A moving part of a place: where it is now, and the point it shrinks into after a tap. */
interface Part {
  m: number[][]
  at: Vec3
}
/** Turned by `a` about the y axis, with what was at `at` now at `to`. */
const swung = (a: number, at: Vec3, to: Vec3): number[][] => {
  const [c, s] = [Math.cos(a), Math.sin(a)]
  return [
    [c, 0, s, to[0] - c * at[0] - s * at[2]],
    [0, 1, 0, to[1] - at[1]],
    [-s, 0, c, to[2] + s * at[0] - c * at[2]],
    [0, 0, 0, 1],
  ]
}

/**
 * One half of the board, `s` 1 for the upper. The foot folds it away from the middle within a frame.
 * Then it flies, turning, and lies down flat.
 */
function boardHalf(t: number, s: 1 | -1): Part {
  const { board, half, hit } = VENUE.dojo_mat
  const [x, y, z] = board
  const r = half[2] / 2
  const at: Vec3 = [x, y, z + s * r]
  const a = Math.max(0, t - hit)
  const SNAP = 0.015
  const OPEN = 1.05
  const b = Math.max(0, a - SNAP)
  const [out, up] = s > 0 ? [0.9, 1.5] : [1.3, -0.5]
  const from = z + s * r * (2 - Math.cos(OPEN))
  const lands = (up + Math.sqrt(up * up + 19.62 * (from - half[0]))) / 9.81
  const c = Math.min(b, lands)
  const fold = OPEN * Math.min(1, a / SNAP)
  const spin = ((s > 0 ? 2.5 : 1.5) * Math.PI - OPEN) * (c / lands)
  const to: Vec3 = [
    x + r * Math.sin(fold) + out * (c + 0.08 * (1 - Math.exp(-12 * (b - c)))),
    y,
    z + s * r * (2 - Math.cos(fold)) + up * c - 4.905 * c * c,
  ]
  return { at, m: swung(-s * (fold + spin), at, to) }
}

/**
 * The splash and its ripple, from when the hands reach the water. Every drop is drawn where its own
 * throw takes it: a point's height in the mesh is its speed, so one matrix throws them all, and what
 * was thrown lower falls back first. `size` is how far out and up it goes.
 */
function splash(t: number, { entry, y, size, water }: (typeof VENUE)['swim_block']) {
  const a = t - entry
  const wet = a > 0
  const out = size * (1 - Math.exp(-9 * a))
  const grow = 0.3 + 1.6 * (1 - Math.exp(-3 * a))
  const at = (w: number, h: number, z: number): Part => ({
    at: [0, 0, 0],
    m: [
      [wet ? w : 0, 0, 0, 0],
      [0, wet ? w : 0, 0, y],
      [0, 0, wet ? h : 0, wet ? z : 0],
      [0, 0, 0, 1],
    ],
  })
  // The rings stand up out of the water, and go as they sink back into it.
  return [
    at(out, a * Math.sqrt(size), water - 0.5 * SPLASH_FALL * a * a),
    at(size * grow, 1, water + 0.012 - 0.045 * a),
  ]
}
/** Metres a second squared: twice a real drop's, so the splash is over before the picture is. */
const SPLASH_FALL = 22
/** The dummy's own sample, used again every frame. */
let dummyFrame: FrameInputs | undefined
/**
 * What moves in a place by itself, on the bones of the two props: it fades with the place, and is not
 * in anyone's hands. By the finish's own clock.
 */
const MOVING: Partial<Record<Exclude<EnvKind, null>, (t: number) => Part[]>> = {
  dojo_mat: (t) => [boardHalf(t, 1), boardHalf(t, -1)],
  // The motion carries the dummy, so that the arms and what they hold can't part.
  wrestling_mat: (t) => {
    const { motion } = loadClip('double_leg')
    return [
      {
        m: sampleMotion(motion, t, (dummyFrame ??= createFrameInputs(motion))).propM!,
        at: [0, 0, 0],
      },
    ]
  },
  swim_block: (t) => splash(t, VENUE.swim_block),
}
/** The hoop fades out before the camera could turn behind its board. */
const HOOP_YAW = { full: -111, gone: -92 } as const

/** Only General Fitness carries them, so only its athletes load them. */
const loadBags = () => require('../../liveMoves/bags') as typeof import('../../liveMoves/bags')

export interface PayoffSequenceOptions {
  sport: Sport | string
  /** The sport's training category, 1 to 4. Unused for basketball. */
  categoryId?: number | null
  athlete?: Athlete
  /** Hold one pose for each phase instead of moving. */
  reduceMotion?: boolean
  /** Told whenever the phase, the beat or the cue changes. */
  onChange?: (info: PayoffPhaseInfo) => void
  /** False leaves the female athlete's ponytail to the caller, which must write it itself. */
  tail?: boolean
}

export type PayoffSequencePlayer = ReturnType<typeof createPayoffSequencePlayer>

export function createPayoffSequencePlayer({
  sport,
  categoryId,
  athlete = 'standard',
  reduceMotion = false,
  onChange,
  tail: hasTail = true,
}: PayoffSequenceOptions) {
  const chainId = payoffChainFor(sport, categoryId)
  const chain = CHAINS[chainId]
  const female = athlete === 'female'
  for (const s of chain.open) loadClip(s.clip)
  const open = chain.apart ? standAtStart(chain.open) : chain.open

  const landingAt = LAND - chain.sharpenFrom
  const sharpen = chain.open.slice(2).map((s, i): Segment => {
    const back = (t: number) => t - chain.sharpenFrom
    return i === 0
      ? {
          ...first(s.clip, (t) => s.time(t + chain.sharpenFrom)),
          shift: s.shift,
          gone: s.gone,
        }
      : {
          ...s,
          at: back(s.at),
          cameraAt: back(s.cameraAt),
          time: (t) => s.time(t + chain.sharpenFrom),
        }
  })
  const chains: Record<PayoffPhaseInfo['mode'], readonly Segment[]> = {
    open,
    build: [first(chain.open[0].clip, chain.build)],
    train: [first(chain.open[1].clip, chain.train)],
    sharpen,
  }

  // The apparatus belongs to one motion: the hoop to the dunk, the box to the box jump.
  const envClip = chain.env === 'box' ? loadClip('box_jump') : null
  const envM = (envClip?.motion.consts.envM ?? identity()).map((row) => row.slice())
  let envDims = envClip?.motion.consts.envDims ?? null
  if (envDims) {
    // The demo's box is 82 cm deep and reaches back past the athlete's feet. This one starts in front.
    const [width, , ...rest] = envDims
    envDims = [width, BOX.half, ...rest]
    envM[1][3] += BOX.y
  }
  const consts: ClipConsts = {
    ...loadClip(chain.open[0].clip).motion.consts,
    clip: `payoff_${chainId}`,
    // The barbell is drawn as the apparatus, so that it can fade.
    prop: chain.env === 'loaded_bar' ? null : chain.prop,
    prop2: chain.prop2 ?? null,
    opens: chain.opens,
    env: chain.env,
    envM,
    envDims,
  }
  /** What a motion holds here, or null. */
  const heldIn = ({ clip }: Moment): PropKind => {
    const { prop } = clip.motion.consts
    // A performance's file only says it holds something. The chain says what.
    if (!clip.loop) return prop && chain.prop
    return prop !== null && (prop === chain.prop || prop === chain.opens) ? prop : null
  }
  const holdsProp = (m: Moment) => heldIn(m) !== null

  const poseA = createFrameInputs(loadClip('bodyweight_squat').motion)
  const poseB = createFrameInputs(loadClip('bodyweight_squat').motion)
  const blended = createFrameInputs(loadClip('bodyweight_squat').motion)
  const bags = chain.bags ? loadBags() : null
  const block = new Float32Array(BLOCK_FLOATS + (bags ? bags.BAG_BONES * 16 : 0))
  const tail = female && hasTail ? createTailClock() : null
  let aspect = 1

  let isStill = reduceMotion
  let mode: PayoffPhaseInfo['mode'] = 'open'
  let pending: PayoffPhaseInfo['mode'] | null = null
  let heldPhase: PayoffPhase = 'build'
  let from: Interrupted | null = null
  let clock = 0
  let hostTime = NaN
  /** Settle the ponytail on the next frame: nothing led up to it. */
  let cut = true
  let ink: Ink = BASE
  let glow = 0
  /** The tail's run along Y, and what the last frame drew, to tell motion from blending. */
  let carry = 0
  let previous: Sample | null = null
  /** Which way round each bone turns in the blend out of a tap. */
  const ways: Ways = new Map()
  const hands: Hands = [[], []]
  /** The last frame held the opening's piece, not the sport's own. */
  let opening = false

  function getPhaseInfo(): PayoffPhaseInfo {
    const part = (a: number, b: number, t: number) => sat((t - a) / (b - a))
    const alone = (phase: PayoffPhase, full: number) =>
      PAYOFF_PHASES.map((p) => (p === phase ? full : 0)) as [number, number, number]
    if (isStill)
      return {
        mode,
        phase: heldPhase,
        beat: 'hold',
        cue: heldPhase,
        progress: alone(heldPhase, 1),
      }
    const now = pending ?? mode
    const t = pending ? 0 : clock
    const beatAt = (at: number) =>
      chain.beats.reduce((name, [s, b]) => (at >= s ? b : name), chain.beats[0][1])
    const landed: Omit<PayoffPhaseInfo, 'mode'> = {
      phase: 'build',
      beat: 'land',
      cue: 'ready',
      progress: [1, 0, 0],
    }
    if (now === 'open') {
      if (t >= LAND) return { mode: now, ...landed }
      const { train, sharpen: third } = PAYOFF_TIMES
      const phase = t < train ? 'build' : t < third ? 'train' : 'sharpen'
      return {
        mode: now,
        phase,
        beat: beatAt(t),
        cue: phase,
        progress: [part(0, train, t), part(train, third, t), part(third, LAND, t)],
      }
    }
    if (now === 'sharpen') {
      if (t >= landingAt) return { mode: now, ...landed }
      const beat = beatAt(Math.max(PAYOFF_TIMES.sharpen, t + chain.sharpenFrom))
      return {
        mode: now,
        phase: now,
        beat,
        cue: now,
        progress: alone(now, part(0, landingAt, t)),
      }
    }
    const beat = beatAt(now === 'build' ? 0 : PAYOFF_TIMES.train)
    return { mode: now, phase: now, beat, cue: now, progress: alone(now, 1) }
  }

  let told = getPhaseInfo()
  function tell() {
    const info = getPhaseInfo()
    const changed =
      info.phase !== told.phase ||
      info.beat !== told.beat ||
      info.cue !== told.cue ||
      info.mode !== told.mode
    told = info
    if (changed) onChange?.(info)
  }

  const now = (at = clock) => sampleChain(chains[mode], at, from)

  /** Past the edge of the picture, under the water, down on the grass, or upside down in the air. */
  function hasLeft({ b, framing: { yaw, off, width, height } }: Sample) {
    const across = Math.abs(off * Math.sin((yaw * Math.PI) / 180))
    if (b.clip.loop) return false
    const under = b.clip.high(wrap(b.clip, b.time)) < (waterOf(chain.env) ?? LYING)
    return under || upended(b) || across > Math.max(width, height * aspect) / 2
  }

  /** Leave whatever is playing, mid-motion, and blend into the next chain. */
  function enter(next: PayoffPhaseInfo['mode']) {
    const s = now()
    const soon = now(clock + 1 / 60)
    const rate = soon.b.clip === s.b.clip ? (soon.b.time - s.b.time) * 60 : 1
    from = {
      ...s.b,
      flying: inFlight(s.b),
      carrying: inPocket(pose(s.b, poseB)),
      rate: Math.max(0, Math.min(3, rate)),
      framing: s.framing,
      out: hasLeft(s),
    }
    mode = next
    clock = 0
    pending = null
    ways.clear()
    hands.forEach((hand) => hand.splice(0))
  }

  function heldSample(): Sample {
    const [id, time] = chain.held[heldPhase]
    const clip = loadClip(id)
    const b: Moment = { clip, time, shift: 0, effort: clip.effort, gone: 0 }
    return { a: null, b, u: 1, here: hipsAt(b), framing: framingOf(b) }
  }

  function pose(m: Moment, out: FrameInputs): FrameInputs {
    const held = holdsProp(m)
    if (m.clip.motion.consts.prop) out.propM ??= identity()
    if (!m.clip.motion.consts.prop2) out.prop2M = null
    sampleClip(m.clip, wrap(m.clip, m.time), out)
    if (m.shift) {
      for (const name of JOINT_ORDER) out.joints[name][1] += m.shift
      if (out.propM) out.propM[1][3] += m.shift
      if (out.prop2M) out.prop2M[1][3] += m.shift
    }
    // An unheld prop leaves the pose, so a blend never mixes toward it.
    if (!held) out.propM = null
    return out
  }

  /** How much of the prop is in the hands. It never floats: it grows and shrinks there. */
  function propAmount(s: Sample): number {
    const { a, b, u } = s
    // One piece leaves the hands before the next is in them.
    if (a && holdsProp(a) && holdsProp(b) && heldIn(a) !== heldIn(b)) return handover(u)
    if (replays(s)) return handover(u)
    if (holdsProp(b)) return a && !holdsProp(a) ? smooth(0.8, 1, u) : 1
    if (!a || !holdsProp(a)) return 0
    // After a tap the arms take the short way down, so a long stick is gone before they get far.
    const tapped = a.flying !== undefined && a.clip.id in PUT_AWAY
    return 1 - smooth(0, tapped ? 0.25 : 0.65, u)
  }

  /** The same for what has been put away early. Its ball stays where it was shot. */
  function stickAmount(s: Sample, amount: number): number {
    const { a, b, u } = s
    // Only one piece shows at a time, so a blend never brings back what has been put away.
    const shown = a && holdsProp(a) && (u < 0.5 || !holdsProp(b)) ? a : b
    return amount * (holdsProp(shown) ? stillOut(shown) : 1)
  }

  /** The groceries grow out of the hands and shrink back into them, wherever a blend has the arms. */
  function writeBags({ a, b, u }: Sample, joints: FrameInputs['joints']) {
    if (!bags) return
    const [before, now] = [a, b].map((m) => m?.clip.id === 'one_trip')
    const size = !before
      ? Number(now) * (a ? smooth(0.3, 1, u) : 1)
      : now
        ? handover(u)
        : 1 - smooth(0, 0.65, u)
    const own = before && (!now || u < 0.5) ? a! : b
    bags.placeBags(joints, wrap(own.clip, own.time), size, block.subarray(BLOCK_FLOATS))
  }

  /** The corner of the net, pushed back by the ball and let go as the ball drops out of it. */
  function netPush(ball: number[][] | null, amount: number): number[][] {
    const M = identity()
    if (ball) {
      const { corner } = VENUE.soccer_goal
      const near = (ball[0][3] - corner[0]) ** 2 + (ball[2][3] - corner[1]) ** 2
      M[1][3] = Math.min(0, ball[1][3] - NET_AT) * Math.exp(-near / 0.09) * amount
    }
    return M
  }

  /** The place's own moving parts, on the finish's clock. */
  function writeMoving({ a, b, u }: Sample) {
    const parts = chain.env && MOVING[chain.env]
    const own = [b, a].filter((m): m is Moment => m?.clip.id === chain.open[2].clip)
    if (!parts || !own.length) return
    // A tap on the move that is playing: what it broke or knocked over goes before the new one comes.
    const now = own.length > 1 && u < 0.5 ? own[1] : own[0]
    const size = own.length > 1 ? handover(u) : 1
    parts(now.time).forEach(({ m, at }, i) =>
      writeMatrix(block, PROP_MATRIX + 16 * i, scaled(m, size, at))
    )
  }

  function writeEnv(s: Sample, held: number[][] | null) {
    const flags = BONE_FLOATS + 64
    block[flags] = 0
    block[BONE_FLOATS + SCENE_HAIR + 1] = 0
    let M: number[][] | null = null
    if (chain.env === 'hoop') {
      const gone = smooth(HOOP_YAW.full, HOOP_YAW.gone, s.framing.yaw)
      if (gone < 0.998) {
        M = envM
        block[BONE_FLOATS + SCENE_HAIR + 1] = gone
      }
    } else if (envClip) {
      const onto = s.b.clip === envClip
      const off = s.a?.clip === envClip
      // The box rises out of the floor before the jump, and sinks once the athlete is off it.
      const up = onto ? (s.a && !off ? smooth(0, 0.8, s.u) : 1) : off ? 1 - smooth(0.2, 1, s.u) : 0
      if (up > 0.002) {
        const shift = (onto ? s.b : s.a!).shift
        M = envM.map((row) => row.slice())
        for (const row of M.slice(0, 3)) row[2] *= up
        M[1][3] += shift
        if (up > 0.99) block[flags] = 2
      }
    } else if (chain.env === 'loaded_bar') {
      // On the way out the bar goes before the hands drop from it.
      const amount =
        s.a && holdsProp(s.a) && !holdsProp(s.b) ? 1 - smooth(0, 0.2, s.u) : propAmount(s)
      if (amount > 0.002) {
        M = held
        block[BONE_FLOATS + SCENE_HAIR + 1] = 1 - amount
      }
    } else if (chain.env) {
      // The court stands still. It comes in late in the camera's move to it and goes early in the
      // move away, before the turn could bring a net across the athlete.
      // The ice comes sooner: the skates have to be there when the feet come down on them.
      const early = chain.env === 'ice_rink' && !s.b.clip.loop && s.b.time < 1
      // After a tap on Sharpen the feet are on them before the camera is halfway there.
      const [from, to] = !early ? [0.72, 0.97] : mode === 'sharpen' ? [0.02, 0.2] : [0.35, 0.7]
      const gone = 1 - smooth(from, to, s.framing.venue)
      if (gone < 0.998) {
        M = envM
        if (chain.env === 'soccer_goal')
          writeMatrix(block, PROP2_MATRIX, netPush(held, propAmount(s)))
        writeMoving(s)
        // Past the deck's edge there is no floor to hold hands and shoes up.
        if (waterOf(chain.env) !== null) block[flags] = OVER_WATER
        block[BONE_FLOATS + SCENE_HAIR + 1] = gone
      }
    }
    writeMatrix(block, BONE_FLOATS + 44, M)
  }

  /** Fades the athlete, and what stands around them with them. */
  function writeGone({ a, b, u }: Sample) {
    const gone = a ? lerp(a.gone, b.gone, u) : b.gone
    block[BONE_FLOATS + SCENE_HAIR + 2] = gone
    const env = BONE_FLOATS + SCENE_HAIR + 1
    block[env] = Math.max(block[env], gone)
  }

  function writeCamera(s: Sample, frame: FrameInputs) {
    const { yaw, pitch, z, height, width: least, off } = s.framing
    const a = (yaw * Math.PI) / 180
    const b = (pitch * Math.PI) / 180
    const x = Math.cos(a)
    const y = Math.sin(a)
    const slope = Math.sin(b)
    const vertical = Math.cos(b)
    const width = Math.max(least, height * aspect)
    const up: Vec3 = [-y * slope, x * slope, vertical]
    // A tilted camera sees a far start higher or lower: a sport's camera climbs with its run-up.
    const climb = chain.apart ? x * slope * s.here : 0
    block.set(
      [
        x,
        y,
        0,
        (s.here + off) * y,
        y * vertical,
        -x * vertical,
        slope,
        z + climb,
        ...up,
        2 / width,
      ],
      BONE_FLOATS
    )
    // The ground line runs under the nearer shoe.
    const near = Math.min(
      ...[frame.joints.ball_l, frame.joints.ball_r].map((p) => p[0] * up[0] + p[1] * up[1])
    )
    block[BONE_FLOATS + 66] = near - 0.09 * slope + width * 0.004
    // Where the sport brings its own ground, the chalk line under the shoes gives way to it.
    const own = OWN_GROUND.has(chain.env) ? 1 - block[BONE_FLOATS + SCENE_HAIR + 1] : 0
    // The line goes with the athlete when they fade.
    block[BONE_FLOATS + 67] =
      width *
      0.34 *
      (1 - (block[BONE_FLOATS + 44] ? own : 0)) *
      (1 - block[BONE_FLOATS + SCENE_HAIR + 2])
  }

  /** The hips' real travel this frame, without the slide from one motion's place to another's. */
  function trackCarry(s: Sample) {
    if (previous) {
      const earlier = [previous.a, previous.b]
      const travel = (m: Moment) => {
        // A motion that blends into itself was there twice: the copy nearest in time is this one.
        const was = earlier
          .filter((e): e is Moment => e?.clip === m.clip && e.shift === m.shift)
          .sort((p, q) => Math.abs(p.time - m.time) - Math.abs(q.time - m.time))[0]
        if (!was) return 0
        const step = hipsAt(m) - hipsAt(was)
        // A motion that travels jumps back when it loops.
        return Math.abs(step) < 0.3 ? step : 0
      }
      const real = s.a ? lerp(travel(s.a), travel(s.b), s.u) : travel(s.b)
      carry -= s.here - previous.here - real
    }
    previous = s
  }

  function draw(s: Sample, dt: number): Float32Array {
    let frame = pose(s.b, poseB)
    let row = rollAt(s.b.clip, wrap(s.b.clip, s.b.time))
    // Whose prop is in the hands: two different ones never mix.
    let kind = heldIn(s.b)
    let carries = false
    if (s.a) {
      const before = pose(s.a, poseA)
      const was = heldIn(s.a)
      const after = frame
      // The moves themselves are drawn as they were approved: only a tap can meet any two poses.
      const tapped = from !== null && clock < ENTRY
      const again = replays(s)
      const whole = tapped && s.a.clip.id in PUT_AWAY
      frame = blendPose(
        before,
        after,
        s.u,
        blended,
        s.step,
        tapped ? ways : undefined,
        whole ? hands : undefined,
        again ? emptyHands(s.u) : s.u
      )
      if (again) {
        const [source, moment] = s.u < 0.5 ? [before, s.a] : [after, s.b]
        // It stays with its own hands: two swings can face opposite ways, and mixing them flips it.
        if (source.propM) frame.propM = inFlight(moment) ? source.propM : carried(source, frame)
        frame.prop2M = source.prop2M
        carries = carriesBall(moment, source)
      } else if (!kind || (was && was !== kind && s.u < 0.5)) {
        kind = was
        if (before.propM) frame.propM = inFlight(s.a) ? before.propM : carried(before, frame)
        // The ball it met goes with it, along its own path.
        frame.prop2M = before.prop2M
        carries = carriesBall(s.a, before)
      } else if (was !== kind && after.propM) {
        frame.propM = inFlight(s.b) ? after.propM : carried(after, frame)
        carries = carriesBall(s.b, after)
      }
      if (kind !== chain.prop) frame.prop2M = null
      row = mixRolls(rollAt(s.a.clip, wrap(s.a.clip, s.a.time)), row, s.u)
    }
    if (female) narrow(frame.joints)
    adapt(frame, [row], 0, block)
    writeBags(s, frame.joints)
    const amount = propAmount(s)
    const out = stickAmount(s, amount)
    const held = frame.propM && out > 0.002 ? frame.propM : null
    const grip = (kind && HELD_AT[kind]) || ([0, 0, 0] as Vec3)
    const size = chain.env === 'loaded_bar' ? 1 : out
    const stick = held && scaled(held, size, grip)
    writeMatrix(block, PROP_MATRIX, stick)
    const shows = replays(s) ? handover(s.u) : amount
    let ball = frame.prop2M && chain.prop2 && shows > 0.002 ? frame.prop2M : null
    // A ball in the pocket goes where the stick goes, through a blend too, until it is shot.
    if (ball && stick && carries && kind === 'crosse') {
      const at = placed(stick, POCKET)
      ball = ball.map((row, i) => (i < 3 ? [row[0], row[1], row[2], at[i]] : row))
    }
    writeMatrix(block, PROP2_MATRIX, ball && scaled(ball, shows, [0, 0, 0]))
    block[BONE_FLOATS + 65] = (amount > 0.999 && kind && GRIP[kind]) || 0
    opening = kind !== null && kind === chain.opens
    writeEnv(s, frame.propM)
    writeGone(s)
    writeCamera(s, frame)

    ;({ ink, glow } = glowOf(s))
    // A held pose has no arc to pulse through: build and train hold lit, sharpen holds clean.
    if (isStill) glow = heldPhase === 'sharpen' ? 0 : 1

    if (cut || Number.isNaN(dt)) {
      carry = 0
      previous = null
    }
    trackCarry(s)
    tail?.write(block, cut ? NaN : dt, carry)
    cut = false
    return block
  }

  block.set(consts.envDims ?? [0, 0, 0, 0], BONE_FLOATS + 60)
  block[BONE_FLOATS + SCENE_HAIR] = female ? 1 : 0

  const createRenderer: CreateFigureRenderer<Float32Array> = (device, opts) => {
    aspect = opts.width / opts.height
    const renderer = createChalkRenderer(device, opts, consts, athlete, false, bags?.bagScene())
    if (!opts.palette) throw new Error('Chalk-Cel needs a palette')
    let base = opts.palette
    const live = new Float32Array(base.length)
    return {
      ...renderer,
      setPalette(palette) {
        base = palette
      },
      // The working muscle changes every frame: one small uniform write ahead of each draw.
      render(target, packed) {
        live.set(base)
        writeInk(live, ink, glow)
        renderer.setPalette(live)
        renderer.hold(opening)
        renderer.render(target, packed)
      },
    }
  }

  return {
    chain: chainId,
    athlete,
    /** The canvas's prop and apparatus, for its mesh and grip grid. */
    consts,
    createRenderer,
    /** Drawing width over height. The renderer sets it from its canvas. */
    setAspect(value: number) {
      if (value > 0 && Number.isFinite(value)) aspect = value
    },
    /**
     * The draw block at the host's clock (`ExerciseFigure`'s animation time). Only its forward
     * steps count, so a pause holds the moment and a restarted clock carries on from it. The
     * array is reused by the next call.
     */
    packed(tSeconds: number): Float32Array {
      if (isStill) {
        cut = true
        tell()
        return draw(heldSample(), NaN)
      }
      const step = tSeconds - hostTime
      hostTime = tSeconds
      const dt = step > 0 ? Math.min(step, 0.1) : 0
      clock += dt
      let s = now()
      // A tap waits for a blend in progress to finish: three motions never mix.
      if (pending && !s.a) {
        enter(pending)
        s = now()
      }
      // The next motion starts afresh behind the fade.
      if (from?.out && clock >= CLEAR && clock - dt < CLEAR) cut = true
      tell()
      return draw(s, dt)
    },
    /**
     * The sport's own move alone, at a moment of the opening's clock, whatever is playing. Ask for
     * moments in order: a jump back, or of more than a tenth of a second, settles the ponytail again.
     */
    moveAt(tSeconds: number): Float32Array {
      const at = tSeconds - chain.sharpenFrom
      const dt = mode === 'sharpen' && !from ? at - clock : NaN
      mode = 'sharpen'
      from = null
      pending = null
      clock = at
      if (!(dt >= 0 && dt <= 0.1)) cut = true
      return draw(now(), dt)
    },
    /** The muscles of the last frame, and how brightly they glow. */
    getInk: () => ({ ...ink, glow }),
    getPhaseInfo,
    /** Show one phase: `build` and `train` loop, `sharpen` plays once and lands in the base. */
    selectPhase(phase: PayoffPhase) {
      if (isStill) heldPhase = phase
      else pending = phase
      tell()
    },
    /** Play the opening again. Under Reduce Motion there is nothing to play. */
    replay() {
      if (isStill) return
      pending = 'open'
      tell()
    },
    /** Turning it off starts the opening. */
    setReduceMotion(value: boolean) {
      if (value === isStill) return
      if (value) heldPhase = getPhaseInfo().phase
      isStill = value
      mode = 'open'
      pending = null
      from = null
      clock = 0
      hostTime = NaN
      cut = true
      tell()
    },
  }
}
