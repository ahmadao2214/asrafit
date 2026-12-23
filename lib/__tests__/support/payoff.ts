// Shared by the payoffSequence*.test.ts files, which are split so CI can run them side by side.
import { PAYOFF_MOTION_BASE64 } from '../../../assets/exercise-figure'
import {
  type PayoffChainId,
  type PayoffSequencePlayer,
} from '../../exerciseFigure/chalk/payoffSequence'
import { CHALK_PALETTE_FLOATS, chalkPalette } from '../../exerciseFigure/chalk/palette'
import { BONE_FLOATS, SCENE_HAIR } from '../../exerciseFigure/chalk/renderer'
import { apply } from '../../exerciseFigure/chalk/pose'
import { VENUE } from '../../exerciseFigure/rig/constants'

export const FRAME = 1 / 60
/** Offsets of the lit skin, its shadow and the shorts in the chalk palette (`chalkPalette`). */
export const SKIN = 40
export const SHORTS = 14 * 4
export const CASES: [PayoffChainId, string, number | null][] = [
  ['basketball', 'basketball', null],
  // Racquetball shows its training category's chain, and so does a sport we add later.
  ['endurance', 'new-sport', 1],
  ['power', 'new-sport', 2],
  ['rotation', 'racquetball', 3],
  ['strength', 'new-sport', 4],
  ['soccer', 'soccer', 1],
  ['volleyball', 'volleyball', 2],
  ['pickleball', 'pickleball', 3],
  ['football', 'football', 4],
  ['weightlifting', 'weightlifting', 4],
  ['fitness', 'general-fitness', 2],
  ['sprints', 'track-sprints-jumps', 2],
  ['distance', 'track-distance', 1],
  ['tennis', 'tennis', 3],
  ['baseball', 'baseball', 3],
  ['softball', 'softball', 3],
  ['badminton', 'badminton', 3],
  ['golf', 'golf', 3],
  ['cricket', 'cricket', 3],
  ['field-hockey', 'field-hockey', 1],
  ['ice-hockey', 'ice-hockey', 4],
  ['lacrosse', 'lacrosse', 1],
  ['layout', 'ultimate-frisbee', 1],
  ['corner', 'rugby', 1],
  ['block', 'swimming', 4],
  ['platform', 'diving', 2],
  ['toetouch', 'cheerleading', 2],
  ['tuck', 'gymnastics', 2],
  ['shot', 'wrestling', 4],
  ['roundhouse', 'martial-arts', 4],
  ['course', 'cross-country', 1],
]
/** What each move built by `build-sport-payoffs.py` lands in, and when. */
export const MOVES: {
  sport: string
  clip: keyof typeof PAYOFF_MOTION_BASE64
  base: 'bodyweight_squat' | 'lunge'
  into: number
  land: number
}[] = [
  { sport: 'soccer', clip: 'soccer_strike', base: 'lunge', into: 2.02, land: 2.25 },
  {
    sport: 'volleyball',
    clip: 'volleyball_spike',
    base: 'bodyweight_squat',
    into: 2.2,
    land: 2.25,
  },
  { sport: 'pickleball', clip: 'pickleball_drop', base: 'lunge', into: 1.95, land: 2.25 },
  { sport: 'tennis', clip: 'tennis_forehand', base: 'lunge', into: 1.95, land: 2.25 },
  { sport: 'baseball', clip: 'baseball_swing', base: 'lunge', into: 1.95, land: 2.25 },
  { sport: 'softball', clip: 'softball_swing', base: 'lunge', into: 1.95, land: 2.25 },
  {
    sport: 'badminton',
    clip: 'badminton_smash',
    base: 'lunge',
    into: 1.95,
    land: 2.25,
  },
  { sport: 'martial-arts', clip: 'roundhouse', base: 'bodyweight_squat', into: 2.86, land: 2.25 },
  { sport: 'wrestling', clip: 'double_leg', base: 'bodyweight_squat', into: 2.86, land: 2.25 },
  { sport: 'gymnastics', clip: 'back_tuck', base: 'bodyweight_squat', into: 2.86, land: 2.25 },
  { sport: 'cheerleading', clip: 'toe_touch', base: 'bodyweight_squat', into: 2.86, land: 2.25 },
  { sport: 'golf', clip: 'golf_drive', base: 'lunge', into: 2.08, land: 2.25 },
  { sport: 'cricket', clip: 'cricket_drive', base: 'lunge', into: 1.95, land: 2.25 },
  { sport: 'field-hockey', clip: 'field_hockey_hit', base: 'lunge', into: 2.02, land: 2.25 },
  { sport: 'ice-hockey', clip: 'slap_shot', base: 'bodyweight_squat', into: 2.5, land: 2.25 },
  { sport: 'lacrosse', clip: 'lacrosse_shot', base: 'lunge', into: 2.02, land: 2.25 },
]
/** The runs that leave the picture instead of landing. */
export const LEAVERS = [
  'football',
  'track-distance',
  'track-sprints-jumps',
  'cross-country',
  'diving',
  'swimming',
  'rugby',
  'ultimate-frisbee',
]
/** The leavers that end lying down: they fade where they lie. */
export const LIERS = ['rugby', 'ultimate-frisbee']
/** The sports that open with high knees, not their category's jump (`opener: 'field'`). */
export const FIELD: PayoffChainId[] = ['field-hockey', 'lacrosse']
/** The runs that do too: they step straight out of the knees (`opener: 'run'`). */
export const RUNS: PayoffChainId[] = ['course', 'corner']
export const ATHLETES = ['standard', 'female'] as const

