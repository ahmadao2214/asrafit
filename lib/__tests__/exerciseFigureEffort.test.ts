import { MOTION_BASE64 } from '../../assets/exercise-figure'
import {
  EFFORT_BY_CLIP,
  MOVING_GLOW_MAX,
  RESUME_SECONDS,
  createGlowClock,
  movingGlow,
  stillGlow,
  type Effort,
  type EffortKind,
  type GlowCurve,
} from '../exerciseFigure/chalk/effort'
import { musclesForExercise } from '../exerciseFigure/chalk/muscles'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
import { BONE_FLOATS, SCENE_HAIR } from '../exerciseFigure/chalk/renderer'
import { CHALK_SHADER } from '../exerciseFigure/chalk/shader'
import { FIGURE_CLIP_BY_SLUG, FIGURE_KEY_PHASE, teachingClipForSlug } from '../exerciseFigure/clips'
import { JOINT_NAMES } from '../exerciseFigure/motion'
import { flashSurfaces, generalFlashes, redFlashes, type Surface } from './support/flashes'

const both: Effort = {
  kind: 'rep',
  left: [
    [0.2, 0],
    [0.4, 1],
    [0.8, 0.4],
  ],
}
/** Alternates: left over the first half of the loop, right over the second. */
const alternating: Effort = {
  kind: 'gait',
  left: [
    [0, 0],
    [0.2, 1],
    [0.4, 0],
  ],
  right: [
    [0.5, 0],
    [0.7, 1],
    [0.9, 0],
  ],
}
/** The spec's list (docs/muscle-glow/SPEC.md), by clip, and the three machines added later:
 * rower, ski erg and air bike. A star lights one side at a time. */
const SPEC: Readonly<Record<EffortKind, string>> = {
  rep: `
    goblet lunge* rdl back_squat pull_up weighted_pull_up push_press front_squat hip_thrust trap_bar_deadlift
    single_leg_glute_bridge* bench_press kroc_row* single_leg_rdl* cable_woodchop
    low_high_woodchop band_woodchop inverted_row
    toes_to_bar push_up side_plank_hip_dip overhead_press bulgarian_split_squat*
    cossack_squat* conventional_deadlift hanging_leg_raise db_shoulder_press kickstand_rdl*
    step_up* glute_bridge assisted_pistol_squat* bodyweight_squat deficit_reverse_lunge*
    low_box_step_up* assisted_squat lateral_lunge* lateral_step_up_clean*
    single_leg_hip_thrust* single_leg_squat_box_clean* walking_lunge* bicycle_crunch
    inchworm lying_leg_raise walking_lunge_rotation* walking_rdl_reach* assisted_pull_up
    bar_row close_grip_bench_press db_lateral_raise decline_push_up diamond_pushup
    ez_curl_skullcrusher feet_elevated_inverted_row half_kneeling_press* incline_push_up
    kneeling_med_ball_rotation landmine_press* pike_pushup sa_db_floor_press*
    scapular_pull_up trx_row wall_handstand_push_up wall_push_up adapt_band_row
    adapt_cable_row adapt_chest_supported_row adapt_close_grip_lat_pulldown
    adapt_db_bench_press adapt_db_row* adapt_face_pull adapt_hamstring_curl
    adapt_incline_bench_press adapt_incline_db_press adapt_lat_pulldown
    adapt_sa_db_bench_press* adapt_sa_rotational_bench_press* adapt_single_arm_cable_row*
    adapt_straight_arm_pulldown
    rower ski_erg`,
  jump: `
    jump_squat box_jump_warmup kettlebell_swing skater_jump* split_squat_jump*
    vertical_jump_warmup alternating_lunge_jump* broad_jump consecutive_broad_jumps
    depth_jump pogo_hops burpee squat_thrust explosive_pushup med_ball_chest_pass
    med_ball_overhead_pass med_ball_overhead_throw_warmup med_ball_rotational_throw
    med_ball_slam rotational_med_ball_slam`,
  lowering: `
    drop_landing snap_down negative_pull_up nordic_curl band_assisted_nordic_curl deceleration_skater_jump*`,
  hold: `
    plank glute_bridge_march plank_shoulder_taps bear_crawl_hold side_plank hollow_body_hold
    knee_plank knee_side_plank reverse_plank single_arm_plank stability_ball_plank
    double_overhead_carry farmers_carry front_rack_carry goblet_carry overhead_plate_carry
    single_arm_overhead_carry* suitcase_carry* trap_bar_carry zercher_carry bear_crawl
    quadruped_belly_lift reverse_bear_crawl tall_kneeling_pallof_hold dead_bug
    dead_bug_with_reach bird_dog bird_dog_band bird_dog_crunch pallof_press
    pallof_press_march mountain_climbers`,
  gait: `
    lateral_shuffle high_knees jumping_jacks a_skip b_skip butt_kicks carioca heel_toe_walk
    jog lateral_skip power_skip shuttle_sprint skip sled_push sprint tank_push air_bike
    sled_pull tank_pull`,
  stretch: `
    wgs hip_90_90 hip_circles standing_rotation_reach walking_knee_hug* walking_spiderman
    adapt_arm_circles adapt_hip_flexor_stretch* adapt_thoracic_rotation
    arm_cross_body_stretch* cat_cow scorpion_stretch* shoulder_pass_through
    walking_cradle_stretch* walking_quad_stretch*`,
}

