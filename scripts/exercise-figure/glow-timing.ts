/**
 * Proposes when each clip's muscles work, from the recorded motion (docs/muscle-glow/SPEC.md).
 *
 *   bun scripts/exercise-figure/glow-timing.ts                  # one report line per lit clip
 *   bun scripts/exercise-figure/glow-timing.ts --clips jog,rdl  # with the pose at each point
 *   bun scripts/exercise-figure/glow-timing.ts --table          # entries for effortByClip.ts
 *   bun scripts/exercise-figure/glow-timing.ts --diff           # where the table differs
 *
 * Each clip has a recipe: the signal that follows its effort, and what a pause at either end of
 * it means. The script finds the drives, pauses, flights and releases in that signal. Where it
 * can't, the recipe is `byHand` and lists them, with the reason. Either way `curve` turns them
 * into a glow that builds up and eases off, so every clip fades alike. Fast drills are `building`:
 * one slow build over several strides.
 *
 * The table is what the app uses, and a test compares it with this script. To correct a clip,
 * make its recipe `byHand` and copy its line from `--table`.
 */
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import type { Effort, EffortKind, GlowCurve } from '../../lib/exerciseFigure/chalk/effort'
import { EFFORT_BY_CLIP } from '../../lib/exerciseFigure/chalk/effortByClip'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  sampleMotion,
} from '../../lib/exerciseFigure/motion'
import type { FrameInputs, Vec3 } from '../../lib/exerciseFigure/types'

/** Brightness while lowering, and of a stretch. */
const DIM = 0.4
const SOFT = 0.5
/** Seconds the glow takes to ease off, where there is room. A long way back takes half its time. */
const EASE = 0.6
/** The least time to ease off before the other side starts. That side starts later if it can. */
const HANDOVER = 0.45
/** The least seconds from dark to full. A quicker push or landing starts to glow just before it. */
const RISE = 0.4
/** A pose this short, in seconds, is not worth showing. */
const BRIEF = 0.15
/** A fast drill: the seconds one build should last, how dim it starts, and when it is full. */
const BUILD = 3.2
const LOW = 0.3
const BUILT = 0.75
/** A signal this close to either end of its range is pausing there. */
const PAUSE = 0.08
/** Seconds the load must be off for the glow to go out: it takes two fades to show. */
const REST = 0.45
/** Share of the loop with both sides out, where one hands over to the other. */
const GAP = 0.02
/** Samples a loop. */
const N = 480

type Side = 'l' | 'r'
type Signal = (f: FrameInputs) => number
type Range = readonly [from: number, to: number]

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const length = (a: Vec3) => Math.hypot(...a)
const distance = (a: Vec3, b: Vec3) => length(sub(a, b))
/** Degrees at `mid` between the lines to `a` and `b`. */
function angle(a: Vec3, mid: Vec3, b: Vec3): number {
  const [u, v] = [sub(a, mid), sub(b, mid)]
  const cos = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (length(u) * length(v))
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI
}

// What the joints show. Every signal grows along the drive.
const knee = ({ joints: j }: FrameInputs, s: Side) =>
  angle(j[`thigh_${s}`], j[`calf_${s}`], j[`foot_${s}`])
const hip = ({ joints: j }: FrameInputs, s: Side) => angle(j.neck_01, j.pelvis, thighEnd(j, s))
/** The knee, moved so the thigh starts at the middle of the hips. */
const thighEnd = (j: Record<string, Vec3>, s: Side): Vec3 => {
  const d = sub(j[`calf_${s}`], j[`thigh_${s}`])
  return [j.pelvis[0] + d[0], j.pelvis[1] + d[1], j.pelvis[2] + d[2]]
}
const elbow = ({ joints: j }: FrameInputs, s: Side) =>
  angle(j[`upperarm_${s}`], j[`lowerarm_${s}`], j[`hand_${s}`])
const reach = ({ joints: j }: FrameInputs, s: Side) => distance(j[`hand_${s}`], j[`upperarm_${s}`])
const footHeight = ({ joints: j }: FrameInputs, s: Side) =>
  Math.min(j[`ball_${s}`][2], j[`foot_${s}`][2])
const bothSides = (part: (f: FrameInputs, s: Side) => number): Signal => {
  return (f) => (part(f, 'l') + part(f, 'r')) / 2
}

const hipHeight: Signal = (f) => f.joints.pelvis[2]
const chestHeight: Signal = (f) => f.joints.spine_05[2]
const handHeight = bothSides(({ joints: j }, s) => j[`hand_${s}`][2])
/** How far back the hands are. The athlete faces -y. */
const handsBack = bothSides(({ joints: j }, s) => j[`hand_${s}`][1])
/** Down past the hips and then back, as the hands go on a ski pull. */
const handsDownAndBack: Signal = (f) => handsBack(f) - handHeight(f)
const upright: Signal = ({ joints: j }) => angle(j.neck_01, j.pelvis, below(j.pelvis))
const below = (p: Vec3): Vec3 => [p[0], p[1], p[2] - 1]
const handsAway = bothSides(reach)
const handsClose: Signal = (f) => -handsAway(f)
const elbowsOpen = bothSides(elbow)
const kneesBent: Signal = (f) => -bothSides(knee)(f)
const legsRaised: Signal = (f) => -bothSides(hip)(f)
const rightHandAway: Signal = (f) => reach(f, 'r')
const rightHandClose: Signal = (f) => -reach(f, 'r')
/** The higher thigh: a knee drive. */
const kneeDrive: Signal = (f) => -Math.min(hip(f, 'l'), hip(f, 'r'))
const heading = ([x, y]: Vec3) => (Math.atan2(y, x) * 180) / Math.PI
/** Degrees the shoulders are turned past the hips, either way. */
function turned({ joints: j }: FrameInputs): number {
  const by = heading(sub(j.upperarm_l, j.upperarm_r)) - heading(sub(j.thigh_l, j.thigh_r))
  return ((by + 540) % 360) - 180
}
/** A pedalled crunch: how far one knee is in and the other out. */
const pedalled: Signal = (f) => Math.abs(knee(f, 'l') - knee(f, 'r'))