/** Plays from `t` for `seconds` at 60 Hz. Returns the clock it stopped at. */
export function play(
  player: PayoffSequencePlayer,
  t: number,
  seconds: number,
  each: (block: Float32Array, at: number) => void = () => {}
) {
  for (let i = 1; i <= Math.round(seconds / FRAME); i++)
    each(player.packed(t + i * FRAME), i * FRAME)
  return t + Math.round(seconds / FRAME) * FRAME
}
/** Plays up to a tap in the longest steps the player takes, for tests that judge what follows it. */
export function playTo(player: PayoffSequencePlayer, tap: number) {
  const lead = tap - 2 * FRAME
  // The player moves at most 0.1 s a frame, so longer steps would leave it behind the tap.
  const steps = Math.ceil(lead / 0.099)
  for (let i = 0; i <= steps; i++) player.packed((lead * i) / steps)
  return play(player, lead, 2 * FRAME)
}
/** Where the first broken number is, or -1. A plain loop: it runs on every float of every frame. */
export function firstBad(block: Float32Array) {
  for (let i = 0; i < block.length; i++) if (!Number.isFinite(block[i])) return i
  return -1
}
/** Camera turn, degrees. */
export const yaw = (b: Float32Array) =>
  (Math.atan2(b[BONE_FLOATS + 1], b[BONE_FLOATS]) * 180) / Math.PI
export const slot = (b: Float32Array, k: number) =>
  b.slice(BONE_FLOATS + 12 + k * 16, BONE_FLOATS + 28 + k * 16)
/** How far the athlete has faded into the board, 0 (drawn in full) to 1. */
export const faded = (b: Float32Array) => b[BONE_FLOATS + SCENE_HAIR + 2]
/** How high the water stands when the place has some and its floor is open, or -Infinity. */
export const waterAt = ({ consts: { env } }: PayoffSequencePlayer, b: Float32Array) =>
  b[BONE_FLOATS + 64] === 3 ? VENUE[env as 'dive_platform' | 'swim_block'].water : -Infinity
export const shown = (m: Float32Array) => m.some((v) => v !== 0)

/** A GPU that swallows everything but the palette last written and the size of each mesh drawn. */
export function fakeGpu() {
  const g = globalThis as Record<string, unknown>
  g.GPUBufferUsage ??= { UNIFORM: 1, COPY_DST: 2, VERTEX: 32, INDEX: 64 }
  g.GPUTextureUsage ??= { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2, COPY_SRC: 4, COPY_DST: 8 }
  const seen = { palette: new Float32Array(), drawn: [] as number[] }
  const anything: unknown = new Proxy(() => {}, {
    get: (_, k) =>
      k === 'drawIndexed' ? (count: number) => void seen.drawn.push(count) : anything,
    apply: () => anything,
  })
  const device = {
    queue: {
      writeBuffer(_b: unknown, _o: number, data: ArrayBuffer, offset: number, bytes: number) {
        if (bytes === CHALK_PALETTE_FLOATS * 4)
          seen.palette = new Float32Array(data.slice(offset, offset + bytes))
      },
      writeTexture() {},
      submit() {},
    },
  }
  const gpu = new Proxy(device, {
    get: (d, k) => (k in d ? d[k as keyof typeof d] : anything),
  }) as unknown as GPUDevice
  return { gpu, seen, target: anything as GPUTextureView }
}