/** Seconds in one loop of each clip in the table. */
const PERIODS: Readonly<Record<string, number>> = Object.fromEntries(
  Object.keys(EFFORT_BY_CLIP).map((clip) => [
    clip,
    createChalkPlayer(clip, MOTION_BASE64[clip]).period,
  ])
)
/** Seconds the glow of a clip takes to repeat. */
const cycle = (effort: Effort, period: number) => period * (effort.loops ?? 1)
const PHASES = Array.from({ length: 400 }, (_, i) => i / 400)

/** Whether the sides are ever lit at once. Between two neighbouring points of either curve, a
 * side is lit all the way or not at all, so one look in each gap misses nothing. */
function overlaps(effort: Effort): boolean {
  if (!effort.right) return false
  const points = [...effort.left, ...effort.right].map(([p]) => p).sort((a, b) => a - b)
  return points.some((p, i) => {
    const next = points[i + 1] ?? points[0] + 1
    return movingGlow(effort, (p + next) / 2).every((glow) => glow > 0)
  })
}

/** The quickest fade, as the seconds it would take to go from dark to full. */
function quickestFade(curve: GlowCurve, period: number): number {
  return Math.min(
    ...curve.map(([p, glow], i) => {
      const [to, next] = curve[i + 1] ?? [curve[0][0] + 1, curve[0][1]]
      return ((to - p) * period) / Math.abs(next - glow)
    })
  )
}

/** The most pulses in any one second, both sides added together. */
function pulsesInASecond(effort: Effort, period: number): number {
  const STEP = 1 / 120
  const rises: number[] = []
  let low = false
  for (let t = 0; t < 2 * cycle(effort, period) + 2; t += STEP) {
    const glow = Math.max(...movingGlow(effort, t / period))
    if (glow < 0.45) low = true
    else if (low && glow > 0.9) {
      rises.push(t)
      low = false
    }
  }
  // Two rises exactly a second apart are not in the same second.
  return Math.max(0, ...rises.map((t) => rises.filter((u) => u >= t && u < t + 1 - STEP).length))
}

/** Everything the marker fades over, once each: many colours are the same on both boards. */
const SURFACES = [
  ...new Map(
    flashSurfaces().map((s) => [String([...s.marker, ...s.under, s.share]), s] as const)
  ).values(),
]

/** The most flashes in any one second on any colour, both sides added together. */
function flashesInASecond(effort: Effort, period: number): number {
  const FPS = 120
  const [left, right] = [0, 1].map((side) =>
    Array.from({ length: Math.ceil((2 * cycle(effort, period) + 2) * FPS) }, (_, i) => ({
      at: i / FPS,
      glow: movingGlow(effort, i / FPS / period)[side],
    }))
  )
  const other = effort.right && right
  const count = (surface: Surface) =>
    Math.max(generalFlashes(left, surface, other), redFlashes(left, surface, other))
  return Math.max(...SURFACES.map(count))
}