/**
 * Which side does the work, from the motion at the deepest point of the rep.
 * - bent: the hip that folds the most under the trunk (lunges, step-ups, hinges)
 * - planted: the lower foot (the other leg is held in the air)
 * - hand: the hand that travels; load: the hand holding the weight
 */
type SideRule = 'bent' | 'planted' | 'hand' | 'load'

interface RepRecipe {
  type: 'rep'
  kind: 'rep' | 'jump' | 'lowering'
  drive: Signal
  /** Glow of a pause where the drive ends, and where it starts. */
  end: number
  start: number
  /** Glow on the way back. */
  back?: number
  /** Like `PAUSE`, for a stroke that eases into its ends while still pulling. */
  pause?: number
  side?: SideRule
}
interface JumpRecipe {
  type: 'jump'
  kind: 'jump'
  /** Landing and the next push are one pulse. */
  linked?: boolean
  hands?: boolean
  /** Height of the box landed on, metres. */
  box?: number
  side?: SideRule
}
interface ThrowRecipe {
  type: 'throw'
}
/** A stretch that switches legs. */
interface WindowRecipe {
  type: 'windows'
  /** Loop phases in which the left side works. The right one works half a loop later. */
  works: (clip: Clip) => Range
}
interface SteadyRecipe {
  type: 'steady'
  kind: 'hold' | 'stretch'
  side?: SideRule | Side
}
/** Too fast to fade on every step, so both legs build together over a few strides. */
interface BuildRecipe {
  type: 'building'
  kind: 'gait' | 'jump'
}
interface HandRecipe {
  type: 'byHand'
  kind: 'rep' | 'jump' | 'lowering'
  why: string
  /** From each phase on, this level. `full`: the phase by which it is reached. */
  runs: (readonly [phase: number, level: number, more?: { side?: Side; full?: number }])[]
}
type Recipe =
  | RepRecipe
  | JumpRecipe
  | ThrowRecipe
  | WindowRecipe
  | SteadyRecipe
  | BuildRecipe
  | HandRecipe

const rep = (
  drive: Signal,
  start: number,
  end: number,
  more: Partial<RepRecipe> = {}
): RepRecipe => ({ type: 'rep', kind: 'rep', drive, start, end, ...more })
const jump = (more: Partial<JumpRecipe> = {}): JumpRecipe => ({
  type: 'jump',
  kind: 'jump',
  ...more,
})
const byHand = (kind: HandRecipe['kind'], why: string, runs: HandRecipe['runs']): HandRecipe => ({
  type: 'byHand',
  kind,
  why,
  runs,
})

// Pauses: full under load, dimmed with the weight at arm's length, off with the load gone.
/** Bottom of a squat is loaded; standing tall is not. */
const squat = rep(hipHeight, 1, 0)
const lunge = rep(hipHeight, 1, 0, { side: 'bent' })
const oneLegSquat = rep(hipHeight, 1, 0, { side: 'planted' })
/** The other foot rests on the floor before the step up. */
const stepUp = rep(hipHeight, 0, 0, { side: 'bent' })
const hinge = rep(upright, 1, 0)
/** The bar rests on the floor between reps. */
const deadlift = rep(handHeight, 0, 0)
const oneLegHinge = rep(upright, 1, 0, { side: 'bent' })
/** The hips rest on the floor between reps, and are held up at the top. */
const bridge = rep(hipHeight, 0, 1)
const press = rep(handsAway, 1, DIM)
const oneArmPress = rep(rightHandAway, 1, DIM, { side: 'hand' })
const pull = rep(handsClose, DIM, 1)
const oneArmPull = rep(rightHandClose, DIM, 1, { side: 'hand' })
const steady: SteadyRecipe = { type: 'steady', kind: 'hold' }
const stretch: SteadyRecipe = { type: 'steady', kind: 'stretch' }
const nordic = byHand('lowering', 'the hands catch the body, then push it back up', [
  [0.16, DIM],
  [0.59, 0],
  [0.785, 1],
])
const toss: ThrowRecipe = { type: 'throw' }
const building: BuildRecipe = { type: 'building', kind: 'gait' }

