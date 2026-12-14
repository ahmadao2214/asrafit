import {
  BARBELL_AXIS,
  BARBELL_CENTRE,
  BARBELL_PARTS,
  DOWEL_HALF_LEN,
  DOWEL_RADIUS,
  DUMBBELL_CENTRE,
  DUMBBELL_PARTS,
  ENV_KIND_ID,
  KIND,
  MEDBALL_CENTRE,
  MEDBALL_RADIUS,
  N_CHAIN,
  N_FCONE,
  OFF_CHAIN,
  OFF_FCONE,
  OFF_PRIM,
  PROP_KIND_ID,
  TRAPBAR_HALF_GRIP_X,
  TRAPBAR_HALF_LEN_Y,
  TRAPBAR_PLATE_R,
  TRAPBAR_SLEEVE_TO,
  V4_CHAIN,
  V4_COUNTS,
  V4_ENV,
  V4_ENV_DIMS,
  V4_FCONE,
  V4_GROUND,
  V4_HEAD,
  V4_PRIM,
  V4_PROP,
  V4_PROP2,
  V4_PROP_META,
} from '../rig/constants'
import { deriveFigurePalette, packPalette, PALETTE_FLOATS } from '../palette'
import type { FigureRenderer, FigureRendererOptions } from '../types'
import { PACKED_FLOATS } from '../types'
import {
  COMPOSE_WGSL,
  COVER_WGSL,
  DIST_H_WGSL,
  DIST_INF,
  DIST_V_WGSL,
  MARCH_WGSL,
  MARKS_WGSL,
} from './figureWgsl'

/** Look constants, in pixels of the approved 720-wide frame. */
export const FIGURE_LOOK = {
  /** Inner stroke width: the Chalk-Rub Pastel hand-drawn line. */
  innerPx: 1.85,
  /** The rim round the silhouette (powdery chalk, or the cut-out card's edge). */
  outerPx: 4.8,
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
  /** GPU milliseconds per pass for the last frame (march, marks, cover, distH, distV, compose), when `timing` is on. */
  readTimings?: () => Promise<number[]>
}

const PARAM_FLOATS = 20