/** Seconds of playback after a still at `phase` before the side it leaves dark starts to light. */
function untilOtherSide(effort: Effort, phase: number, period: number): number {
  const STEP = 1 / 1000
  const other = stillGlow(effort, phase)[0] ? 1 : 0
  for (let t = 0; t < period; t += STEP)
    if (movingGlow(effort, phase + t / period)[other] > 0) return t
  return Infinity
}

describe('glow curves', () => {
  it('passes through its points and joins its ends', () => {
    expect(movingGlow(both, 0.2)).toEqual([0, 0])
    expect(movingGlow(both, 0.8)[0]).toBeCloseTo(0.4, 9)
    expect(movingGlow(both, 0.6)[0]).toBeCloseTo(0.7, 9)
    // 0.8 to 1.2 is one segment across the seam
    expect(movingGlow(both, 0)[0]).toBeCloseTo(0.2, 9)
    expect(movingGlow(both, 1)[0]).toBeCloseTo(movingGlow(both, 0)[0], 9)
    expect(movingGlow(both, 3.6)[0]).toBeCloseTo(movingGlow(both, 0.6)[0], 9)
  })

  it('builds over several loops of a fast drill', () => {
    const drill: Effort = { ...both, loops: 4 }
    expect(movingGlow(drill, 4 * 0.6)[0]).toBeCloseTo(0.7, 9)
    expect(movingGlow(drill, 4 * 0.6 + 1)[0]).not.toBeCloseTo(0.7, 1)
    expect(movingGlow(drill, 4 * 1.6)[0]).toBeCloseTo(0.7, 9)
  })

  it('never reaches full while it moves, and holds full when steady', () => {
    expect(Math.max(...PHASES.map((p) => movingGlow(both, p)[0]))).toBe(MOVING_GLOW_MAX)
    expect(movingGlow({ kind: 'hold', left: [[0, 1]] }, 0.3)).toEqual([1, 1])
    expect(movingGlow({ kind: 'hold', left: [[0, 1]], right: [[0, 0]] }, 0.3)).toEqual([1, 0])
  })
})

describe('still frames', () => {
  it('lights both sides in full, whatever the moment', () => {
    for (const p of PHASES) expect(stillGlow(both, p)).toEqual([1, 1])
  })

  it('lights the working side of a one-sided move, or the next one to work', () => {
    expect(stillGlow(alternating, 0.1)).toEqual([1, 0])
    expect(stillGlow(alternating, 0.6)).toEqual([0, 1])
    expect(stillGlow(alternating, 0.45)).toEqual([0, 1])
    expect(stillGlow(alternating, 0.95)).toEqual([1, 0])
    expect(stillGlow({ ...alternating, left: [[0, 0]] }, 0.1)).toEqual([0, 1])
    // The right side starts in the fourth of four loops.
    const slow: Effort = {
      ...alternating,
      left: [[0, 0]],
      right: [
        [0.7, 0],
        [0.8, 1],
        [0.9, 0],
      ],
      loops: 4,
    }
    expect(stillGlow(slow, 0)).toEqual([0, 1])
  })

  it('keeps a stretch as soft as it moves', () => {
    expect(stillGlow({ kind: 'stretch', left: [[0, 0.5]] }, 0)).toEqual([0.5, 0.5])
    expect(stillGlow({ kind: 'stretch', left: [[0, 0]], right: [[0, 0.5]] }, 0)).toEqual([0, 0.5])
  })
})

describe('from a still into the loop', () => {
  const period = 0.8
  const FRAME = 1 / 120

  it('eases to the curve, then follows it', () => {
    const glow = createGlowClock(both, 2)
    expect(glow(0.4, true)).toEqual([1, 1])
    let last = MOVING_GLOW_MAX
    for (let t = 0.4; t < 0.4 + RESUME_SECONDS; t += FRAME) {
      const [now] = glow(t, false)
      expect(Math.abs(now - last)).toBeLessThan(0.08)
      last = now
    }
    expect(glow(0.4 + RESUME_SECONDS, false)).toEqual(movingGlow(both, 0.2 + RESUME_SECONDS / 2))
  })

  it('eases out of a still held just before a side lights', () => {
    const glow = createGlowClock(alternating, period)
    expect(glow(0.49 * period, true)).toEqual([0, 1])
    expect(glow(0.49 * period + FRAME, false)[1]).toBeGreaterThan(0.9)
  })

  it('never lights both sides at once, wherever it was held', () => {
    for (const p of PHASES) {
      const glow = createGlowClock(alternating, period)
      glow(p * period, true)
      const lit = Array.from({ length: 40 }, (_, i) => glow(p * period + i * FRAME, false))
      expect({ p, together: lit.filter(([l, r]) => l > 0 && r > 0) }).toEqual({ p, together: [] })
    }
  })
})