const RECIPES: Readonly<Record<string, Recipe>> = {
  // Reps: squats, lunges and steps
  goblet: squat,
  back_squat: squat,
  front_squat: squat,
  bodyweight_squat: squat,
  assisted_squat: squat,
  lunge,
  bulgarian_split_squat: lunge,
  cossack_squat: lunge,
  deficit_reverse_lunge: lunge,
  lateral_lunge: lunge,
  walking_lunge: lunge,
  walking_lunge_rotation: lunge,
  assisted_pistol_squat: oneLegSquat,
  single_leg_squat_box_clean: oneLegSquat,
  step_up: stepUp,
  low_box_step_up: stepUp,
  lateral_step_up_clean: stepUp,
  // Hinges and bridges
  rdl: hinge,
  trap_bar_deadlift: deadlift,
  conventional_deadlift: deadlift,
  single_leg_rdl: oneLegHinge,
  kickstand_rdl: oneLegHinge,
  walking_rdl_reach: oneLegHinge,
  hip_thrust: bridge,
  glute_bridge: bridge,
  single_leg_glute_bridge: { ...bridge, side: 'planted' },
  // The hips never reach the floor, so the leg is never unloaded.
  single_leg_hip_thrust: { ...bridge, start: DIM, side: 'planted' },
  adapt_hamstring_curl: rep(kneesBent, 0, 1),
  // Presses
  bench_press: press,
  close_grip_bench_press: press,
  adapt_db_bench_press: press,
  adapt_incline_bench_press: press,
  adapt_incline_db_press: press,
  overhead_press: press,
  db_shoulder_press: press,
  push_up: press,
  decline_push_up: press,
  diamond_pushup: press,
  incline_push_up: press,
  pike_pushup: press,
  wall_handstand_push_up: press,
  wall_push_up: press,
  sa_db_floor_press: oneArmPress,
  adapt_sa_db_bench_press: oneArmPress,
  adapt_sa_rotational_bench_press: oneArmPress,
  half_kneeling_press: oneArmPress,
  landmine_press: oneArmPress,
  ez_curl_skullcrusher: rep(elbowsOpen, 1, DIM),
  push_press: byHand('rep', 'the legs drive before the arms press', [
    [0.176, 1],
    [0.424, DIM],
  ]),
  /** The arms hang unloaded at the sides. */
  db_lateral_raise: rep(handHeight, 0, 1),
  // Pulls
  pull_up: pull,
  weighted_pull_up: pull,
  assisted_pull_up: pull,
  inverted_row: pull,
  bar_row: pull,
  feet_elevated_inverted_row: pull,
  trx_row: pull,
  adapt_band_row: pull,
  adapt_cable_row: pull,
  adapt_chest_supported_row: pull,
  adapt_lat_pulldown: pull,
  adapt_close_grip_lat_pulldown: pull,
  adapt_face_pull: pull,
  kroc_row: oneArmPull,
  adapt_db_row: oneArmPull,
  adapt_single_arm_cable_row: oneArmPull,
  scapular_pull_up: rep(hipHeight, DIM, 1),
  adapt_straight_arm_pulldown: rep((f) => -handHeight(f), DIM, 1),
  // Machines. Only a light cord draws the handle back, so nothing is lowered on the return.
  rower: rep(handsBack, 0, 0, { back: 0, pause: 0.02 }),
  ski_erg: rep(handsDownAndBack, 0, 0, { back: 0, pause: 0.02 }),
  // Core reps
  toes_to_bar: rep(legsRaised, DIM, 1),
  hanging_leg_raise: rep(legsRaised, DIM, 1),
  /** Straight up, the legs weigh nothing on the hips. */
  lying_leg_raise: rep(legsRaised, 0, DIM),
  side_plank_hip_dip: rep(hipHeight, 1, 1),
  bicycle_crunch: rep(pedalled, DIM, 1),
  /** The handle is pulled down across the body, or up. */
  cable_woodchop: rep((f) => -f.propM![2][3], DIM, 1),
  band_woodchop: rep((f) => -f.propM![2][3], DIM, 1),
  low_high_woodchop: rep((f) => f.propM![2][3], DIM, 1),
  kneeling_med_ball_rotation: byHand('rep', 'each turn is a drive, whichever way it goes', [
    [0.17, 1],
    [0.47, DIM],
    [0.67, 1],
    [0.97, DIM],
  ]),
  inchworm: byHand('rep', 'its hamstrings and core work at different moments', [
    [0.065, DIM],
    [0.28, 1],
    [0.66, DIM],
    [0.935, 0],
  ]),

  // Jumps
  jump_squat: jump(),
  vertical_jump_warmup: jump(),
  box_jump_warmup: jump({ box: 0.46 }),
  broad_jump: jump(),
  split_squat_jump: jump({ side: 'bent' }),
  consecutive_broad_jumps: jump({ linked: true }),
  depth_jump: jump({ linked: true, box: 0.413 }),
  pogo_hops: { ...building, kind: 'jump' },
  alternating_lunge_jump: jump({ linked: true, side: 'bent' }),
  explosive_pushup: jump({ hands: true }),
  skater_jump: byHand('jump', 'one foot lands as the other leaves, so there is no flight to find', [
    [0.2275, 0],
    [0.2675, 1, { side: 'l' }],
    [0.72, 0],
    [0.76, 1, { side: 'r' }],
  ]),
  burpee: byHand('jump', 'a squat, a plank and a jump in one loop', [
    [0.03, DIM],
    [0.525, 1],
    [0.6975, 0],
    [0.8225, DIM],
    [0.91, 0],
  ]),
  squat_thrust: byHand('jump', 'the feet jump while the hands stay down', [
    [0.04, DIM],
    [0.265, 1],
    [0.83, 0],
  ]),
  /** The hip snap throws the bell, which floats at the top. */
  kettlebell_swing: rep(bothSides(hip), DIM, 0, { kind: 'jump' }),
  // Throws
  med_ball_chest_pass: toss,
  med_ball_overhead_pass: toss,
  med_ball_overhead_throw_warmup: toss,
  med_ball_rotational_throw: toss,
  med_ball_slam: toss,
  rotational_med_ball_slam: toss,

  // Lowering-led
  nordic_curl: nordic,
  band_assisted_nordic_curl: nordic,
  negative_pull_up: rep(handsAway, 1, DIM, { kind: 'lowering' }),
  drop_landing: byHand('lowering', 'a landing held for two seconds', [
    [0.1175, 1, { full: 0.25 }],
    [0.62, 0],
    [0.82, DIM],
    [0.95, 0],
  ]),
  snap_down: byHand('lowering', 'a landing held for two seconds', [
    [0.1175, 1, { full: 0.3 }],
    [0.73, 0],
  ]),
  deceleration_skater_jump: byHand('lowering', 'each landing is held on one leg', [
    [0.0375, 0],
    [0.085, 1, { side: 'l', full: 0.25 }],
    [0.5375, 0],
    [0.585, 1, { side: 'r', full: 0.75 }],
  ]),

  // Holds, carries, crawls and bracing drills
  ...Object.fromEntries(
    (
      'plank glute_bridge_march plank_shoulder_taps bear_crawl_hold side_plank hollow_body_hold ' +
      'knee_plank knee_side_plank reverse_plank single_arm_plank stability_ball_plank ' +
      'double_overhead_carry farmers_carry front_rack_carry goblet_carry overhead_plate_carry ' +
      'trap_bar_carry zercher_carry bear_crawl quadruped_belly_lift reverse_bear_crawl ' +
      'tall_kneeling_pallof_hold dead_bug dead_bug_with_reach bird_dog bird_dog_band ' +
      'bird_dog_crunch pallof_press pallof_press_march mountain_climbers'
    )
      .split(' ')
      .map((clip) => [clip, steady])
  ),
  single_arm_overhead_carry: { ...steady, side: 'load' },
  suitcase_carry: { ...steady, side: 'load' },

  // Gait and fast drills
  ...Object.fromEntries(
    (
      'high_knees a_skip b_skip skip power_skip carioca lateral_shuffle sprint butt_kicks ' +
      'shuttle_sprint jumping_jacks jog lateral_skip sled_push tank_push heel_toe_walk ' +
      'air_bike sled_pull tank_pull'
    )
      .split(' ')
      .map((clip) => [clip, building])
  ),

  // Stretches and mobility
  wgs: stretch,
  hip_90_90: stretch,
  hip_circles: stretch,
  standing_rotation_reach: stretch,
  walking_spiderman: stretch,
  adapt_arm_circles: stretch,
  adapt_thoracic_rotation: stretch,
  cat_cow: stretch,
  shoulder_pass_through: stretch,
  /** The back leg. */
  adapt_hip_flexor_stretch: { ...stretch, side: 'r' },
  /** The arm pulled across. */
  arm_cross_body_stretch: { ...stretch, side: 'l' },
  walking_knee_hug: { type: 'windows', works: (c) => folded(c, hip) },
  walking_cradle_stretch: { type: 'windows', works: (c) => folded(c, hip) },
  walking_quad_stretch: { type: 'windows', works: (c) => folded(c, knee) },
  scorpion_stretch: { type: 'windows', works: (c) => folded(c, knee) },
}

