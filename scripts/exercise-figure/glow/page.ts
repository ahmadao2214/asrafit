/** Runs in headless Chrome: draws the real figure on the GPU and hands back what it drew. */
import { MOTION_BASE64 } from '../../../assets/exercise-figure'
import type { Effort } from '../../../lib/exerciseFigure/chalk/effort'
import { chalkPalette } from '../../../lib/exerciseFigure/chalk/palette'
import { createPayoffSequencePlayer } from '../../../lib/exerciseFigure/chalk/payoffSequence'
import { createChalkPlayer } from '../../../lib/exerciseFigure/chalk/player'
import { BONE_FLOATS, SCENE_HAIR } from '../../../lib/exerciseFigure/chalk/renderer'
import { createFrameInputs, sampleMotion } from '../../../lib/exerciseFigure/motion'
import { loadPropSdf } from '../../../lib/exerciseFigure/props'
import type { SkinTone } from '../../../lib/exerciseFigure/skinTone'

type Athlete = 'standard' | 'female'

export interface Frame {
  /** Loop phase, 0 to 1. */
  phase: number
  azimuth?: number
  still?: boolean
  /** Brightness of the left and right side, in place of the clip's own. */
  glow?: readonly [number, number]
}
export interface DemoJob {
  clip: string
  slug: string
  athlete: Athlete
  scheme?: 'chalkboard' | 'whiteboard'
  tone?: SkinTone
  effort?: Effort
  width: number
  frames: Frame[]
}
export interface PayoffJob {
  sport: string
  categoryId?: number
  athlete: Athlete
  width: number
  height: number
  /** Which frames to draw: `to` is left out. */
  from: number
  to: number
  fps: number
}
/** The largest change of any colour channel between two frames, and where. */
export interface Jump {
  change: number
  /** Share of the figure's frame that changed by more than `NOTICED`, 0 to 1. */
  share: number
  x: number
  y: number
}

/** `halves.left.right`: with the left side alone lit, what changed on the right half. */
export type Halves = Record<'left' | 'right', Record<'left' | 'right', number>>

const FORMAT = 'rgba8unorm'
/** Both sides, the left alone, the right alone. */
const SIDES = [
  [1, 1],
  [1, 0],
  [0, 1],
] as const
/** The strip either side of the midline left out of `sides`, as a share of the frame. */
const SPINE = 0.01
/** A change of one colour channel, of 255, that counts towards `share`. */
const NOTICED = 24
let gpu: Promise<GPUDevice> | undefined
let failure = ''
const getDevice = () =>
  (gpu ??= (async () => {
    const adapter = await navigator.gpu?.requestAdapter()
    if (!adapter) throw new Error('No WebGPU adapter')
    const device = await adapter.requestDevice()
    device.addEventListener('uncapturederror', (e) => {
      failure ||= (e as GPUUncapturedErrorEvent).error.message
    })
    return device
  })())

interface Drawn {
  createRenderer: ReturnType<typeof createChalkPlayer>['createRenderer']
  palette: Float32Array
  prop: ReturnType<typeof loadPropSdf>
  width: number
  height: number
}

