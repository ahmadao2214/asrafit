import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { EXERCISES } from '../../convex/seedData'
import {
  FIGURE_CLIP_BY_SLUG,
  FIGURE_KEY_PHASE,
  FIGURE_MOTION_PENDING,
  figureClipForSlug,
  teachingClipForSlug,
} from '../exerciseFigure/clips'
import { createFigurePlayer } from '../exerciseFigure/figurePlayer'
import {
  base64ToBytes,
  createFrameInputs,
  decodeMotion,
  sampleMotion,
} from '../exerciseFigure/motion'
import { COMPOSE_WGSL } from '../exerciseFigure/renderer/figureWgsl'

describe('exercise figure clips', () => {
  it('maps every seeded exercise to a motion that ships, or lists it as pending', () => {
    const slugs = new Set(EXERCISES.map((e) => e.slug))
    const badMappings = Object.entries(FIGURE_CLIP_BY_SLUG).filter(
      ([slug, clip]) => !slugs.has(slug) || typeof MOTION_BASE64[clip] !== 'string'
    )
    expect(badMappings).toEqual([])
    const uncovered = EXERCISES.map((e) => e.slug).filter(
      (slug) => figureClipForSlug(slug) === null && !FIGURE_MOTION_PENDING.includes(slug)
    )
    expect(uncovered).toEqual([])
  })

  it('lists as pending only seeded exercises that have no motion yet', () => {
    const slugs = new Set(EXERCISES.map((e) => e.slug))
    const stale = FIGURE_MOTION_PENDING.filter(
      (slug) => !slugs.has(slug) || figureClipForSlug(slug) !== null
    )
    expect(stale).toEqual([])
    expect(FIGURE_MOTION_PENDING).toEqual([])
  })

  it('teaches the named movement unless a shared clip or historical filename is explicit', () => {
    // Compare independently of the registry. Merely checking that every file exists
    // misses swaps between two otherwise valid clips.
    const exceptions: Record<string, string> = {
      goblet_squat: 'goblet',
      reverse_lunge: 'lunge',
      romanian_deadlift: 'rdl',
      worlds_greatest_stretch: 'wgs',
      '90_90_hip_stretch': 'hip_90_90',
      lateral_step_up: 'lateral_step_up_clean',
      single_leg_squat_box: 'single_leg_squat_box_clean',
      // Intentional shared motions
      weighted_pull_up: 'pull_up',
      single_leg_deadlift: 'single_leg_rdl',
      elevated_inverted_row: 'inverted_row',
      ascending_skater_jumps: 'skater_jump',
      lateral_single_leg_bounds: 'skater_jump',
      skater_hops: 'skater_jump',
      broad_jump_warmup: 'broad_jump',
      drop_jump: 'depth_jump',
      standing_long_jump: 'broad_jump',
      ab_bicycle: 'bicycle_crunch',
      core_bicycle: 'bicycle_crunch',
      elbow_side_plank: 'side_plank',
      high_knees_drill: 'high_knees',
      explosive_pushup_warmup: 'explosive_pushup',
      med_ball_chest_pass_warmup: 'med_ball_chest_pass',
      med_ball_rotational_pass: 'med_ball_rotational_throw',
      plyo_push_up: 'explosive_pushup',
      waiter_carry: 'single_arm_overhead_carry',
      band_assisted_nordic_curl: 'nordic_curl',
    }
    for (const { slug } of EXERCISES) {
      if (FIGURE_MOTION_PENDING.includes(slug)) {
        expect(teachingClipForSlug(slug)).toBeNull()
        continue
      }
      const expected =
        exceptions[slug] ?? (Object.hasOwn(MOTION_BASE64, 'adapt_' + slug) ? 'adapt_' + slug : slug)
      expect({ slug, clip: figureClipForSlug(slug) }).toEqual({ slug, clip: expected })
      // The raw box jump stays available in the dev viewer for diagnosis.
      expect(teachingClipForSlug(slug)).toBe(slug === 'box_jump' ? 'box_jump_warmup' : expected)
    }
  })

  it('uses every shipped motion at least once', () => {
    // First Run's finishes play the kettlebell chop. The three woodchop exercises have their own.
    expect([...new Set([...Object.values(FIGURE_CLIP_BY_SLUG), 'woodchop'])].sort()).toEqual(
      Object.keys(MOTION_BASE64).sort()
    )
  })

  it('finds a motion by slug, and nothing for anything else', () => {
    expect(figureClipForSlug('romanian_deadlift')).toBe('rdl')
    expect(figureClipForSlug('back_squat')).toBe('back_squat')
    expect(figureClipForSlug('bench_press')).toBe('bench_press')
    expect(figureClipForSlug('pull_up')).toBe('pull_up')
    expect(figureClipForSlug('nordic_curl')).toBe('nordic_curl')
    expect(figureClipForSlug('band_assisted_nordic_curl')).toBe('nordic_curl')
    expect(figureClipForSlug('snap_down')).toBe('snap_down')
    expect(figureClipForSlug('drop_landing')).toBe('drop_landing')
    expect(figureClipForSlug('db_bench_press')).toBe('adapt_db_bench_press')
    expect(figureClipForSlug('foam_roll_quads')).toBe('foam_roll_quads')
    expect(figureClipForSlug('wall_push_up')).toBe('wall_push_up')
    expect(figureClipForSlug('stability_ball_plank')).toBe('stability_ball_plank')
    expect(figureClipForSlug('unmapped_placeholder_lift')).toBeNull()
    expect(figureClipForSlug('constructor')).toBeNull()
    expect(figureClipForSlug('')).toBeNull()
    expect(figureClipForSlug(null)).toBeNull()
    expect(figureClipForSlug(undefined)).toBeNull()
  })

  it('decodes every shipped motion and produces finite packed frames at its key phase', () => {
    const failures: string[] = []
    for (const [clip, b64] of Object.entries(MOTION_BASE64)) {
      const player = createFigurePlayer(base64ToBytes(b64))
      const phase = FIGURE_KEY_PHASE[clip] ?? 0
      const packed = player.packed(phase * player.period, 0)
      if (!packed.every(Number.isFinite)) failures.push(clip)
    }
    expect(failures).toEqual([])
  })

  it('names a teaching pose for every motion, inside its loop', () => {
    const clips = Object.values(FIGURE_CLIP_BY_SLUG)
    const missing = clips.filter((clip) => typeof FIGURE_KEY_PHASE[clip] !== 'number')
    expect(missing).toEqual([])
    const outside = clips.filter(
      (clip) => !(FIGURE_KEY_PHASE[clip] >= 0 && FIGURE_KEY_PHASE[clip] < 1)
    )
    expect(outside).toEqual([])
  })

  // The scripted jog and skip crouched and shuffled. A real stride leaves the floor and pushes off a long leg.
  it.each(['jog', 'skip'])('moves like a real stride in %s', (clip) => {
    const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
    const { loopFrames, consts } = motion
    const frame = createFrameInputs(motion)
    const sub = (a: readonly number[], b: readonly number[]) => a.map((v, k) => v - b[k])
    const size = (a: readonly number[]) => Math.hypot(...a)
    let highest = 0
    let handGap = Infinity
    const pushOff = { l: 0, r: 0 }
    const knees = { l: [] as number[][], r: [] as number[][] }
    for (let i = 0; i < loopFrames; i++) {
      sampleMotion(motion, i / consts.fps, frame)
      const J = frame.joints
      highest = Math.max(highest, Math.min(J.ball_l[2], J.ball_r[2]))
      for (const side of ['l', 'r'] as const) {
        const [hip, knee, ankle] = [J[`thigh_${side}`], J[`calf_${side}`], J[`foot_${side}`]]
        knees[side].push(sub(knee, hip))
        // Only the leg that is pushing: its foot behind the hip (+y) and still on the floor.
        if (ankle[1] > hip[1] && J[`ball_${side}`][2] < 0.03) {
          const straight = size(sub(ankle, hip)) / (size(sub(knee, hip)) + size(sub(ankle, knee)))
          pushOff[side] = Math.max(pushOff[side], straight)
        }
        const hand = sub(J[`middle_01_${side}`], hip)
        const thigh = sub(knee, hip)
        const along = hand.reduce((sum, v, k) => sum + v * thigh[k], 0) / size(thigh) ** 2
        const nearest = Math.max(0, Math.min(along, 1))
        handGap = Math.min(handGap, size(hand.map((v, k) => v - thigh[k] * nearest)))
      }
    }
    const jolt = Math.max(
      ...Object.values(knees).flatMap((path) =>
        path.map((at, i) => {
          const [before, after] = [path.at(i - 1)!, path[(i + 1) % loopFrames]]
          return size(at.map((v, k) => before[k] - 2 * v + after[k])) * consts.fps ** 2
        })
      )
    )
    expect(highest).toBeGreaterThan(0.06)
    expect(Math.min(pushOff.l, pushOff.r)).toBeGreaterThan(0.92)
    // The thigh is about 11 cm across from its middle to its side, plus half a hand.
    expect(handGap).toBeGreaterThan(0.17)
    // The knee does not snap: m/s² against the hip.
    expect(jolt).toBeLessThan(100)
  })

  // #520: the elbows flapped 64 to 69 degrees out to the sides.
  it.each(['jog', 'skip', 'a_skip', 'b_skip', 'power_skip', 'butt_kicks'])(
    'keeps the elbows by the ribs in %s',
    (clip) => {
      const motion = decodeMotion(base64ToBytes(MOTION_BASE64[clip]))
      const frame = createFrameInputs(motion)
      let widest = 0
      for (let i = 0; i < 50; i++) {
        sampleMotion(motion, ((i / 50) * motion.loopFrames) / motion.consts.fps, frame)
        for (const [side, other] of [
          ['l', 'r'],
          ['r', 'l'],
        ]) {
          const shoulder = frame.joints[`upperarm_${side}`]
          const out = shoulder.map((v, k) => v - frame.joints[`upperarm_${other}`][k])
          const upperArm = frame.joints[`lowerarm_${side}`].map((v, k) => v - shoulder[k])
          const sideways = out.reduce((sum, v, k) => sum + v * upperArm[k], 0)
          const angle = Math.asin(sideways / Math.hypot(...out) / Math.hypot(...upperArm))
          widest = Math.max(widest, (angle * 180) / Math.PI)
        }
      }
      expect(widest).toBeLessThan(30)
    }
  )

  it('bakes no paper colour into the shader: the board comes from the palette', () => {
    expect(COMPOSE_WGSL).not.toMatch(/const BG = vec3f/)
    expect(COMPOSE_WGSL).toContain('var col = P.bg.rgb;')
  })
})