// Packed block offsets, in floats.
const O_PRIM = OFF_PRIM * 4
const O_CHAIN = OFF_CHAIN * 4
const O_FCONE = OFF_FCONE * 4
const O_COUNTS = V4_COUNTS * 4
const O_HEAD = V4_HEAD * 4
const O_PROP = V4_PROP * 4
const O_PROP2 = V4_PROP2 * 4
const O_ENV = V4_ENV * 4
const O_ENV_DIMS = V4_ENV_DIMS * 4
const O_PROP_META = V4_PROP_META * 4
/** Ground line span: x = start, y = end, metres along camera right. */
export const O_GROUND = V4_GROUND * 4
const PRIM_FLOATS = V4_PRIM * 4
const CHAIN_FLOATS = V4_CHAIN * 4
const FCONE_FLOATS = V4_FCONE * 4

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
  const n = f[O_COUNTS]
  for (let i = 0; i < n; i++) {
    const o = O_PRIM + i * PRIM_FLOATS
    const kind = f[o + 20]
    const k = f[o + 23] + GARMENT
    if (kind === 0) {
      const r = Math.max(f[o + 3], f[o + 7]) + k
      add(f[o], f[o + 1], f[o + 2], r)
      add(f[o + 4], f[o + 5], f[o + 6], r)
    } else if (kind === 1) {
      add(f[o], f[o + 1], f[o + 2], Math.max(f[o + 4], f[o + 5], f[o + 6]) + k)
    } else if (kind === KIND.trainer) {
      // the cross-trainer: the corners of the box it was packed with (the whole shoe, unbent)
      for (let c = 0; c < 8; c++) {
        add(
          f[o + (c & 1 ? 28 : 24)],
          f[o + (c & 2 ? 29 : 25)],
          f[o + (c & 4 ? 30 : 26)],
          k
        )
      }
    } else {
      for (let e = 0; e < N_CHAIN; e++) {
        const c = O_CHAIN + e * CHAIN_FLOATS
        add(f[c], f[c + 1], f[c + 2], Math.max(f[c + 4], f[c + 5], f[c + 6]) + k)
      }
    }
  }
  for (let c = 0; c < N_FCONE; c++) {
    const o = O_FCONE + c * FCONE_FLOATS
    const r = Math.max(f[o + 3], f[o + 7]) + f[o + 8]
    add(f[o], f[o + 1], f[o + 2], r)
    add(f[o + 4], f[o + 5], f[o + 6], r)
  }
  add(f[O_HEAD], f[O_HEAD + 1], f[O_HEAD + 2], 0.17) // head: the egg is 0.30 tall
  // A point in local prop/env space -> world: packed rows are world -> local (rigid), so invert.
  const addRigid = (m: number, q: readonly number[], r: number) => {
    const d0 = q[0] - f[m + 3]
    const d1 = q[1] - f[m + 7]
    const d2 = q[2] - f[m + 11]
    add(
      f[m] * d0 + f[m + 4] * d1 + f[m + 8] * d2,
      f[m + 1] * d0 + f[m + 5] * d1 + f[m + 9] * d2,
      f[m + 2] * d0 + f[m + 6] * d1 + f[m + 10] * d2,
      r
    )
  }
  const addPropBounds = (kind: number, m: number) => {
    if (prop && kind === PROP_KIND_ID.kettlebell) {
      for (let c = 0; c < 8; c++) {
        addRigid(
          m,
          [0, 1, 2].map((a) => (prop.ijk0[a] + ((c >> a) & 1) * (prop.shape[a] - 1)) * prop.voxelM),
          0
        )
      }
    } else if (kind === PROP_KIND_ID.barbell) {
      for (const s of [-1, 1]) {
        const t = s * BARBELL_PARTS.sleeve.to
        addRigid(
          m,
          BARBELL_CENTRE.map((c, a) => c + BARBELL_AXIS[a] * t),
          BARBELL_PARTS.plate.r
        )
      }
    } else if (kind === PROP_KIND_ID.dumbbell) {
      for (const s of [-1, 1]) {
        addRigid(
          m,
          [DUMBBELL_CENTRE[0] + s * DUMBBELL_PARTS.head.to, DUMBBELL_CENTRE[1], DUMBBELL_CENTRE[2]],
          DUMBBELL_PARTS.head.r + 0.01
        )
      }
    } else if (kind === PROP_KIND_ID.medball) {
      addRigid(m, MEDBALL_CENTRE, MEDBALL_RADIUS + 0.01)
    } else if (kind === PROP_KIND_ID.trapbar) {
      for (const s of [-1, 1]) {
        addRigid(m, [s * TRAPBAR_SLEEVE_TO, 0, 0], TRAPBAR_PLATE_R + 0.01)
      }
      // All four capsule endpoints of the rectangular grip frame
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          addRigid(m, [sx * TRAPBAR_HALF_GRIP_X, sy * TRAPBAR_HALF_LEN_Y, 0], 0.025)
        }
      }
    } else if (kind === PROP_KIND_ID.dowel) {
      for (const sx of [-1, 1]) {
        addRigid(m, [sx * DOWEL_HALF_LEN, 0, 0], DOWEL_RADIUS + 0.015)
      }
    }
  }
  addPropBounds(f[O_COUNTS + 3], O_PROP)
  if (f.length >= O_PROP_META + 4) {
    const p2k = f[O_PROP_META]
    const envk = f[O_PROP_META + 1]
    if (p2k > 0) addPropBounds(p2k, O_PROP2)
    if (envk > 0) {
      const d0 = f[O_ENV_DIMS]
      const d1 = f[O_ENV_DIMS + 1]
      const d2 = f[O_ENV_DIMS + 2]
      const d3 = f[O_ENV_DIMS + 3]
      if (envk === ENV_KIND_ID.bench || envk === ENV_KIND_ID.box) {
        for (const sx of [-1, 1])
          for (const sy of [-1, 1])
            for (const z of [0, d2]) addRigid(O_ENV, [sx * d0, sy * d1, z], 0.03)
      } else if (envk === ENV_KIND_ID.highbar || envk === ENV_KIND_ID.lowbar) {
        for (const sx of [-1, 1]) {
          addRigid(O_ENV, [sx * d0, 0, 0], 0.28)
          addRigid(O_ENV, [sx * d0, 0, d1 + 0.05], d3 + 0.02)
        }
      } else if (envk === ENV_KIND_ID.dipbars) {
        for (const sx of [-1, 1])
          for (const sy of [-1, 1])
            for (const z of [0, d2]) addRigid(O_ENV, [sx * d0, sy * d1, z], d3 + 0.03)
      } else if (envk === ENV_KIND_ID.incline_bench) {
        // d = [seatLen, backLen, halfWid, angleRad]; seat in [-seatLen..0], backrest angled up in +X/+Z
        const ca = Math.cos(d3)
        const sa = Math.sin(d3)
        const topX = d1 * ca
        const topZ = 0.42 + d1 * sa
        for (const sy of [-1, 1]) {
          addRigid(O_ENV, [-d0, sy * d2, 0], 0.06)
          addRigid(O_ENV, [-d0, sy * d2, 0.44], 0.06)
          addRigid(O_ENV, [topX, sy * d2, 0], 0.06)
          addRigid(O_ENV, [topX, sy * d2, topZ], 0.08)
        }
      } else if (envk === ENV_KIND_ID.foam_roller) {
        // d = [halfLen, radius, 0, 0] along local X resting on z = 0
        for (const sx of [-1, 1]) addRigid(O_ENV, [sx * d0, 0, d1], d1 + 0.02)
      } else if (envk === ENV_KIND_ID.stability_ball) {
        // d = [radius, 0, 0, 0] sphere centered at (0, 0, radius)
        addRigid(O_ENV, [0, 0, d0], d0 + 0.02)
      } else if (envk === ENV_KIND_ID.wall) {
        // d = [halfW, halfThick, height, 0] vertical wall slab on z = 0
        for (const sx of [-1, 1])
          for (const sy of [-1, 1])
            for (const z of [0, d2]) addRigid(O_ENV, [sx * d0, sy * d1, z], 0.03)
      }
    }
  }
  return [x0, y0, x1, y1]
}