interface Clip {
  name: string
  period: number
  /** The pose at each of `N` moments of the loop, which joins its ends. */
  poses: FrameInputs[]
}

function load(name: string): Clip {
  const motion = decodeMotion(base64ToBytes(MOTION_BASE64[name]))
  const period = motion.loopFrames / motion.consts.fps
  const poses = Array.from({ length: N }, (_, i) =>
    sampleMotion(motion, (i / N) * period, createFrameInputs(motion))
  )
  return { name, period, poses }
}

const wrap = (i: number) => ((i % N) + N) % N
/** Steps from sample `a` on to sample `b`, across the loop's end if need be. */
const ahead = (a: number, b: number) => wrap(b - a)
const scaled = (values: number[]) => {
  const [low, high] = [Math.min(...values), Math.max(...values)]
  return values.map((v) => (v - low) / (high - low))
}

/** One stretch of the loop at one level. It lasts until the next one starts. */
interface Run {
  from: number
  level: number
  /** When the level is reached. Absent: as the run ends. */
  full?: number
  /** A rep's own side. Absent: both sides, or the clip's one working side. */
  side?: Side
}

/** Joins equal neighbours. A pause under load and its drive are full by the end of the drive. */
function joined(runs: Run[]): Run[] {
  const starts = runs.findIndex((run, i) => {
    const before = runs[(i + runs.length - 1) % runs.length]
    return before.level !== run.level || before.side !== run.side
  })
  if (starts < 0) return runs.slice(0, 1)
  const out: Run[] = []
  for (const run of [...runs.slice(starts), ...runs.slice(0, starts)]) {
    const last = out[out.length - 1]
    if (last && last.level === run.level && last.side === run.side)
      last.full = run.full ?? last.full
    else out.push({ ...run })
  }
  return out
}
const lasts = (runs: Run[], i: number) =>
  runs.length === 1 ? N : ahead(runs[i].from, runs[(i + 1) % runs.length].from)

/** Drops what is too short to show. A jump keeps its flights, and a throw its release. */
function settle(runs: Run[], period: number, keep: Reading['keep'] = () => false): Run[] {
  let out = joined(runs)
  // A step or a shift of the hands in the middle of a rest.
  for (let i = 0; i < out.length;) {
    const next = out[(i + 1) % out.length]
    const b = (i + out.length - 1) % out.length
    const brief = (lasts(out, i) / N) * period < BRIEF
    // Straight after a flight it is a landing, and shows.
    const rested = !next.level && !out[b].level && !keep(out[b], lasts(out, b))
    if (brief && out[i].level === DIM && rested) {
      out = joined(out.filter((_, k) => k !== i))
      i = 0
    } else i++
  }
  for (;;) {
    const short = out.findIndex(
      (run, i) =>
        out.length > 1 &&
        !run.level &&
        !keep(run, lasts(out, i)) &&
        (lasts(out, i) / N) * period < REST
    )
    if (short < 0) return out
    const [before, after] = [
      out[(short + out.length - 1) % out.length],
      out[(short + 1) % out.length],
    ]
    // Between two sides the glow has to go out, however briefly.
    if (before.side !== after.side) {
      keep = (
        (old, kept) => (r, n) =>
          r === kept || old(r, n)
      )(keep, out[short])
      continue
    }
    out[short] = {
      ...out[short],
      level: Math.min(DIM, before.level, after.level),
      side: after.side,
    }
    out = joined(out)
  }
}