describe('the figure', () => {
  const clip = 'back_squat'
  const fades = (block: Float32Array) => [
    ...block.subarray(BONE_FLOATS + SCENE_HAIR + 2, BONE_FLOATS + SCENE_HAIR + 4),
  ]

  it('stays lit in full without an entry', () => {
    const unlisted = 'foam_roll_quads'
    expect(EFFORT_BY_CLIP).not.toHaveProperty(unlisted)
    const player = createChalkPlayer(unlisted, MOTION_BASE64[unlisted])
    for (const p of [0, 0.3, 0.7]) expect(fades(player.packed(p * player.period))).toEqual([0, 0])
  })

  it('follows its entry', () => {
    const player = createChalkPlayer(clip, MOTION_BASE64[clip])
    const [left] = movingGlow(EFFORT_BY_CLIP[clip], 0.2)
    expect(left).toBeGreaterThan(0)
    expect(left).toBeLessThan(0.4)
    expect(fades(player.packed(0.2 * player.period))[0]).toBeCloseTo(1 - left, 5)
  })

  it('keeps building past the end of the clip in a fast drill', () => {
    const player = createChalkPlayer('jog', MOTION_BASE64.jog)
    const { loops } = EFFORT_BY_CLIP.jog
    const fade = (loop: number) => fades(player.packed(loop * player.period))[0]
    expect(fade(0)).toBeCloseTo(0.7, 5)
    expect(fade(1)).toBeLessThan(0.6)
    expect(fade(2)).toBeLessThan(fade(1))
    expect(fade(loops!)).toBeCloseTo(0.7, 5)
  })

  it('carries each side to the shader, and tells a still from the loop', () => {
    const player = createChalkPlayer(clip, MOTION_BASE64[clip], { effort: alternating })
    expect(fades(player.packed(0.6 * player.period))).toEqual([1, expect.closeTo(0.5, 5)])
    expect(fades(player.packed(0.6 * player.period, 0, true))).toEqual([1, 0])
    expect(fades(player.packed(0.1 * player.period, 0, true))).toEqual([0, 1])
  })

  it('knows the side of every joint', () => {
    const bits = (side: string) => {
      const found = CHALK_SHADER.match(new RegExp(`let ${side}=vec2u\\((\\d+)u,(\\d+)u\\);`))!
      return JOINT_NAMES.filter((_, i) => (Number(found[1 + (i >> 5)]) >>> (i & 31)) & 1)
    }
    expect(bits('l')).toEqual(JOINT_NAMES.filter((name) => name.endsWith('_l')))
    expect(bits('r')).toEqual(JOINT_NAMES.filter((name) => name.endsWith('_r')))
    expect(bits('l')).toHaveLength(23)
    // Going by position instead leaves specks on the inner thigh, too few for the glow check to see.
    expect(CHALK_SHADER).toContain(
      'out.side=select(select(near,jointSide(v.joints.y),near==0),0,v.joints.w==3u);'
    )
  })
})

