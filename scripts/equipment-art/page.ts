/** Runs in headless Chrome: draws one still with the figure's own renderer. */
import { chalkPalette } from '../../lib/exerciseFigure/chalk/palette'
import {
  BONE_FLOATS,
  SCENE_FLOATS,
  createChalkRenderer,
} from '../../lib/exerciseFigure/chalk/renderer'
import type { Geometry } from '../../lib/exerciseFigure/chalk/sculpt'
import type { ClipConsts, Vec3 } from '../../lib/exerciseFigure/types'
import type { Scheme } from '../../lib/sportTokens'
import { show } from './mesh'
import { MODELS, type Still } from './models'
import { WEIGHT_MODELS, faceOf, type WeightSheet } from './weightModels'

interface Camera {
  /** Where the camera stands: degrees round the piece, and degrees above the floor. */
  yaw: number
  pitch: number
}

export interface StillJob extends Camera {
  still: Still
  scheme: Scheme
  /** The still's size, pixels. */
  width: number
  height: number
  /** The piece's largest size in the still, pixels. */
  fit: readonly [width: number, height: number]
  /** Height of the floor line over the still's foot, pixels. Default: the piece is centred. */
  floor?: number
  /** How far back the floor line runs behind the piece's middle, metres. */
  back?: number
  /** Half the floor line, pixels. */
  line: number
}

/** Every weight of one kind at one scale, so their sizes compare, in rows on one picture. */
export interface SheetJob extends Camera {
  sheet: WeightSheet
  /** Pounds, or plates for the adjustable dumbbell. */
  weights: readonly number[]
  scheme: Scheme
  /** Pixels to a metre. */
  scale: number
  /** Where a row breaks, pixels. */
  width: number
}
/** x, y, width and height on the sheet, then where the weight goes and the radius it has. Pixels. */
export type Frame = [number, number, number, number, number, number, number]
export interface Sheet {
  file: string
  width: number
  height: number
  frames: Record<string, Frame>
}

/** The renderer's outline is a 200th of the canvas's short side, rounded: two pixels at this size. */
const CANVAS = 360
const FORMAT = 'rgba8unorm'

/** Which way is right, away and up for a camera, and a model's edges as it sees them, metres. */
function look(model: Geometry, camera: Camera) {
  const yaw = (camera.yaw * Math.PI) / 180
  const pitch = (camera.pitch * Math.PI) / 180
  const [x, y, up, flat] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  const see = (p: Vec3) => [p[0] * x + p[1] * y, (p[1] * x - p[0] * y) * flat + p[2] * up] as const
  let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { p } of model.V) {
    const [across, over] = see(p)
    left = Math.min(left, across)
    right = Math.max(right, across)
    low = Math.min(low, over)
    high = Math.max(high, over)
  }
  return { x, y, up, flat, left, right, low, high, see }
}

interface Shot {
  scheme: Scheme
  width: number
  height: number
  /** Pixels to a metre. */
  scale: number
  /** The height at the picture's middle, metres. */
  middle: number
  /** The floor line's height and half its length, metres. */
  line: readonly [height: number, half: number]
}