async function canvas({ createRenderer, palette, prop, width, height }: Drawn) {
  const device = await getDevice()
  const renderer = createRenderer(device, {
    format: FORMAT,
    width,
    height,
    palette,
    propSdf: prop,
  })
  const target = device.createTexture({
    size: [width, height],
    format: FORMAT,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  })
  const stride = Math.ceil((width * 4) / 256) * 256
  const read = device.createBuffer({
    size: stride * height,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  return {
    setPalette: renderer.setPalette,
    async draw(packed: Float32Array): Promise<Uint8Array<ArrayBuffer>> {
      renderer.render(target.createView(), packed)
      const encoder = device.createCommandEncoder()
      encoder.copyTextureToBuffer({ texture: target }, { buffer: read, bytesPerRow: stride }, [
        width,
        height,
      ])
      device.queue.submit([encoder.finish()])
      await read.mapAsync(GPUMapMode.READ)
      const rows = new Uint8Array(read.getMappedRange())
      const out = new Uint8Array(width * height * 4)
      for (let y = 0; y < height; y++)
        out.set(rows.subarray(y * stride, y * stride + width * 4), y * width * 4)
      read.unmap()
      if (failure) throw new Error(failure)
      return out
    },
    destroy() {
      renderer.destroy()
      target.destroy()
      read.destroy()
    },
  }
}

async function demo(job: DemoJob, visit: (pixels: Uint8Array<ArrayBuffer>, i: number) => unknown) {
  const player = createChalkPlayer(job.clip, MOTION_BASE64[job.clip], {
    athlete: job.athlete,
    effort: job.effort,
  })
  const { prop, prop2, camera } = player.motion.consts
  const height = Math.round(job.width / camera.aspect)
  const c = await canvas({
    createRenderer: player.createRenderer,
    palette: chalkPalette(job.slug, 'basketball', job.scheme ?? 'chalkboard', job.tone),
    prop: loadPropSdf(prop) ?? loadPropSdf(prop2 ?? null),
    width: job.width,
    height,
  })
  for (const [i, frame] of job.frames.entries()) {
    const block = player.packed(frame.phase * player.period, frame.azimuth, frame.still)
    if (frame.glow) frame.glow.forEach((g, k) => (block[BONE_FLOATS + SCENE_HAIR + 2 + k] = 1 - g))
    await visit(await c.draw(block), i)
  }
  c.destroy()
}

const digest = async (pixels: Uint8Array<ArrayBuffer>) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', pixels)).subarray(0, 8)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

function biggest(a: Uint8Array, b: Uint8Array, width: number): Jump {
  let change = 0
  let at = 0
  let noticed = 0
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(
      Math.abs(a[i] - b[i]),
      Math.abs(a[i + 1] - b[i + 1]),
      Math.abs(a[i + 2] - b[i + 2])
    )
    if (d > NOTICED) noticed++
    if (d > change) {
      change = d
      at = i >> 2
    }
  }
  return { change, share: noticed / (a.length / 4), x: at % width, y: Math.floor(at / width) }
}

const api = {
  /** A fingerprint of every frame. */
  async hashes(job: DemoJob) {
    const out: string[] = []
    await demo(job, async (pixels) => out.push(await digest(pixels)))
    return out
  },
  /** The biggest change between each frame and the one before it. */
  async jumps(job: DemoJob) {
    const out: Jump[] = []
    let before: Uint8Array | null = null
    await demo(job, (pixels) => {
      if (before) out.push(biggest(before, pixels, job.width))
      before = pixels
    })
    return out
  },
  /**
   * Lights both sides, then the left alone, then the right alone, seen straight from the front or
   * the back. For each half of the body: how many pixels each side alone leaves different from
   * both together. The halves come from the hips in the recorded motion, not from the shader.
   */
  async sides({ phase, ...job }: Omit<DemoJob, 'frames'> & { phase: number }): Promise<Halves> {
    const player = createChalkPlayer(job.clip, MOTION_BASE64[job.clip], { athlete: job.athlete })
    const time = phase * player.period
    const { joints } = sampleMotion(player.motion, time, createFrameInputs(player.motion))
    const { thigh_l: l, thigh_r: r } = joints
    // Turn until the picture's sideways axis runs from the right hip to the left one.
    const look = player.packed(time)
    const wanted = Math.atan2(l[1] - r[1], l[0] - r[0])
    const now = Math.atan2(look[BONE_FLOATS + 1], look[BONE_FLOATS])
    const front = ((wanted - now) * 180) / Math.PI
    const halves: Halves = { left: { left: 0, right: 0 }, right: { left: 0, right: 0 } }
    for (const azimuth of [front, front + 180]) {
      const view = player.packed(time, azimuth)
      const [x, y, , centre] = view.subarray(BONE_FLOATS)
      const scale = view[BONE_FLOATS + 11]
      const across = (at: readonly number[]) =>
        (((at[0] * x + at[1] * y - centre) * scale + 1) / 2) * job.width
      const middle = (across(l) + across(r)) / 2
      const leftward = Math.sign(across(l) - across(r))
      const frames = SIDES.map((glow) => ({ phase, azimuth, glow }))
      let both = new Uint8Array()
      await demo({ ...job, frames }, (pixels, i) => {
        if (!i) return void (both = pixels)
        for (let k = 0; k < pixels.length; k += 4) {
          const out = (((k >> 2) % job.width) + 0.5 - middle) * leftward
          if (Math.abs(out) < SPINE * job.width) continue
          if ([0, 1, 2].some((c) => Math.abs(pixels[k + c] - both[k + c]) > NOTICED))
            halves[i === 1 ? 'left' : 'right'][out > 0 ? 'left' : 'right']++
        }
      })
    }
    return halves
  },
  /** A fingerprint of every frame of Step 6. */
  async payoffHashes(job: PayoffJob) {
    const player = createPayoffSequencePlayer(job)
    const palette = chalkPalette('', job.sport, 'chalkboard')
    const c = await canvas({
      createRenderer: player.createRenderer,
      palette,
      prop: loadPropSdf(player.consts.prop),
      width: job.width,
      height: job.height,
    })
    const out: string[] = []
    // The player counts the steps between calls, not the time it is given, so play up to `from`.
    for (let i = 0; i < job.from; i++) player.packed(i / job.fps)
    for (let i = job.from; i < job.to; i++)
      out.push(await digest(await c.draw(player.packed(i / job.fps))))
    c.destroy()
    return out
  },
}
export type FigureApi = typeof api
;(globalThis as unknown as { figure: FigureApi }).figure = api
