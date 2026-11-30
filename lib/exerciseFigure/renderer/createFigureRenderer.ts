import type { FigureRenderer, FigureRendererOptions } from '../types'
import { PACKED_FLOATS } from '../types'
import { COMPOSE_WGSL, COVER_WGSL, MARCH_WGSL, MARKS_WGSL } from './figureWgsl'

/** Look constants, in pixels of the approved 720-wide frame. */
export const FIGURE_LOOK = {
  /** Inner stroke width. Line Art's nominal 2.7 renders at about 1.2 (calibrated on the goblet). */
  innerPx: 1.2,
  /** How far the figure is grown, in the line colour, for the heavier outer contour. */
  outerPx: 1.9,
  /** A depth step on one object bigger than this (metres) can be a contour. */
  depthJumpM: 0.035,
  /**
   * Longest sphere-tracing step (metres). The trace never steps past a part it has not
   * reached, so this only needs to be longer than the figure; 0.012 reproduces the offline
   * reference's fixed stepping.
   */
  maxStepM: 1.0,
  /** Shortest sphere-tracing step (metres). */
  minStepM: 0.0002,
  /** Most sphere-tracing steps along one ray through the body. */
  maxSteps: 200,
}

export interface FigureRendererExtras {
  /** Internal samples per output pixel, per axis (1 on a phone, 2 for the 720 reference frame). */
  supersample?: number
  /** Format of the id/depth buffer. `rgba16float` everywhere; `rgba32float` for exact tests. */
  idFormat?: GPUTextureFormat
  look?: Partial<typeof FIGURE_LOOK>
  /** Measure GPU time per pass (needs the `timestamp-query` device feature). */
  timing?: boolean
  /** Draw every pixel instead of only the figure's rectangle (tests). */
  fullFrame?: boolean
  /** Replace the march shader (regression tests against an earlier version). */
  marchWgsl?: string
}

export interface FigureRendererDebug extends FigureRenderer {
  /** The id/depth buffer of the last frame (object id, material id, depth, 1). */
  idTexture: GPUTexture
  gridWidth: number
  gridHeight: number
  /** GPU milliseconds per pass for the last frame (march, marks, cover, compose), when `timing` is on. */
  readTimings?: () => Promise<number[]>
}

const PARAM_FLOATS = 20

// Packed block offsets (vec4 index * 4). Layout: CONTRACT.md.
const O_PRIM = 40 * 4
const O_CHAIN = 360 * 4
const O_FCONE = 520 * 4
/** First reserved slot: ground line span, metres along camera right (x = start, y = end). */
export const O_GROUND = 38 * 4

/**
 * The figure's rectangle on the grid, from the packed block: every part's centre line grown
 * by its radius, projected by the camera. Work outside it is skipped (it is background).
 * Returns [x0, y0, x1, y1] in grid pixels, before any margin.
 */
export function figureBounds(
  f: Float32Array,
  gw: number,
  gh: number,
  prop?: FigureRendererOptions['propSdf']
): [number, number, number, number] {
  const ppm = gw / f[11]
  const uc = f[3]
  const zc = f[7]
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const add = (x: number, y: number, z: number, r: number) => {
    const u = (x * f[0] + y * f[1] + z * f[2] - uc) * ppm + gw / 2
    const v = (zc - (x * f[8] + y * f[9] + z * f[10])) * ppm + gh / 2
    const rp = r * ppm
    if (u - rp < x0) x0 = u - rp
    if (u + rp > x1) x1 = u + rp
    if (v - rp < y0) y0 = v - rp
    if (v + rp > y1) y1 = v + rp
  }
  const GARMENT = 0.0075
  const n = f[12]
  for (let i = 0; i < n; i++) {
    const o = O_PRIM + i * 32
    const kind = f[o + 20]
    const k = f[o + 23] + GARMENT
    if (kind === 0) {
      const r = Math.max(f[o + 3], f[o + 7]) + k
      add(f[o], f[o + 1], f[o + 2], r)
      add(f[o + 4], f[o + 5], f[o + 6], r)
    } else if (kind === 1) {
      add(f[o], f[o + 1], f[o + 2], Math.max(f[o + 4], f[o + 5], f[o + 6]) + k)
    } else {
      for (let e = 0; e < 32; e++) {
        const c = O_CHAIN + e * 20
        add(f[c], f[c + 1], f[c + 2], Math.max(f[c + 4], f[c + 5], f[c + 6]) + k)
      }
    }
  }
  for (let c = 0; c < 30; c++) {
    const o = O_FCONE + c * 12
    const r = Math.max(f[o + 3], f[o + 7]) + f[o + 8]
    add(f[o], f[o + 1], f[o + 2], r)
    add(f[o + 4], f[o + 5], f[o + 6], r)
  }
  add(f[120], f[121], f[122], 0.17) // head: the egg is 0.30 tall
  if (prop && f[15] > 0.5) {
    // grid corners, prop space -> world: the packed rows are world -> prop (rigid), so invert
    const m = 136
    for (let c = 0; c < 8; c++) {
      const q = [0, 1, 2].map(
        (a) => (prop.ijk0[a] + ((c >> a) & 1) * (prop.shape[a] - 1)) * prop.voxelM
      )
      const d = [q[0] - f[m + 3], q[1] - f[m + 7], q[2] - f[m + 11]]
      add(
        f[m] * d[0] + f[m + 4] * d[1] + f[m + 8] * d[2],
        f[m + 1] * d[0] + f[m + 5] * d[1] + f[m + 9] * d[2],
        f[m + 2] * d[0] + f[m + 6] * d[1] + f[m + 10] * d[2],
        0
      )
    }
  }
  return [x0, y0, x1, y1]
}

