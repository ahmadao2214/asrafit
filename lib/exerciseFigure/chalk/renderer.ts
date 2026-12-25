import type { Athlete } from '../athlete'
import type { ClipConsts, FigureRenderer, FigureRendererOptions } from '../types'
import { hasSportGear } from './apparatus'
import { meshesForClip, swappedMeshes } from './meshes'
import { CHALK_PALETTE_FLOATS } from './palette'
import { BONE_FLOATS } from './pose'
import { VERTEX_BYTES } from './sculpt'
import { TAIL_POINTS } from './tail'
import {
  CHALK_GEAR_SHADER,
  CHALK_SHADER,
  clearChalkShader,
  propShader,
  type PropPaint,
} from './shader'

export { BONE_FLOATS }
// Camera axes, three equipment transforms, dimensions, flags, the athlete (`hair`), the
// ponytail's chain points, the air bike's cranks and the viewport. The player writes all but the
// viewport.
export const SCENE_FLOATS = 12 + 3 * 16 + 12 + 4 + TAIL_POINTS * 4 + 16
/** Scene offsets the player writes for the female athlete. */
export const SCENE_HAIR = 68
export const SCENE_TAIL = 72
/** Where the air bike's cranks or a rope's ring are. Zero in every clip with nothing on that bone. */
export const SCENE_CRANK = SCENE_TAIL + TAIL_POINTS * 4

/** Floats that pose and light one athlete. */
export const BLOCK_FLOATS = BONE_FLOATS + SCENE_FLOATS

/**
 * Props a picture brings along, and maybe a second athlete, all in the first one's picture so
 * they hide each other as they should. The packed frame is then one block (`BLOCK_FLOATS`) for
 * each athlete and a matrix for each prop bone.
 */
export interface ChalkScene {
  /** Bones from `PROP_BONE` up, materials from `PROP_MATERIAL` up. */
  mesh: { v: Float32Array; i: Uint16Array }
  paint: PropPaint
  partner?: Athlete
}

/** First pass skins the mesh. The second resolves its color, material and
 * depth samples together, keeping fine outlines at phone scale. */