/** A short dimmed moment on the way from dark to full is part of one build. */
function merged(runs: Run[], period: number): Run[] {
  const out = joined(runs)
  for (let i = out.length - 1; i >= 0; i--) {
    const [run, before, after] = [out[i], out.at(i - 1)!, out[(i + 1) % out.length]]
    const dark = !before.level || before.side !== run.side
    if (!dark || run.level !== DIM || after.level !== 1 || after.side !== run.side) continue
    if ((lasts(out, i) / N) * period >= RISE) continue
    after.from = run.from
    out.splice(i, 1)
  }
  return out
}

/**
 * The runs as a curve. A brighter level builds up over its whole run, or until `full`. A dimmer
 * one eases in from where its run starts, and then holds.
 */
function curve(runs: Run[], period: number, side?: Side): GlowCurve {
  const other = runs.filter((run) => side && run.side && run.side !== side && run.level)
  const seconds = (a: number, b: number) => (((b - a + N) % N) / N) * period
  const mine = joined(runs.map((run) => (other.includes(run) ? { from: run.from, level: 0 } : run)))
  if (mine.length === 1) return [[0, mine[0].level]]
  const at = (i: number) => mine[(i + mine.length) % mine.length]
  /** Seconds a run has to ease off: until the next one, or until the other side starts. */
  const room = mine.map((run, i) =>
    Math.min(seconds(run.from, at(i + 1).from), ...other.map(({ from }) => seconds(run.from, from)))
  )
  /** With too little, it takes some from the end of the drive before it. */
  const start = mine.map((run, i) => {
    const before = seconds(at(i - 1).from, run.from)
    const rise = seconds(run.from, run.full ?? at(i + 1).from)
    let early = 0
    if (other.length) early = run.level ? 0 : Math.min(HANDOVER - room[i], before / 2)
    else if (run.level > at(i - 1).level)
      early = Math.min(RISE * (run.level - at(i - 1).level) - rise, (before - rise) / 2)
    return (run.from / N) * period - Math.max(0, early)
  })
  const points = mine.flatMap((run, i): [number, number][] => {
    const before = at(i - 1)
    const next = (i + 1) % mine.length
    const lasts = (start[next] - start[i] + period) % period
    let taken = Math.min(lasts, room[i] + (run.from / N) * period - start[i])
    if (run.level > before.level) {
      const early = (run.from / N) * period - start[i]
      taken = run.full === undefined ? lasts : Math.min(lasts, early + seconds(run.from, run.full))
    } else taken = Math.min(taken, Math.max(EASE, lasts / 2))
    return [
      [start[i], before.level],
      [start[i] + taken, run.level],
    ]
  })
  return tidy(points.map(([t, glow]) => [t / period, glow]))
}

/** Ends a fade sooner where one side hands over to the other, so it is out by then. */
function apart(left: GlowCurve, right: GlowCurve): [GlowCurve, GlowCurve] {
  const curves = [left, right].map((c) => c.map(([p, g]): [number, number] => [p, g]))
  for (const [a, b] of [curves, [...curves].reverse()])
    a.forEach((out, i) => {
      const before = a[(i + a.length - 1) % a.length]
      if (out[1] || !before[1]) return
      // The other side's start nearest to this end.
      const near = ([p]: [number, number]) => ((p - out[0] + 1.5) % 1) - 0.5
      const starts = b.filter((point, k) => !point[1] && b[(k + 1) % b.length][1])
      const start = starts.reduce((x, y) => (Math.abs(near(y)) < Math.abs(near(x)) ? y : x))
      const short = GAP - near(start)
      if (short <= 0) return
      for (const point of [before, out]) point[0] -= short
    })
  return [tidy(curves[0]), tidy(curves[1])]
}

function tidy(points: [number, number][]): GlowCurve {
  const out = points
    .map(([p, glow]): [number, number] => [
      (Math.round((p - Math.floor(p)) * 1000) / 1000) % 1,
      glow,
    ])
    .sort((a, b) => a[0] - b[0])
  // A point between two of the same level says nothing.
  return out.filter(([p, glow], i) => {
    if (i && out[i - 1][0] === p) return false
    const [before, after] = [out[(i + out.length - 1) % out.length], out[(i + 1) % out.length]]
    return before[1] !== glow || after[1] !== glow
  })
}

function sideAt(clip: Clip, i: number, rule: SideRule): Side {
  const f = clip.poses[wrap(i)]
  const pick = (score: (s: Side) => number): Side => (score('l') >= score('r') ? 'l' : 'r')
  if (rule === 'bent') return pick((s) => -hip(f, s))
  if (rule === 'planted') return pick((s) => -footHeight(f, s))
  if (rule === 'load') {
    const held: Vec3 = [f.propM![0][3], f.propM![1][3], f.propM![2][3]]
    return pick((s) => -distance(f.joints[`hand_${s}`], held))
  }
  return pick((s) => {
    const all = clip.poses.map((pose) => reach(pose, s))
    return Math.max(...all) - Math.min(...all)
  })
}

/** With nothing lit there is no working side. */
const sideless = (run: Run): Run => (run.level ? run : { from: run.from, level: 0 })

interface Reading {
  runs: Run[]
  notes: string[]
  /** A rest of `samples` that shows, however short. */
  keep?: (run: Run, samples: number) => boolean
}

