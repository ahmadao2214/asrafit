/** Runtime exercise figure: shared types. Metres, z up, floor at z = 0. */
import type { FigurePalette } from './palette'
export type Vec3 = [number, number, number]

/** One posed frame, as recorded. The motion file reproduces this; the rig consumes it. */
export interface FrameInputs {
  /** 55 named joint positions (ClipConsts.jointNames). */
  joints: Record<string, Vec3>
  footUpL: Vec3
  footUpR: Vec3
  /** 3x3, rows. Columns are the head's axes. */
  headR: [Vec3, Vec3, Vec3]
  /** 4x4, rows: prop bind pose to world. Null when the exercise has no prop. */
  propM: number[][] | null
  /** 4x4, rows: optional secondary moving prop (e.g. second dumbbell). */
  prop2M?: number[][] | null
}

export type PropKind =
  | 'kettlebell'
  | 'barbell'
  | 'dumbbell'
  | 'medball'
  | 'trapbar'
  | 'dowel'
  | 'cable_bar'
  | 'basketball'
  | 'rower_handle'
  | 'rower_seat'
  | 'ski_handle'
  | 'air_bike_arm'
  | 'rope'
  | 'd_handle'
  | 'row_handle'
  | 'pull_bar'
  | 'taut_band'
  | 'knee_band'
  | 'chest_band'
  | 'foot_band'
  | 'weight_plate'
  | 'band'
  | SportGear
  | null
/** Drawn only by the plan payoff's sports (`chalk/apparatus.ts`). No exercise uses them. */
export type SportGear =
  | 'soccer_ball'
  | 'volleyball'
  | 'pickleball_paddle'
  | 'pickleball'
  | 'tennis_racquet'
  | 'tennis_ball'
  | 'badminton_racquet'
  | 'shuttle'
  | 'pom_pom'
  | 'rugby_ball'
  | 'disc'
  | 'baseball_bat'
  | 'baseball'
  | 'softball_bat'
  | 'softball'
  | 'football'
  | 'golf_club'
  | 'golf_ball'
  | 'cricket_bat'
  | 'cricket_ball'
  | 'field_hockey_stick'
  | 'field_hockey_ball'
  | 'ice_hockey_stick'
  | 'puck'
  | 'crosse'
  | 'lacrosse_ball'
export type EnvKind =
  | 'bench'
  | 'box'
  | 'highbar'
  | 'lowbar'
  | 'dipbars'
  | 'incline_bench'
  | 'foam_roller'
  | 'stability_ball'
  | 'wall'
  | 'lat_machine'
  | 'hoop'
  | 'rower'
  | 'ski_erg'
  | 'air_bike'
  | 'sled'
  | 'tank'
  | 'cable_station'
  | 'band_post'
  | 'ankle_bar'
  | SportVenue
  | null
/** The one landmark of the court or field behind each payoff sport. */
export type SportVenue =
  | 'soccer_goal'
  | 'volleyball_net'
  | 'pickleball_net'
  | 'tennis_net'
  | 'badminton_net'
  | 'home_plate'
  | 'end_zone'
  | 'starting_blocks'
  | 'grass_course'
  | 'dojo_mat'
  | 'wrestling_mat'
  | 'panel_mat'
  | 'swim_block'
  | 'try_line'
  | 'disc_field'
  | 'golf_tee'
  | 'stumps'
  | 'field_hockey_goal'
  | 'ice_rink'
  | 'lacrosse_goal'
  /** The barbell, on the bone that can fade: it is too wide to shrink into two hands. */
  | 'loaded_bar'

/** A level orthographic camera. */
export interface FigureCamera {
  right: Vec3
  /** From the figure toward the camera. */
  dir: Vec3
  up: Vec3
  /** Frame centre along `right`, metres. */
  uc: number
  /** Frame centre height, metres. */
  zc: number
  /** Frame width, metres. */
  ortho: number
  /** Frame width / height (the approved frame's shape; the plank's is 2). */
  aspect: number
}

export interface ClipConsts {
  clip: string
  fps: number
  frameCount: number
  prop: PropKind
  /** Optional secondary moving prop (v3 .wfm; null on v2). */
  prop2?: PropKind
  /** Held in place of `prop` for part of the sequence. Only the plan payoff swaps. */
  opens?: 'kettlebell'
  /** Optional static environment prop (v3 .wfm; null on v2). */
  env?: EnvKind
  /** Static 4x4 row-major world transform of `env` (v3 .wfm). */
  envM?: number[][] | null
  /** Analytic dimensions for `env` (4 floats, meaning depends on `env` kind). */
  envDims?: [number, number, number, number] | null
  camera: FigureCamera
  jointNames: string[]
}

/** Floats in the base v2 packed prefix (610 vec4). */
export const PACKED_BASE_FLOATS = 2440
/** Floats in one packed block (620 vec4: 610 base + 10 v3 multi-prop/env). */
export const PACKED_FLOATS = 2480

export interface FigureRenderer<P = FigurePalette> {
  /** Draw one frame into `target`. The player supplies the renderer-specific frame block. */
  render(target: GPUTextureView, packed: Float32Array): void
  /** Recolour the figure (sport, scheme, earned kit): one uniform write, no shader rebuild. */
  setPalette(palette: P): void
  /** GPU milliseconds per pass of the last frame, when created with `timing` (development). */
  readTimings?: () => Promise<number[]>
  destroy(): void
}

export interface FigureRendererOptions<P = FigurePalette> {
  format: GPUTextureFormat
  /** Target size in physical pixels. */
  width: number
  height: number
  /** Prop signed-distance grid, 8-bit: value = clamp(d / 0.014, -1, 1) * 127 + 128. Index (i * ny + j) * nz + k. */
  propSdf?: { data: Uint8Array; shape: [number, number, number]; voxelM: number; ijk0: Vec3 }
  /** The colours, in the renderer’s own palette format. */
  palette?: P
  /** Measure GPU time per pass (needs the `timestamp-query` device feature). Development only. */
  timing?: boolean
}

export type CreateFigureRenderer<P = FigurePalette> = (
  device: GPUDevice,
  opts: FigureRendererOptions<P>
) => FigureRenderer<P>