export function createChalkRenderer(
  device: GPUDevice,
  { format, width, height, palette, propSdf, timing }: FigureRendererOptions<Float32Array>,
  clip: ClipConsts,
  athlete: Athlete = 'standard',
  /** Draw the figure alone, with nothing behind it. */
  clear = false,
  /** Props and a second athlete. There is never a ground behind them. */
  extras?: ChalkScene
): FigureRenderer<Float32Array> & {
  /** Whether to draw the piece the sequence opens with (`ClipConsts.opens`). */
  hold: (opening: boolean) => void
} {
  if (!palette) throw new Error('Chalk-Cel needs a palette')
  const queue = device.queue
  const buffers: GPUBuffer[] = []
  const textures: GPUTexture[] = []
  function buffer(size: number, usage: GPUBufferUsageFlags) {
    const b = device.createBuffer({ size, usage })
    buffers.push(b)
    return b
  }
  function uniform(floats: number) {
    return buffer(floats * 4, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST)
  }
  const bone = uniform(BONE_FLOATS)
  const scene = uniform(SCENE_FLOATS)
  const props = extras && uniform(extras.paint.bones * 16)
  const partner = extras?.partner && {
    bone: uniform(BONE_FLOATS),
    scene: uniform(SCENE_FLOATS),
  }
  const paint = uniform(CHALK_PALETTE_FLOATS)
  function setPalette(colors: Float32Array) {
    queue.writeBuffer(paint, 0, colors.buffer, colors.byteOffset, colors.byteLength)
  }
  setPalette(palette)
  function attachment(textureFormat: GPUTextureFormat) {
    const texture = device.createTexture({
      size: [width, height],
      format: textureFormat,
      sampleCount: 4,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
    textures.push(texture)
    return texture.createView()
  }
  const color = attachment('rgba8unorm')
  const depth = attachment('depth24plus')
  // The grip SDF is stored in i,j,k order, with k contiguous.
  const [nx, ny, nz] = propSdf?.shape ?? [1, 1, 1]
  const size: GPUExtent3D = [nz, ny, nx]
  const grid = device.createTexture({
    size,
    dimension: '3d',
    format: 'r8unorm',
    usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING,
  })
  textures.push(grid)
  if (propSdf)
    queue.writeTexture({ texture: grid }, propSdf.data, { bytesPerRow: nz, rowsPerImage: ny }, size)

  function mesh({ v, i }: { v: Float32Array; i: Uint16Array }) {
    const vb = buffer(v.byteLength, GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST)
    const ib = buffer(
      Math.ceil(i.byteLength / 4) * 4,
      GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST
    )
    queue.writeBuffer(vb, 0, v.buffer, v.byteOffset, v.byteLength)
    queue.writeBuffer(ib, 0, i.buffer, i.byteOffset, i.byteLength)
    return { vb, ib, count: i.length }
  }
  const meshes = meshesForClip(clip, athlete).map(mesh)
  const swapped = clip.opens ? swappedMeshes(clip) : null
  const held = swapped && { opening: mesh(swapped.opening), own: mesh(swapped.own) }
  let opening = false
  const propMesh = extras && mesh(extras.mesh)
  const partnerMeshes = extras?.partner ? meshesForClip(clip, extras.partner).map(mesh) : []

  const gear = hasSportGear(clip)
  const module = device.createShaderModule({
    code: extras
      ? propShader(extras.paint)
      : clear
        ? clearChalkShader(gear)
        : gear
          ? CHALK_GEAR_SHADER
          : CHALK_SHADER,
  })
  const attributes: GPUVertexFormat[] = [
    'float32x4',
    'float32x4',
    'uint8x4',
    'unorm8x4',
    'unorm8x4',
    'unorm8x4',
    'unorm8x4',
  ]
  const geometry = device.createRenderPipeline({
    layout: 'auto',
    vertex: {
      module,
      entryPoint: 'skin',
      buffers: [
        {
          arrayStride: VERTEX_BYTES,
          attributes: attributes.map((format, shaderLocation) => ({
            format,
            shaderLocation,
            offset: [0, 16, 32, 36, 40, 44, 48][shaderLocation],
          })),
        },
      ],
    },
    fragment: { module, entryPoint: 'chalkCel', targets: [{ format: 'rgba8unorm' }] },
    primitive: { topology: 'triangle-list', cullMode: extras ? 'none' : 'back' },
    multisample: { count: 4 },
    depthStencil: { format: 'depth24plus', depthCompare: 'greater', depthWriteEnabled: true },
  })
  const resolve = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module, entryPoint: 'full' },
    fragment: { module, entryPoint: 'compose', targets: [{ format }] },
  })
  const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' })
  const groupOf = (athleteBone: GPUBuffer, athleteScene: GPUBuffer) =>
    device.createBindGroup({
      layout: geometry.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: athleteBone } },
        { binding: 1, resource: { buffer: athleteScene } },
        { binding: 2, resource: { buffer: paint } },
        { binding: 5, resource: grid.createView() },
        { binding: 6, resource: sampler },
        ...(props ? [{ binding: 7, resource: { buffer: props } }] : []),
      ],
    })
  const geometryGroup = groupOf(bone, scene)
  const partnerGroup = partner && groupOf(partner.bone, partner.scene)
  const resolveGroup = device.createBindGroup({
    layout: resolve.getBindGroupLayout(0),
    entries: [
      { binding: 1, resource: { buffer: scene } },
      { binding: 2, resource: { buffer: paint } },
      { binding: 3, resource: color },
      { binding: 4, resource: depth },
    ],
  })
  const queries = timing ? device.createQuerySet({ type: 'timestamp', count: 4 }) : null
  const times = queries ? buffer(32, GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC) : null
  const stamps = (i: number) =>
    queries
      ? {
          timestampWrites: {
            querySet: queries,
            beginningOfPassWriteIndex: i,
            endOfPassWriteIndex: i + 1,
          },
        }
      : {}
  const emptied = (view: GPUTextureView): GPURenderPassColorAttachment => ({
    view,
    clearValue: [0, 0, 0, 0],
    loadOp: 'clear',
    storeOp: 'store',
  })
  const viewport = new Float32Array([width, height, width / height, Math.min(width, height) / 200])
  const viewportOffset = (SCENE_FLOATS - 4) * 4
  queue.writeBuffer(scene, viewportOffset, viewport.buffer)
  if (partner) queue.writeBuffer(partner.scene, viewportOffset, viewport.buffer)
  function pose(to: { bone: GPUBuffer; scene: GPUBuffer }, packed: Float32Array, block: number) {
    const at = packed.byteOffset + block * BLOCK_FLOATS * 4
    queue.writeBuffer(to.bone, 0, packed.buffer, at, BONE_FLOATS * 4)
    queue.writeBuffer(to.scene, 0, packed.buffer, at + BONE_FLOATS * 4, viewportOffset)
  }
  return {
    setPalette,
    hold(value) {
      opening = value
    },
    render(target, packed) {
      pose({ bone, scene }, packed, 0)
      if (partner) pose(partner, packed, 1)
      if (extras && props) {
        const at = packed.byteOffset + (partner ? 2 : 1) * BLOCK_FLOATS * 4
        queue.writeBuffer(props, 0, packed.buffer, at, extras.paint.bones * 64)
      }
      const encoder = device.createCommandEncoder()
      const draw = encoder.beginRenderPass({
        colorAttachments: [emptied(color)],
        depthStencilAttachment: {
          view: depth,
          depthClearValue: 0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
        ...stamps(0),
      })
      draw.setPipeline(geometry)
      draw.setBindGroup(0, geometryGroup)
      const shown = held ? [...meshes, opening ? held.opening : held.own] : meshes
      const drawAll = (all: readonly (typeof meshes)[number][]) => {
        for (const { vb, ib, count } of all) {
          draw.setVertexBuffer(0, vb)
          draw.setIndexBuffer(ib, 'uint16')
          draw.drawIndexed(count)
        }
      }
      drawAll(propMesh ? [...shown, propMesh] : shown)
      if (partnerGroup) {
        draw.setBindGroup(0, partnerGroup)
        drawAll(partnerMeshes)
      }
      draw.end()
      const post = encoder.beginRenderPass({ colorAttachments: [emptied(target)], ...stamps(2) })
      post.setPipeline(resolve)
      post.setBindGroup(0, resolveGroup)
      post.draw(3)
      post.end()
      if (queries && times) encoder.resolveQuerySet(queries, 0, 4, times, 0)
      queue.submit([encoder.finish()])
    },
    readTimings: times
      ? async () => {
          const read = device.createBuffer({
            size: 32,
            usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
          })
          try {
            const encoder = device.createCommandEncoder()
            encoder.copyBufferToBuffer(times, 0, read, 0, 32)
            queue.submit([encoder.finish()])
            await read.mapAsync(GPUMapMode.READ)
            const [a, b, c, d] = new BigInt64Array(read.getMappedRange().slice(0))
            read.unmap()
            return [Number(b - a) / 1e6, Number(d - (c > b ? c : b)) / 1e6]
          } finally {
            read.destroy()
          }
        }
      : undefined,
    destroy() {
      for (const t of textures) t.destroy()
      for (const b of buffers) b.destroy()
      queries?.destroy()
    },
  }
}