/** Where the signal goes from one end to the other, and back. */
function strokes(signal: number[], pause = PAUSE): { from: number; to: number; up: boolean }[] {
  const zone = signal.map((u) => (u >= 1 - pause ? 1 : u <= pause ? -1 : 0))
  const out: { from: number; to: number; up: boolean }[] = []
  const first = zone.findIndex((z, i) => z && !zone[wrap(i + 1)])
  let [end, last] = [first, zone[first]]
  for (let step = 1; step <= N; step++) {
    const i = wrap(first + step)
    if (!zone[i]) continue
    if (zone[i] !== last) out.push({ from: end, to: i, up: zone[i] > 0 })
    end = i
    last = zone[i]
  }
  return out
}

function readRep(clip: Clip, recipe: RepRecipe): Reading {
  const signal = scaled(clip.poses.map(recipe.drive))
  const notes: string[] = []
  const runs = strokes(signal, recipe.pause).flatMap(({ from, to, up }): Run[] => {
    // The deepest pose of this rep, where the working side shows best.
    const side = recipe.side && sideAt(clip, up ? from : to, recipe.side)
    return [
      { from, level: up ? 1 : (recipe.back ?? DIM), full: up ? to : undefined, side },
      { from: to, level: up ? recipe.end : recipe.start, side },
    ]
  })
  if (runs.length > 8) notes.push(`${runs.length / 4} reps`)
  return { runs: runs.map(sideless), notes }
}

/** Metres. Higher than this and the foot or hand is off the floor. */
const LIFTED = 0.04
/** The wrist's height with the palm down. */
const PALM = 0.02
/** Hips this much of their usual height over the lower foot: standing. */
const STANDING = 0.93

function readJump(clip: Clip, recipe: JumpRecipe): Reading {
  const parts = recipe.hands ? ['hand_l', 'hand_r'] : ['ball_l', 'ball_r']
  const heights = parts.map((part) =>
    clip.poses.map(({ joints: j }) => j[part][2] - (recipe.hands ? PALM : 0))
  )
  const low = clip.poses.map((_, i) => Math.min(...heights.map((z) => z[i])))
  const seconds = clip.period / N
  /** On the floor, or still at the height of the box. */
  const planted = heights.map((z) =>
    z.map((at, i) => {
      if (at < LIFTED) return true
      const speed = Math.abs(z[wrap(i + 2)] - z[wrap(i - 2)]) / (4 * seconds)
      return recipe.box !== undefined && Math.abs(at - recipe.box) < 0.02 && speed < 0.3
    })
  )
  const down = clip.poses.map((_, i) => planted.some((on) => on[i]))
  // A foot that slips a little while the other steps is no take-off.
  const slip = Math.round(0.15 / seconds)
  for (let i = 0; i < N; i++) {
    if (down[i] || !down[wrap(i - 1)]) continue
    let k = 0
    while (k < N && !down[wrap(i + k)]) k++
    if (k < slip) for (let m = 0; m < k; m++) down[wrap(i + m)] = true
  }
  const height = clip.poses.map(recipe.hands ? chestHeight : hipHeight)
  // Standing height over the feet: the most common tall one, not the stretch of a take-off.
  const over = height.map((h, i) => h - low[i])
  const grounded = over.filter((_, i) => down[i]).sort((a, b) => a - b)
  const tall = grounded[Math.floor(grounded.length * 0.9)]
  const state = down.map((on, i): number =>
    !on ? 0 : !recipe.hands && over[i] >= STANDING * tall ? 0 : DIM
  )
  const flight = new Set<number>()
  for (let i = 0; i < N; i++) {
    if (down[i]) continue
    flight.add(i)
    if (!down[wrap(i - 1)]) continue
    // `i` is a take-off. Back to the landing before it, then to the lowest point between.
    let landing = wrap(i - 1)
    let steps = 0
    while (down[wrap(landing - 1)] && steps++ < N) landing = wrap(landing - 1)
    const contact = ahead(landing, i)
    if (recipe.linked && (contact / N) * clip.period < 0.8) {
      for (let k = 0; k < contact; k++) state[wrap(landing + k)] = 1
      continue
    }
    let deepest = wrap(i - 1)
    const window = Math.round((0.9 / clip.period) * N)
    for (let k = 1; k <= Math.min(contact, window); k++)
      if (height[wrap(i - k)] < height[deepest]) deepest = wrap(i - k)
    const rise = height[wrap(i - 1)] - height[deepest]
    // Stepping off a box is a drop, not a push.
    if (rise < 0.05) continue
    let push = deepest
    while (height[wrap(push - 1)] < height[deepest] + PAUSE * rise && push !== landing)
      push = wrap(push - 1)
    for (let k = push; k !== i; k = wrap(k + 1)) state[k] = 1
  }
  const runs: Run[] = []
  state.forEach((level, i) => {
    if (level === state[wrap(i - 1)]) return
    runs.push({ from: i, level })
  })
  // A one-sided jump: the front leg of each contact.
  if (recipe.side)
    runs.forEach((run, i) => {
      if (run.level)
        run.side = sideAt(clip, Math.round(run.from + lasts(runs, i) / 2), recipe.side!)
    })
  return {
    runs,
    notes: [],
    keep: ({ from }, samples) => [...flight].some((i) => ahead(from, i) < samples),
  }
}