type Bounds = [number, number, number, number]
/** x, y, width, height: a scissor rectangle. */
export type Rect = [number, number, number, number]

/** The corners clamped into a w x h target. Empty when a corner is not a number. */
function clampRect(x0: number, y0: number, x1: number, y1: number, w: number, h: number): Rect {
  if (!(Number.isFinite(x0) && Number.isFinite(y0) && Number.isFinite(x1) && Number.isFinite(y1)))
    return [0, 0, 0, 0]
  const cx0 = Math.min(w, Math.max(0, Math.floor(x0)))
  const cy0 = Math.min(h, Math.max(0, Math.floor(y0)))
  const cx1 = Math.min(w, Math.max(cx0, Math.ceil(x1)))
  const cy1 = Math.min(h, Math.max(cy0, Math.ceil(y1)))
  return [cx0, cy0, cx1 - cx0, cy1 - cy0]
}

/** The Whiteboard peel shadow's offset, frame pixels (right, down). */
export const PEEL_SHADOW_PX: readonly [number, number] = [3.2, 4.4]

/**
 * The scissor rectangle of each pass, from the figure's bounds on the grid. Each pass reads a
 * few pixels around what the pass before it wrote, so the rectangles grow in turn. The last
 * one is in output pixels and also covers the ground line (its span, and a few rows around
 * the floor) and the Whiteboard peel shadow (offset right and down). Every rectangle lies
 * inside its target; an off-screen figure gives empty ones.
 */