describe('the entries', () => {
  const entries = Object.entries(EFFORT_BY_CLIP)

  it('covers every clip the app shows with a muscle lit, and no others', () => {
    const lit = Object.keys(FIGURE_CLIP_BY_SLUG).filter((slug) => {
      const { primary, supporting } = musclesForExercise(slug)
      return primary.length + supporting.length > 0
    })
    const clips = new Set(lit.map((slug) => teachingClipForSlug(slug)))
    expect(clips.size).toBe(172)
    expect(Object.keys(EFFORT_BY_CLIP).sort()).toEqual([...clips].sort())
  })

  it('matches the kinds and one-sided clips in the spec', () => {
    const table = Object.fromEntries(
      Object.keys(SPEC).map((kind) => [
        kind,
        entries
          .filter(([, effort]) => effort.kind === kind)
          .map(([clip, effort]) => clip + (effort.right ? '*' : ''))
          .sort(),
      ])
    )
    const spec = Object.entries(SPEC).map(([kind, clips]) => [
      kind,
      clips.trim().split(/\s+/).sort(),
    ])
    expect(table).toEqual(Object.fromEntries(spec))
  })

  it('takes at least 0.25 s from dark to full', () => {
    const quick = entries.flatMap(([clip, { left, right }]) =>
      [left, right ?? left]
        .map((curve) => quickestFade(curve, cycle(EFFORT_BY_CLIP[clip], PERIODS[clip])))
        .filter((seconds) => seconds < 0.25)
        .map((seconds) => `${clip} ${seconds.toFixed(3)}`)
    )
    expect(quick).toEqual([])
  })

  it('never pulses more than three times in a second', () => {
    expect(pulsesInASecond(alternating, 0.8)).toBe(3)
    expect(pulsesInASecond(alternating, 0.5)).toBe(4)
    const busy = entries.filter(([clip, effort]) => pulsesInASecond(effort, PERIODS[clip]) > 3)
    expect(busy.map(([clip]) => clip)).toEqual([])
  })

  // As WCAG 2.3.1 counts them, over every skin tone and the kit.
  it('never flashes more than three times in a second', () => {
    expect(flashesInASecond(alternating, 0.8)).toBe(3)
    expect(flashesInASecond(alternating, 0.5)).toBeGreaterThan(3)
    const busy = entries.filter(([clip, effort]) => flashesInASecond(effort, PERIODS[clip]) > 3)
    expect(busy.map(([clip]) => clip)).toEqual([])
  }, 30_000)

  // The still's side has to be out by then, so with less time it would snap off.
  it('leaves a still 0.1 s to fade before the other side lights', () => {
    expect(untilOtherSide(alternating, 0.45, 1)).toBeCloseTo(0.45 + 0.1, 2)
    expect(untilOtherSide(alternating, 0.35, 1)).toBeCloseTo(0.15, 2)
    const abrupt = entries
      .filter(([, effort]) => effort.right)
      .flatMap(([clip, effort]) =>
        [0, FIGURE_KEY_PHASE[clip] ?? 0]
          .filter((phase) => untilOtherSide(effort, phase, PERIODS[clip]) < 0.1)
          .map((phase) => `${clip} at ${phase}`)
      )
    expect(abrupt).toEqual([])
  })

  it('reaches full in every clip that is not a stretch, and stays soft in a stretch', () => {
    const wrong = entries.filter(([, { kind, left, right }]) => {
      const peak = Math.max(...[...left, ...(right ?? [])].map(([, glow]) => glow))
      return peak !== (kind === 'stretch' ? 0.5 : 1)
    })
    expect(wrong.map(([clip]) => clip)).toEqual([])
  })

  it('has rising phases and brightness within range', () => {
    const bad = entries.filter(([, { left, right }]) =>
      [left, right ?? left].some(
        (curve) =>
          !curve.length ||
          curve.some(
            ([p, g], i) => p < 0 || p >= 1 || g < 0 || g > 1 || (i > 0 && p <= curve[i - 1][0])
          )
      )
    )
    expect(bad.map(([clip]) => clip)).toEqual([])
  })

  it('never lights both sides of a one-sided move at once', () => {
    // Two curves that meet for a thousandth of the loop
    const brief: Effort = {
      ...alternating,
      left: [
        [0, 0],
        [0.2, 1],
        [0.5012, 0],
      ],
      right: [
        [0.5001, 0],
        [0.7, 1],
        [0.9, 0],
      ],
    }
    expect([overlaps(alternating), overlaps(brief)]).toEqual([false, true])
    const bad = entries.filter(([, effort]) => overlaps(effort))
    expect(bad.map(([clip]) => clip)).toEqual([])
  })
})
