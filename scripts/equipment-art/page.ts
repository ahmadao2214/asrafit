/** Runs in headless Chrome: draws one still with the figure's own renderer. */
import { chalkPalette } from '../../lib/exerciseFigure/chalk/palette'
import {
  BONE_FLOATS,
  SCENE_FLOATS,
  createChalkRenderer,
} from '../../lib/exerciseFigure/chalk/renderer'
import type { ClipConsts } from '../../lib/exerciseFigure/types'
import type { Scheme } from '../../lib/sportTokens'
import { show } from './mesh'
import { MODELS, type Still } from './models'

export interface StillJob {
  still: Still
  scheme: Scheme
  /** The still's size, pixels. */
  width: number
  height: number
  /** Where the camera stands: degrees round the piece, and degrees above the floor. */
  yaw: number
  pitch: number
  /** The piece's largest size in the still, pixels. */
  fit: readonly [width: number, height: number]
  /** Height of the floor line over the still's foot, pixels. Default: the piece is centred. */
  floor?: number
  /** How far back the floor line runs behind the piece's middle, metres. */
  back?: number
  /** Half the floor line, pixels. */
  line: number
}

/** The renderer's outline is a 200th of the canvas's short side, rounded: two pixels at this size. */
const CANVAS = 360
const FORMAT = 'rgba8unorm'

async function still(job: StillJob) {
  const model = MODELS[job.still]()
  show(model)
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw new Error('No WebGPU adapter')
  const device = await adapter.requestDevice()
  let failure = ''
  device.addEventListener('uncapturederror', (e) => {
    failure ||= (e as GPUUncapturedErrorEvent).error.message
  })
  // A small still is cut from the middle of a larger canvas, so its outline isn't thinner.
  const [width, height] = [Math.max(CANVAS, job.width), Math.max(CANVAS, job.height)]

  const yaw = (job.yaw * Math.PI) / 180
  const pitch = (job.pitch * Math.PI) / 180
  const [x, y, up, flat] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)]
  let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { p } of model.V) {
    const across = p[0] * x + p[1] * y
    const over = (p[1] * x - p[0] * y) * flat + p[2] * up
    left = Math.min(left, across)
    right = Math.max(right, across)
    low = Math.min(low, over)
    high = Math.max(high, over)
  }
  /** Pixels to a metre. */
  const scale = Math.min(job.fit[0] / (right - left), job.fit[1] / (high - low))
  const floor = (job.back ?? 0) * flat
  const middle =
    job.floor === undefined ? (low + high) / 2 : floor + (job.height / 2 - job.floor) / scale
  // The scene the player would send (renderer.ts): the camera, three transforms at rest, the floor line.
  const block = new Float32Array(BONE_FLOATS + SCENE_FLOATS)
  const perPixel = 2 / width
  block.set([x, y, 0, (left + right) / 2], BONE_FLOATS)
  block.set([y * up, -x * up, flat, middle], BONE_FLOATS + 4)
  block.set([-y * flat, x * flat, up, scale * perPixel], BONE_FLOATS + 8)
  for (const matrix of [12, 28, 44])
    for (let k = 0; k < 4; k++) block[BONE_FLOATS + matrix + k * 5] = 1
  block.set([0, 0, floor, job.line / scale], BONE_FLOATS + 64)

  const renderer = createChalkRenderer(
    device,
    {
      format: FORMAT,
      width,
      height,
      palette: chalkPalette('', 'basketball', job.scheme),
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
  const image = new ImageData(job.width, job.height)
  const [fromX, fromY] = [(width - job.width) >> 1, (height - job.height) >> 1]
  // The renderer multiplies colour by coverage. An image file doesn't.
  for (let row = 0; row < job.height; row++)
    for (let column = 0; column < job.width; column++) {
      const from = (row + fromY) * stride + (column + fromX) * 4
      const to = (row * job.width + column) * 4
      const alpha = rows[from + 3]
      for (let k = 0; k < 3; k++)
        image.data[to + k] = Math.min(255, (rows[from + k] * 255) / Math.max(1, alpha))
      image.data[to + 3] = alpha
    }
  renderer.destroy()
  device.destroy()
  const canvas = new OffscreenCanvas(job.width, job.height)
  canvas.getContext('2d')!.putImageData(image, 0, 0)
  const file = await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 })
  return btoa(
    [...new Uint8Array(await file.arrayBuffer())].map((b) => String.fromCharCode(b)).join('')
  )
}

const api = { still }
export type StillApi = typeof api
;(globalThis as unknown as { figure: StillApi }).figure = api