/** Full while the ball is thrown, dimmed while it is moved in the hands, off otherwise. */
function readThrow(clip: Clip): Reading {
  const ball = clip.poses.map((f): Vec3 => [f.propM![0][3], f.propM![1][3], f.propM![2][3]])
  const gap = clip.poses.map((f, i) => distance(f.joints.hand_l, ball[i]))
  const held = gap.map((d) => d < Math.min(...gap) + 0.05)
  const speed = clip.poses.map((_, i) => {
    const [a, b] = [clip.poses[wrap(i - 3)], clip.poses[wrap(i + 3)]]
    const seconds = (6 / N) * clip.period
    return distance(a.joints.hand_l, b.joints.hand_l) / seconds
  })
  const release = held.findIndex((h, i) => h && !held[wrap(i + 1)])
  // The throw starts where the hands were last still, and ends with their follow-through.
  const samples = (seconds: number) => Math.round((seconds / clip.period) * N)
  let start = wrap(release - samples(0.12))
  for (let k = samples(0.12); k < samples(0.5); k++)
    if (speed[wrap(release - k)] < speed[start] - 0.01) start = wrap(release - k)
  const fastest = Math.max(...speed)
  let end = wrap(release + samples(0.05))
  while (speed[end] > 0.25 * fastest) end = wrap(end + 1)
  const caught = wrap(end + held.findIndex((_, k) => held[wrap(end + k)]))
  const state = speed.map((v, i): number => (held[i] && v > 0.25 ? DIM : 0))
  for (let k = start; k !== end; k = wrap(k + 1)) state[k] = 1
  for (let k = end; k !== caught; k = wrap(k + 1)) state[k] = 0
  const runs: Run[] = []
  state.forEach((level, i) => {
    if (level !== state[wrap(i - 1)])
      runs.push({ from: i, level, full: level === 1 ? release : undefined })
  })
  return {
    runs,
    notes: [`ball leaves the hands at ${(release / N).toFixed(2)}`],
    keep: (run) => run.from === end,
  }
}

/** The loop phases, in order, in which `test` holds longest. */
function longest(clip: Clip, test: (f: FrameInputs, i: number) => boolean): Range {
  const on = clip.poses.map(test)
  let best: Range = [0, 0]
  for (let i = 0; i < N; i++) {
    if (!on[i] || on[wrap(i - 1)]) continue
    let k = 0
    while (k < N && on[wrap(i + k)]) k++
    if (k > best[1] - best[0]) best = [i, i + k]
  }
  return [best[0] / N, best[1] / N]
}
/** The left leg folded at least halfway. */
function folded(clip: Clip, part: (f: FrameInputs, s: Side) => number): Range {
  const u = scaled(clip.poses.map((f) => part(f, 'l')))
  return longest(clip, (_, i) => u[i] < 0.5)
}

/** Each leg's glow builds to the middle of its stretch, then eases off as it lets go. */
function readWindows(clip: Clip, recipe: WindowRecipe): GlowCurve[] {
  const [from, to] = recipe.works(clip)
  const middle = (from + to) / 2
  // The other side starts half a loop on. Leave it a gap.
  const half = Math.min((to - from) / 2 + EASE / 2 / clip.period, 0.25 - GAP)
  return [0, 0.5].map((later) =>
    tidy([
      [middle + later - half, 0],
      [middle + later, SOFT],
      [middle + later + half, 0],
    ])
  )
}

/** Starts a side a little later if the other has only just finished its drive, so that can fade. */
function delayed(runs: Run[], period: number): Run[] {
  const seconds = (samples: number) => (samples / N) * period
  return runs.flatMap((run, i) => {
    const before = [1, 2].map((back) => runs[(i + runs.length - back) % runs.length])
    const last = before[0].level ? before[0] : before[1]
    if (!run.level || !last.level || last.side === run.side) return run
    const ended = last === before[0] ? run.from : before[0].from
    const build = ahead(run.from, run.full ?? runs[(i + 1) % runs.length].from)
    const late = Math.min(
      HANDOVER - seconds(ahead(ended, run.from)),
      seconds(build) - RISE * run.level
    )
    if (late <= 0) return run
    return [
      { from: run.from, level: 0 },
      { ...run, from: wrap(run.from + (late / period) * N) },
    ]
  })
}

function inTurn(found: Run[], period: number) {
  const runs = delayed(found, period)
  const [left, right] = apart(curve(runs, period, 'l'), curve(runs, period, 'r'))
  return { left, right }
}

function oneSide(kind: EffortKind, side: Side, lit: GlowCurve): Effort {
  const [left, right]: GlowCurve[] = side === 'l' ? [lit, [[0, 0]]] : [[[0, 0]], lit]
  return { kind, left, right }
}

function shaped(kind: EffortKind, found: Run[], period: number): Effort {
  const runs = merged(found, period)
  const sides = [...new Set(runs.flatMap(({ side }) => side ?? []))]
  if (sides.length === 1) return oneSide(kind, sides[0], curve(runs, period))
  if (sides.length) return { kind, ...inTurn(runs, period) }
  return { kind, left: curve(runs, period) }
}

interface Proposal {
  effort: Effort
  confident: boolean
  notes: string[]
}