export function createFigureRenderer(
  device: GPUDevice,
  opts: FigureRendererOptions & FigureRendererExtras
): FigureRendererDebug {
  const ss = Math.max(1, Math.round(opts.supersample ?? 1))
  const look = { ...FIGURE_LOOK, ...opts.look }
  const gw = opts.width * ss
  const gh = opts.height * ss
  const scale = opts.width / 720
  const idFormat = opts.idFormat ?? 'rgba16float'

  const frameBuf = device.createBuffer({
    size: PACKED_FLOATS * 4,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const paramBuf = device.createBuffer({
    size: PARAM_FLOATS * 4,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })

  // The prop grid arrives with x slowest; a 3D texture wants x fastest.
  const sdf = opts.propSdf
  const [nx, ny, nz] = sdf ? sdf.shape : [1, 1, 1]
  const voxels = new Uint8Array(nx * ny * nz)
  if (sdf) {
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        for (let k = 0; k < nz; k++) voxels[(k * ny + j) * nx + i] = sdf.data[(i * ny + j) * nz + k]
      }
    }
  } else {
    voxels[0] = 255
  }
  const propTex = device.createTexture({
    size: [nx, ny, nz],
    dimension: '3d',
    format: 'r8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  })
  device.queue.writeTexture({ texture: propTex }, voxels, { bytesPerRow: nx, rowsPerImage: ny }, [
    nx,
    ny,
    nz,
  ])
  const propSampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
    addressModeW: 'clamp-to-edge',
  })

  const params = new Float32Array(PARAM_FLOATS)
  params.set([gw, gh, ss, scale], 0)
  params.set([nx, ny, nz, sdf ? sdf.voxelM : 1], 4)
  params.set(sdf ? [...sdf.ijk0, 0] : [0, 0, 0, 0], 8)
  params.set(
    [look.innerPx * scale * ss, look.outerPx * scale * ss, look.depthJumpM, look.maxStepM],
    12
  )
  params.set([look.minStepM, look.maxSteps, 0, 0], 16)
  device.queue.writeBuffer(paramBuf, 0, params)

  const target = (format: GPUTextureFormat, width: number, height: number, extra = 0) =>
    device.createTexture({
      size: [width, height],
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | extra,
    })
  const idTex = target(idFormat, gw, gh, GPUTextureUsage.COPY_SRC)
  const markTex = target('r8unorm', gw, gh)
  const coverTex = target('r8unorm', gw, gh)

  const pipeline = (code: string, format: GPUTextureFormat) => {
    const module = device.createShaderModule({ code })
    return device.createRenderPipeline({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
      primitive: { topology: 'triangle-list' },
    })
  }
  const march = pipeline(opts.marchWgsl ?? MARCH_WGSL, idFormat)
  const marks = pipeline(MARKS_WGSL, 'r8unorm')
  const cover = pipeline(COVER_WGSL, 'r8unorm')
  const compose = pipeline(COMPOSE_WGSL, opts.format)

  const bind = (p: GPURenderPipeline, resources: GPUBindingResource[]) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: resources.map((resource, binding) => ({ binding, resource })),
    })
  const idView = idTex.createView()
  const markView = markTex.createView()
  const coverView = coverTex.createView()
  const marchBind = bind(march, [
    { buffer: frameBuf },
    { buffer: paramBuf },
    propTex.createView(),
    propSampler,
  ])
  const marksBind = bind(marks, [{ buffer: paramBuf }, idView])
  const coverBind = bind(cover, [{ buffer: paramBuf }, markView])
  const composeBind = bind(compose, [{ buffer: paramBuf }, idView, coverView, { buffer: frameBuf }])

  const PASSES = 4
  const querySet = opts.timing
    ? device.createQuerySet({ type: 'timestamp', count: PASSES * 2 })
    : null
  const queryBuf = querySet
    ? device.createBuffer({
        size: PASSES * 16,
        usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      })
    : null
  let passIndex = 0

  type Rect = [number, number, number, number]
  const BG = { r: 0xf7 / 255, g: 0xf5 / 255, b: 0xf0 / 255, a: 1 }
  const draw = (
    encoder: GPUCommandEncoder,
    view: GPUTextureView,
    p: GPURenderPipeline,
    group: GPUBindGroup,
    rect: Rect,
    clearValue: GPUColor = { r: 0, g: 0, b: 0, a: 1 }
  ) => {
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue }],
      ...(querySet
        ? {
            timestampWrites: {
              querySet,
              beginningOfPassWriteIndex: passIndex * 2,
              endOfPassWriteIndex: passIndex * 2 + 1,
            },
          }
        : {}),
    })
    passIndex++
    if (rect[2] > 0 && rect[3] > 0) {
      pass.setScissorRect(rect[0], rect[1], rect[2], rect[3])
      pass.setPipeline(p)
      pass.setBindGroup(0, group)
      pass.draw(3)
    }
    pass.end()
  }

  return {
    idTexture: idTex,
    gridWidth: gw,
    gridHeight: gh,
    render(targetView, packed) {
      device.queue.writeBuffer(frameBuf, 0, packed.buffer, packed.byteOffset, PACKED_FLOATS * 4)
      const encoder = device.createCommandEncoder()
      passIndex = 0
      // Only the figure's rectangle is drawn; the rest is cleared to background. The margin
      // covers the strokes, and the ground line's overhang on each side of the figure.
      const b = opts.fullFrame ? [0, 0, gw, gh] : figureBounds(packed, gw, gh, sdf)
      const px = scale * ss
      const stroke = (look.outerPx + look.innerPx) * px + 3
      const grow = (mx: number, my: number): Rect => {
        const x0 = Math.max(0, Math.floor(b[0] - mx))
        const y0 = Math.max(0, Math.floor(b[1] - my))
        const x1 = Math.min(gw, Math.ceil(b[2] + mx))
        const y1 = Math.min(gh, Math.ceil(b[3] + my))
        return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)]
      }
      const tight = grow(2, 2)
      const marked = grow(5, 5)
      const stroked = grow(stroke, stroke)
      // the last pass also draws the ground line: its span (metres along camera right, in the
      // block's first reserved slot) and a few rows around the floor
      const wide = grow(stroke, stroke)
      if (packed[O_GROUND + 1] > packed[O_GROUND]) {
        const ppm = gw / packed[11]
        const fx0 = Math.floor((packed[O_GROUND] - packed[3]) * ppm + gw / 2) - 2
        const fx1 = Math.ceil((packed[O_GROUND + 1] - packed[3]) * ppm + gw / 2) + 2
        const fy1 = Math.ceil(gh / 2 + packed[7] * ppm + 6 * px)
        const x0 = Math.max(0, Math.min(wide[0], fx0))
        const y0 = wide[1]
        const x1 = Math.min(gw, Math.max(wide[0] + wide[2], fx1))
        const y1 = Math.min(gh, Math.max(wide[1] + wide[3], fy1))
        wide[0] = x0
        wide[2] = x1 - x0
        wide[3] = y1 - y0
      }
      const outRect: Rect = [
        Math.floor(wide[0] / ss),
        Math.floor(wide[1] / ss),
        Math.ceil((wide[0] + wide[2]) / ss) - Math.floor(wide[0] / ss),
        Math.ceil((wide[1] + wide[3]) / ss) - Math.floor(wide[1] / ss),
      ]
      draw(encoder, idView, march, marchBind, tight, { r: 0, g: -1, b: -9, a: 1 })
      draw(encoder, markView, marks, marksBind, marked)
      draw(encoder, coverView, cover, coverBind, stroked)
      draw(encoder, targetView, compose, composeBind, outRect, BG)
      if (querySet && queryBuf) encoder.resolveQuerySet(querySet, 0, PASSES * 2, queryBuf, 0)
      device.queue.submit([encoder.finish()])
    },
    readTimings:
      querySet && queryBuf
        ? async () => {
            const read = device.createBuffer({
              size: PASSES * 16,
              usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
            })
            const enc = device.createCommandEncoder()
            enc.copyBufferToBuffer(queryBuf, 0, read, 0, PASSES * 16)
            device.queue.submit([enc.finish()])
            await read.mapAsync(GPUMapMode.READ)
            const t = new BigInt64Array(read.getMappedRange().slice(0))
            read.unmap()
            read.destroy()
            // On Apple GPUs every pass reports the same begin time, so a pass's own time is the
            // gap between its end and the previous pass's end.
            const t0 = t[0]
            let prev = t0
            return Array.from({ length: PASSES }, (_, i) => {
              const ms = Number(t[i * 2 + 1] - (t[i * 2] > prev ? t[i * 2] : prev)) / 1e6
              prev = t[i * 2 + 1]
              return ms
            })
          }
        : undefined,
    destroy() {
      for (const t of [idTex, markTex, coverTex, propTex]) t.destroy()
      frameBuf.destroy()
      paramBuf.destroy()
    },
  }
}
