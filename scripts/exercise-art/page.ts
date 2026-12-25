/**
 * Runs in headless Chrome: draws one still of an exercise with the app's own figure and motion.
 *
 * The athlete picks the figure's skin tone, so a still comes in layers: the bare skin as a shape the
 * app tints, and one picture for each board that goes over it, with everything else and the shading
 * of the skin.
 */
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import { chalkPalette } from '../../lib/exerciseFigure/chalk/palette'
import { createChalkPlayer } from '../../lib/exerciseFigure/chalk/player'
import { BONE_FLOATS, createChalkRenderer } from '../../lib/exerciseFigure/chalk/renderer'
import { FIGURE_KEY_PHASE, teachingClipForSlug } from '../../lib/exerciseFigure/clips'
import { createFrameInputs, sampleMotion } from '../../lib/exerciseFigure/motion'
import { loadPropSdf } from '../../lib/exerciseFigure/props'
import {
  STRIP_ATHLETES,
  STRIP_LAYERS,
  stripCell,
  stripSize,
  type StripLayer,
} from '../../lib/exercisePictureStrip'
import { SCHEMES, type Scheme } from '../../lib/sportTokens'
import type { Pose } from './poses'

export interface StillJob {
  slug: string
  athlete: Athlete
  pose: Pose
  /** The still's side, pixels. */
  size: number
}

/** One exercise's file: each athlete's three layers, laid out by lib/exercisePictureStrip.ts. */
export type StripJob = Omit<StillJob, 'athlete'>

/** The figure is drawn this wide, then cut out and scaled down. */
const CANVAS = 1024
/** Clear space round the figure, as a share of the still. */
const MARGIN = 0.03
/** Coverage under this, of 255, is no part of the figure. */
const FAINT = 24
/** Half the floor line's length, in what `packed` returns. */
const FLOOR_LINE = BONE_FLOATS + 67
const FORMAT = 'rgba8unorm'
/** Where the palette keeps the skin's shadow and its light (chalk/palette.ts). */
const SKIN_SHADOW = 40
const SKIN_LIGHT = 44
/**
 * The skin's shadow is its light under this much of this colour, 0 to 1 and sRGB. One pair for all
 * five tones, within 15 of 255 of each tone's own shadow (skinTone.ts).
 */
const SHADE = 0.2
const SHADE_COLOUR = [36 / 255, 0, 0] as const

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

type Draw = (scheme: Scheme, shadow: number, light: number) => Promise<Uint8Array>

/** Draws the posed figure with nothing behind it, its skin in two greys: premultiplied RGBA. */
async function drawer({ slug, athlete, pose }: StillJob) {
  const device = await getDevice()
  const clip = teachingClipForSlug(slug)
  if (!clip) throw new Error(`${slug} has no motion`)
  const player = createChalkPlayer(clip, MOTION_BASE64[clip], { athlete })
  const { consts } = player.motion
  const time = (pose.phase ?? FIGURE_KEY_PHASE[clip]) * player.period

  // The camera stands at an angle to the hips, so exercises recorded facing any way line up.
  let azimuth = 0
  if (pose.turn !== undefined) {
    const { joints } = sampleMotion(player.motion, time, createFrameInputs(player.motion))
    const { thigh_l: left, thigh_r: right } = joints
    const camera = player.packed(time)
    const hips = Math.atan2(left[1] - right[1], left[0] - right[0])
    const own = Math.atan2(camera[BONE_FLOATS + 1], camera[BONE_FLOATS])
    azimuth = ((hips - own) * 180) / Math.PI + pose.turn
  }
  const scene = player.packed(time, azimuth, true)
  // No floor line: it would only make the figure smaller
  scene[FLOOR_LINE] = 0

  const [width, height] = [CANVAS, Math.round(CANVAS / consts.camera.aspect)]
  const draw: Draw = async (scheme, shadow, light) => {
    // No slug: a still this small has no room for the muscle glow
    const palette = chalkPalette('', 'basketball', scheme)
    palette.fill(shadow, SKIN_SHADOW, SKIN_SHADOW + 3)
    palette.fill(light, SKIN_LIGHT, SKIN_LIGHT + 3)
    const propSdf = loadPropSdf(consts.prop) ?? loadPropSdf(consts.prop2 ?? null)
    const options = { format: FORMAT, width, height, palette, propSdf } as const
    const renderer = createChalkRenderer(device, options, consts, athlete, true)
    const target = device.createTexture({
      size: [width, height],
      format: FORMAT,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    })
    renderer.render(target.createView(), scene)
    const stride = Math.ceil((width * 4) / 256) * 256
    const read = device.createBuffer({
      size: stride * height,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const encoder = device.createCommandEncoder()
    encoder.copyTextureToBuffer({ texture: target }, { buffer: read, bytesPerRow: stride }, [
      width,
      height,
    ])
    device.queue.submit([encoder.finish()])
    await read.mapAsync(GPUMapMode.READ)
    if (failure) throw new Error(failure)
    const rows = new Uint8Array(read.getMappedRange())
    const pixels = new Uint8Array(width * height * 4)
    for (let row = 0; row < height; row++)
      pixels.set(rows.subarray(row * stride, row * stride + width * 4), row * width * 4)
    read.unmap()
    for (const used of [renderer, target, read]) used.destroy()
    return pixels
  }
  return { draw, width, height }
}

interface Cut {
  x: number
  y: number
  side: number
}

/** The square to keep: the whole figure and its equipment, or the pose's closer cut. */
function cutOf(pixels: Uint8Array, width: number, { zoom = 1, at: [x, y] = [0.5, 0.5] }: Pose) {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity]
  for (let i = 0; i < pixels.length / 4; i++) {
    if (pixels[i * 4 + 3] < FAINT) continue
    const [column, row] = [i % width, Math.floor(i / width)]
    left = Math.min(left, column)
    right = Math.max(right, column)
    top = Math.min(top, row)
    bottom = Math.max(bottom, row)
  }
  if (right <= left) throw new Error('The figure drew nothing')
  const side = (Math.max(right - left, bottom - top) * (1 + 2 * MARGIN)) / zoom
  return {
    x: left + (right - left) * x - side / 2,
    y: top + (bottom - top) * y - side / 2,
    side,
  }
}

/** Shrinks the cut to the still's size by averaging, still premultiplied: 0 to 1 a channel. */
function shrink(pixels: Uint8Array, width: number, { x, y, side }: Cut, size: number) {
  const height = pixels.length / 4 / width
  const out = new Float32Array(size * size * 4)
  const pixel = side / size
  const overlap = (cell: number, from: number, to: number) =>
    Math.max(0, Math.min(cell + 1, to) - Math.max(cell, from))
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++) {
      const [x0, y0] = [x + column * pixel, y + row * pixel]
      for (let v = Math.max(0, Math.floor(y0)); v < Math.min(height, y0 + pixel); v++)
        for (let u = Math.max(0, Math.floor(x0)); u < Math.min(width, x0 + pixel); u++) {
          const share =
            (overlap(u, x0, x0 + pixel) * overlap(v, y0, y0 + pixel)) / (pixel * pixel * 255)
          for (let k = 0; k < 4; k++)
            out[(row * size + column) * 4 + k] += pixels[(v * width + u) * 4 + k] * share
        }
    }
  return out
}