function propose(clip: Clip): Proposal {
  const recipe = RECIPES[clip.name]
  if (recipe.type === 'byHand') {
    const runs = recipe.runs.map(([phase, level, { side, full } = {}]): Run => {
      return { from: phase * N, level, side, full: full && full * N }
    })
    const effort = shaped(recipe.kind, runs, clip.period)
    return { effort, confident: false, notes: [`by hand: ${recipe.why}`] }
  }
  if (recipe.type === 'building') {
    const loops = Math.max(1, Math.round(BUILD / clip.period))
    const left: GlowCurve = [
      [0, LOW],
      [BUILT, 1],
    ]
    return { effort: { kind: recipe.kind, left, loops }, confident: true, notes: [] }
  }
  if (recipe.type === 'steady') {
    const lit: GlowCurve = [[0, recipe.kind === 'stretch' ? SOFT : 1]]
    const { side } = recipe
    const effort = side
      ? oneSide(recipe.kind, side === 'l' || side === 'r' ? side : sideAt(clip, 0, side), lit)
      : { kind: recipe.kind, left: lit }
    return { effort, confident: true, notes: [] }
  }
  if (recipe.type === 'windows') {
    const [left, right] = readWindows(clip, recipe)
    return { effort: { kind: 'stretch', left, right }, confident: true, notes: [] }
  }
  const { runs, notes, keep } =
    recipe.type === 'rep'
      ? readRep(clip, recipe)
      : recipe.type === 'jump'
        ? readJump(clip, recipe)
        : readThrow(clip)
  const settled = settle(runs, clip.period, keep)
  const kind = recipe.type === 'throw' ? 'jump' : recipe.kind
  const effort = shaped(kind, settled, clip.period)
  const drives = settled.filter(({ level }) => level === 1).length
  if (!drives) notes.push('found no drive')
  return { effort, confident: drives > 0, notes }
}

const show = (points: GlowCurve) => points.map(([p, g]) => `${p}:${g}`).join(' ')
const print = (points: GlowCurve) => `[${points.map(([p, g]) => `[${p}, ${g}]`).join(', ')}]`

/** The middle of the longest time at the top of the curve. */
function peakOf(points: GlowCurve): number {
  if (points.length === 1) return 0
  const top = Math.max(...points.map(([, g]) => g))
  let best = [0, -1]
  points.forEach(([p, g], i) => {
    const [q, h] = points[(i + 1) % points.length]
    if (g !== top) return
    const span = h === top ? (q - p + 1) % 1 : 0
    if (span > best[1]) best = [(p + span / 2) % 1, span]
  })
  return best[0]
}

/** The pose in plain words, to read against the curve. */
function pose({ poses }: Clip, phase: number): string {
  const i = wrap(Math.round(phase * N))
  const [f, next] = [poses[i], poses[wrap(i + 4)]]
  const cm = (v: number) => Math.round(v * 100)
  const deg = (part: (f: FrameInputs, s: Side) => number) =>
    `${Math.round(part(f, 'l'))}/${Math.round(part(f, 'r'))}`
  const going = (signal: Signal, up: string, down: string) => {
    const d = signal(next) - signal(f)
    return Math.abs(d) < 0.002 ? 'still' : d > 0 ? up : down
  }
  return (
    `hips ${cm(hipHeight(f))} cm ${going(hipHeight, 'rising', 'sinking')}, ` +
    `hands ${cm(handsAway(f))} cm from shoulders ${going(handsAway, 'moving away', 'coming in')}, ` +
    `knees ${deg(knee)}, hips ${deg(hip)}, elbows ${deg(elbow)}, ` +
    `feet ${cm(footHeight(f, 'l'))}/${cm(footHeight(f, 'r'))} cm, ` +
    `shoulders turned ${Math.round(turned(f))}`
  )
}

function argument(name: string): string | undefined {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}
/** Clips whose drives and pauses are listed by hand, because the motion can't be read. */
export const byHandNames = Object.keys(RECIPES).filter((name) => RECIPES[name].type === 'byHand')
/** The entry this script gives every clip. */
export const readEfforts = (): Record<string, Effort> =>
  Object.fromEntries(Object.keys(RECIPES).map((name) => [name, propose(load(name)).effort]))

function main() {
  const only = argument('--clips')?.split(',')
  const [table, diff] = ['--table', '--diff'].map((flag) => process.argv.includes(flag))
  let different = 0
  let read = 0
  for (const name of Object.keys(RECIPES)) {
    if (only && !only.includes(name)) continue
    const clip = load(name)
    const { effort, confident, notes } = propose(clip)
    const { kind, left, right, loops } = effort
    if (table) {
      const sides = right ? `left: ${print(left)}, right: ${print(right)}` : `left: ${print(left)}`
      const lasts = loops ? `, loops: ${loops}` : ''
      console.log(`  ${name}: { kind: '${kind}', ${sides}${lasts} },`)
      continue
    }
    if (diff) {
      read++
      const now = EFFORT_BY_CLIP[name]
      if (JSON.stringify(now) === JSON.stringify(effort)) continue
      different++
      console.log(
        `${name}\n  proposed ${JSON.stringify(effort)}\n  table    ${JSON.stringify(now)}`
      )
      continue
    }
    const lit = (points: GlowCurve | undefined) => points?.some(([, g]) => g > 0)
    const side = !right
      ? 'both'
      : lit(left) && lit(right)
        ? 'each in turn'
        : lit(left)
          ? 'left'
          : 'right'
    console.log(
      `${name}: ${kind}, ${clip.period.toFixed(2)} s, ${side}, ` +
        `${confident ? 'confident' : 'CHECK'}${notes.length ? ` (${notes.join('; ')})` : ''}`
    )
    for (const [label, points] of [
      [right ? 'left' : 'both', left],
      ['right', right],
    ] as const) {
      if (!points || !lit(points)) continue
      console.log(`  ${label}: ${show(points)}`)
      const peak = peakOf(points)
      console.log(`  peak ${peak.toFixed(2)}: ${pose(clip, peak)}`)
      if (only)
        for (const [p, g] of points) console.log(`    ${p.toFixed(3)} glow ${g}: ${pose(clip, p)}`)
    }
  }
  if (diff) console.log(`${different} of ${read} clips differ from the table`)
}

if (import.meta.main) main()