async function draw(model: Geometry, view: ReturnType<typeof look>, shot: Shot) {
  show(model)
  const { x, y, up, flat, left, right } = view
  const { scale, middle } = shot
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('No WebGPU adapter')
  const device = await adapter.requestDevice()
  let failure = ''
  device.addEventListener('uncapturederror', (e) => {
    failure ||= (e as GPUUncapturedErrorEvent).error.message
  })
  // A small still is cut from the middle of a larger canvas, so its outline isn't thinner.
  const [width, height] = [Math.max(CANVAS, shot.width), Math.max(CANVAS, shot.height)]
  // The scene the player would send (renderer.ts): the camera, three transforms at rest, the floor line.
  const block = new Float32Array(BONE_FLOATS + SCENE_FLOATS)
  const perPixel = 2 / width
  block.set([x, y, 0, (left + right) / 2], BONE_FLOATS)
  block.set([y * up, -x * up, flat, middle], BONE_FLOATS + 4)
  block.set([-y * flat, x * flat, up, scale * perPixel], BONE_FLOATS + 8)
  for (const matrix of [12, 28, 44])
    for (let k = 0; k < 4; k++) block[BONE_FLOATS + matrix + k * 5] = 1
  block.set([0, 0, ...shot.line], BONE_FLOATS + 64)

  const renderer = createChalkRenderer(
    device,
    {
      format: FORMAT,
      width,
      height,
      palette: chalkPalette('', 'basketball', shot.scheme),
      propSdf: undefined,
    },
    { prop: null, env: null } as ClipConsts,
    'standard',
    true
  )
  const target = device.createTexture({
    size: [width, height],
    format: FORMAT,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  })
  renderer.render(target.createView(), block)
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
  const image = new ImageData(shot.width, shot.height)
  const [fromX, fromY] = [(width - shot.width) >> 1, (height - shot.height) >> 1]
  // The renderer multiplies colour by coverage. An image file doesn't.
  for (let row = 0; row < shot.height; row++)
    for (let column = 0; column < shot.width; column++) {
      const from = (row + fromY) * stride + (column + fromX) * 4
      const to = (row * shot.width + column) * 4
      const alpha = rows[from + 3]
      for (let k = 0; k < 3; k++)
        image.data[to + k] = Math.min(255, (rows[from + k] * 255) / Math.max(1, alpha))
      image.data[to + 3] = alpha
    }
  renderer.destroy()
  device.destroy()
  return image
}

async function encode(image: OffscreenCanvas) {
  const file = await image.convertToBlob({ type: 'image/webp', quality: 0.9 })
  return btoa(
    [...new Uint8Array(await file.arrayBuffer())].map((b) => String.fromCharCode(b)).join('')
  )
}

async function still(job: StillJob) {
  const model = MODELS[job.still]()
  const view = look(model, job)
  const { left, right, low, high } = view
  const scale = Math.min(job.fit[0] / (right - left), job.fit[1] / (high - low))
  const floor = (job.back ?? 0) * view.flat
  const middle =
    job.floor === undefined ? (low + high) / 2 : floor + (job.height / 2 - job.floor) / scale
  const image = await draw(model, view, { ...job, scale, middle, line: [floor, job.line / scale] })
  const canvas = new OffscreenCanvas(job.width, job.height)
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  return encode(canvas)
}

/** Room for the outline on every side, pixels. */
const EDGE = 6

async function sheet(job: SheetJob): Promise<Sheet> {
  const { scale } = job
  const pieces: { weight: number; image: ImageData; at: [number, number]; face: number[] }[] = []
  let [across, down, row, widest] = [0, 0, 0, 0]
  for (const weight of job.weights) {
    const model = WEIGHT_MODELS[job.sheet](weight)
    const view = look(model, job)
    // Even, so the middle of the still falls between two pixels, as it does on the canvas.
    const size = (metres: number) => 2 * Math.ceil((metres * scale) / 2 + EDGE)
    const [width, height] = [size(view.right - view.left), size(view.high - view.low)]
    const middle = (view.low + view.high) / 2
    const shot = { scheme: job.scheme, width, height, scale, middle }
    // No floor line: the shelf is drawn by the app.
    const image = await draw(model, view, { ...shot, line: [-9, 0] })
    const face = faceOf(job.sheet, weight)
    const [x, y] = view.see(face.at)
    if (across + width > job.width) [across, down, row] = [0, down + row, 0]
    pieces.push({
      weight,
      image,
      at: [across, down],
      face: [
        (x - (view.left + view.right) / 2) * scale + width / 2,
        height / 2 - (y - middle) * scale,
        face.radius * scale,
      ],
    })
    across += width
    row = Math.max(row, height)
    widest = Math.max(widest, across)
  }
  const canvas = new OffscreenCanvas(widest, down + row)
  const context = canvas.getContext('2d')!
  const frames: Sheet['frames'] = {}
  for (const { weight, image, at, face } of pieces) {
    context.putImageData(image, ...at)
    const [x, y, radius] = face.map(Math.round)
    frames[weight] = [...at, image.width, image.height, x, y, radius]
  }
  return { file: await encode(canvas), width: canvas.width, height: canvas.height, frames }
}

const api = { still, sheet }
export type StillApi = typeof api
;(globalThis as unknown as { figure: StillApi }).figure = api