/** Coverage in sixteen steps. WebP stores it without loss, and this halves the files. */
const step = (coverage: number) => Math.round(Math.min(1, Math.max(0, coverage)) * 15) / 15

async function webp(canvas: OffscreenCanvas) {
  const file = await canvas.convertToBlob({ type: 'image/webp', quality: 0.75 })
  return btoa(
    [...new Uint8Array(await file.arrayBuffer())].map((b) => String.fromCharCode(b)).join('')
  )
}

async function layersOf(job: StillJob) {
  const { draw, width } = await drawer(job)
  const { size } = job
  const layers = {} as Record<StripLayer, ImageData>
  let cut: Cut | undefined
  for (const scheme of SCHEMES) {
    const bare = await draw(scheme, 0, 0)
    cut ??= cutOf(bare, width, job.pose)
    // With the skin black, then white, the difference is how much of each pixel is skin
    const [rest, shadowed, both] = [bare, await draw(scheme, 1, 0), await draw(scheme, 1, 1)].map(
      (pixels) => shrink(pixels, width, cut!, size)
    )
    const skin = new ImageData(size, size)
    const over = new ImageData(size, size)
    for (let i = 0; i < size * size * 4; i += 4) {
      const shadow = Math.max(0, shadowed[i] - rest[i])
      const light = Math.max(0, both[i] - shadowed[i])
      const tinted = light + shadow * (1 - SHADE)
      const alpha = step(rest[i + 3] - tinted)
      for (let k = 0; k < 3; k++) {
        const colour = rest[i + k] + shadow * SHADE * SHADE_COLOUR[k]
        over.data[i + k] = alpha ? Math.min(255, (colour / alpha) * 255) : 0
        skin.data[i + k] = 255
      }
      over.data[i + 3] = alpha * 255
      // Seen through what is left of the layer over it
      skin.data[i + 3] = alpha < 1 ? step(tinted / (1 - alpha)) * 255 : 0
    }
    layers[scheme] = over
    // The skin's shape is the same on both boards
    layers.skin ??= skin
  }
  return layers
}

async function strip(job: StripJob) {
  const { width, height } = stripSize(job.size)
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')!
  for (const athlete of STRIP_ATHLETES) {
    const layers = await layersOf({ ...job, athlete })
    for (const layer of STRIP_LAYERS) {
      const { left, top } = stripCell(athlete, layer, job.size)
      context.putImageData(layers[layer], left, top)
    }
  }
  return webp(canvas)
}

const api = { strip }
export type StillApi = typeof api
;(globalThis as unknown as { figure: StillApi }).figure = api