export function passRects(
  b: Bounds,
  packed: Float32Array,
  gw: number,
  gh: number,
  ss: number,
  scale: number,
  look: Pick<typeof FIGURE_LOOK, 'innerPx' | 'outerPx'>
): { tight: Rect; marked: Rect; stroked: Rect; silHoriz: Rect; silDist: Rect; out: Rect } {
  const px = scale * ss
  const r = look.outerPx * px
  // the inner stroke's reach (cover pass); never less than the marks' 5
  const innerPad = Math.max(5, Math.ceil((look.innerPx * 0.5 + 2.5) * px) + 2)
  // the rim's reach past the stroke: contour, rim noise and the outer feather
  const dtPad = Math.ceil(r + (look.innerPx * 0.5 + 1.0) * px) + 3
  const grow = (m: number) => clampRect(b[0] - m, b[1] - m, b[2] + m, b[3] + m, gw, gh)
  let x0 = b[0] - dtPad
  let y0 = b[1] - dtPad
  let x1 = b[2] + dtPad + Math.ceil(PEEL_SHADOW_PX[0] * px)
  let y1 = b[3] + dtPad + Math.ceil(PEEL_SHADOW_PX[1] * px)
  const figure = [x0, y0, x1, y1].every(Number.isFinite) && x1 > x0 && y1 > y0
  if (packed[O_GROUND + 1] > packed[O_GROUND]) {
    const ppm = gw / packed[11]
    const fx0 = (packed[O_GROUND] - packed[3]) * ppm + gw / 2 - 2
    const fx1 = (packed[O_GROUND + 1] - packed[3]) * ppm + gw / 2 + 2
    const floor = gh / 2 + packed[7] * ppm
    const fy0 = floor - 6 * px
    const fy1 = floor + 6 * px
    x0 = figure ? Math.min(x0, fx0) : fx0
    y0 = figure ? Math.min(y0, fy0) : fy0
    x1 = figure ? Math.max(x1, fx1) : fx1
    y1 = figure ? Math.max(y1, fy1) : fy1
  }
  return {
    tight: grow(2),
    marked: grow(5),
    stroked: grow(innerPad),
    silHoriz: clampRect(b[0] - dtPad, b[1] - innerPad, b[2] + dtPad, b[3] + innerPad, gw, gh),
    silDist: grow(dtPad),
    out: clampRect(x0 / ss, y0 / ss, x1 / ss, y1 / ss, gw / ss, gh / ss),
  }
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
  params.set(sdf ? [...sdf.ijk0, 1] : [0, 0, 0, 0], 8) // w: a prop grid is bound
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
  // distance to the silhouette (grid pixels): horizontal, then Euclidean
  const silHorizTex = target('r16float', gw, gh)
  const silDistTex = target('r16float', gw, gh)

  const paletteBuf = device.createBuffer({
    size: PALETTE_FLOATS * 4,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const paletteData = new Float32Array(PALETTE_FLOATS)
  /** Compose's clear colour outside the figure's rectangle: the palette's board. */
  let clearBg: GPUColor = { r: 1, g: 1, b: 1, a: 1 }
  const setPalette = (palette: Parameters<FigureRenderer['setPalette']>[0]) => {
    packPalette(palette, paletteData)
    device.queue.writeBuffer(paletteBuf, 0, paletteData)
    clearBg = { r: paletteData[0], g: paletteData[1], b: paletteData[2], a: 1 }
  }
  setPalette(opts.palette ?? deriveFigurePalette('basketball', 'whiteboard'))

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
  const distH = pipeline(DIST_H_WGSL, 'r16float')
  const distV = pipeline(DIST_V_WGSL, 'r16float')
  const compose = pipeline(COMPOSE_WGSL, opts.format)

  const bind = (p: GPURenderPipeline, resources: GPUBindingResource[]) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: resources.map((resource, binding) => ({ binding, resource })),
    })
  const idView = idTex.createView()
  const markView = markTex.createView()
  const coverView = coverTex.createView()
  const silHorizView = silHorizTex.createView()
  const silDistView = silDistTex.createView()
  const marchBind = bind(march, [
    { buffer: frameBuf },
    { buffer: paramBuf },
    propTex.createView(),
    propSampler,
  ])
  const marksBind = bind(marks, [{ buffer: paramBuf }, idView])
  const coverBind = bind(cover, [{ buffer: paramBuf }, markView])
  const distHBind = bind(distH, [{ buffer: paramBuf }, idView, coverView])
  const distVBind = bind(distV, [{ buffer: paramBuf }, silHorizView])
  const composeBind = bind(compose, [
    { buffer: paramBuf },
    idView,
    coverView,
    { buffer: frameBuf },
    { buffer: paletteBuf },
    silDistView,
  ])

  const PASSES = 6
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

  /** Outside its rectangle a distance reads "nothing near". */
  const FAR: GPUColor = { r: DIST_INF, g: 0, b: 0, a: 1 }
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
      // Only the figure's rectangle is drawn; the rest is cleared to background.
      const bounds: Bounds = opts.fullFrame ? [0, 0, gw, gh] : figureBounds(packed, gw, gh, sdf)
      const {
        tight,
        marked,
        stroked,
        silHoriz,
        silDist,
        out: outRect,
      } = passRects(bounds, packed, gw, gh, ss, scale, look)
      draw(encoder, idView, march, marchBind, tight, { r: 0, g: -1, b: -9, a: 1 })
      draw(encoder, markView, marks, marksBind, marked)
      draw(encoder, coverView, cover, coverBind, stroked)
      draw(encoder, silHorizView, distH, distHBind, silHoriz, FAR)
      draw(encoder, silDistView, distV, distVBind, silDist, FAR)
      draw(encoder, targetView, compose, composeBind, outRect, clearBg)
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
    setPalette,
    destroy() {
      for (const t of [idTex, markTex, coverTex, silHorizTex, silDistTex, propTex]) t.destroy()
      querySet?.destroy()
      queryBuf?.destroy()
      frameBuf.destroy()
      paramBuf.destroy()
      paletteBuf.destroy()
    },
  }
}
