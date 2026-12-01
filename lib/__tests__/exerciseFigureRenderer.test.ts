import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { createFigurePlayer } from '../exerciseFigure/figurePlayer'
import { base64ToBytes, sampleMotion } from '../exerciseFigure/motion'
import { loadPropSdf } from '../exerciseFigure/props'
import {
  createFigureRenderer,
  figureBounds,
  FIGURE_LOOK,
  O_GROUND,
  passRects,
  type Rect,
} from '../exerciseFigure/renderer/createFigureRenderer'
import {
  COMPOSE_WGSL,
  COVER_WGSL,
  MARCH_WGSL,
  MARKS_WGSL,
} from '../exerciseFigure/renderer/figureWgsl'
import {
  BARBELL_AXIS,
  BARBELL_CENTRE,
  BARBELL_PARTS,
  N_CHAIN,
  N_FCONE,
  N_PRIM,
  OFF_FCONE,
  V4_FCONE,
  V4_TOTAL,
} from '../exerciseFigure/rig/constants'
import { PACKED_FLOATS } from '../exerciseFigure/types'

const player = createFigurePlayer(base64ToBytes(MOTION_BASE64.lunge))
const block = () => Float32Array.from(player.packed(1.2))

const inside = (r: Rect, w: number, h: number) =>
  r.every(Number.isInteger) &&
  r[0] >= 0 &&
  r[1] >= 0 &&
  r[2] >= 0 &&
  r[3] >= 0 &&
  r[0] + r[2] <= w &&
  r[1] + r[3] <= h

describe('figure shaders against the rig layout', () => {
  it('size their arrays from the rig constants', () => {
    expect(V4_TOTAL * 4).toBe(PACKED_FLOATS)
    for (const code of [MARCH_WGSL, MARKS_WGSL, COVER_WGSL, COMPOSE_WGSL]) {
      expect(code).toContain(`prims: array<Prim, ${N_PRIM}>`)
      expect(code).toContain(`chain: array<Ell, ${N_CHAIN}>`)
      expect(code).toContain(`fcones: array<FCone, ${N_FCONE}>`)
      expect(code).toContain('@fragment')
      expect(code).not.toContain('${')
    }
  })

  it('trace the finger cones in the ranges the rig packs each hand object into', () => {
    // march pass: thumb then the fused four fingers, left hand then right
    const ranges: [number, number, number][] = [
      [0, 12, 0],
      [12, 15, 1],
      [15, 27, 2],
      [27, 30, 3],
    ]
    const b = block()
    for (const [from, to, object] of ranges) {
      expect(MARCH_WGSL).toContain(`trace_finger(${from}, ${to}, o, d)`)
      for (let c = from; c < to; c++) expect(b[(OFF_FCONE + c * V4_FCONE + 2) * 4 + 1]).toBe(object)
    }
    expect(ranges[ranges.length - 1][1]).toBe(N_FCONE)
  })
})

describe('the barbell', () => {
  const rdl = createFigurePlayer(base64ToBytes(MOTION_BASE64.rdl))
  const T = 1.2

  it("is drawn from the build script's three cylinders, with no grid", () => {
    expect(MARCH_WGSL).toContain('sd_cyl(rt.x, rt.y, 0.0135, 0.0, 0.558, 0.002)')
    expect(MARCH_WGSL).toContain('sd_cyl(rt.x, rt.y, 0.025, 0.545, 0.812, 0.004)')
    expect(MARCH_WGSL).toContain('sd_cyl(rt.x, rt.y, 0.155, 0.558, 0.626, 0.008)')
    expect(Math.hypot(...BARBELL_AXIS)).toBeCloseTo(1, 7)
    // each cylinder is entered exactly before the short trace to its rounded edge: tracing
    // from the barbell's whole box ran out of steps along a plate's face (barbell_check.ts)
    expect(MARCH_WGSL).toContain('fn bar_span(')
    expect(MARCH_WGSL).toContain(
      'array<vec4f, 3>(vec4f(0.0135, 0.0, 0.558, 0.002), vec4f(0.025, 0.545, 0.812, 0.004), vec4f(0.155, 0.558, 0.626, 0.008))'
    )
    expect(loadPropSdf('barbell')).toBeUndefined()
  })

  it("widens the figure's rectangle to the plates and holds both ends of the bar", () => {
    const size = 720
    const b = Float32Array.from(rdl.packed(T))
    const withBar = figureBounds(b, size, size)
    const bare = Float32Array.from(b)
    bare[15] = 0 // the same pose with no prop
    const without = figureBounds(bare, size, size)
    expect(withBar[0]).toBeLessThan(without[0] - 10)
    expect(withBar[2]).toBeGreaterThan(without[2] + 10)

    const camera = rdl.motion.consts.camera
    const M = sampleMotion(rdl.motion, T).propM
    if (!M) throw new Error('the RDL has a barbell')
    const ppm = size / camera.ortho
    for (const s of [-1, 1]) {
      const q = BARBELL_CENTRE.map((c, a) => c + BARBELL_AXIS[a] * s * BARBELL_PARTS.sleeve.to)
      const w = [0, 1, 2].map((r) => M[r][0] * q[0] + M[r][1] * q[1] + M[r][2] * q[2] + M[r][3])
      const u =
        (w[0] * camera.right[0] + w[1] * camera.right[1] + w[2] * camera.right[2] - camera.uc) *
          ppm +
        size / 2
      const v = (camera.zc - w[2]) * ppm + size / 2
      expect([u > withBar[0], u < withBar[2], v > withBar[1], v < withBar[3]]).toEqual([
        true,
        true,
        true,
        true,
      ])
    }
  })
})

describe('passRects', () => {
  const look = FIGURE_LOOK
  it.each([
    [990, 1],
    [720, 2],
  ])('keeps every rectangle inside its target at %i px, supersample %i', (size, ss) => {
    const g = size * ss
    const b = block()
    const r = passRects(figureBounds(b, g, g), b, g, g, ss, size / 720, look)
    expect([inside(r.tight, g, g), inside(r.marked, g, g), inside(r.stroked, g, g)]).toEqual([
      true,
      true,
      true,
    ])
    expect(inside(r.out, size, size)).toBe(true)
    // each pass covers the one before it, and the last also covers the ground line
    expect(r.marked[2]).toBeGreaterThanOrEqual(r.tight[2])
    expect(r.stroked[2]).toBeGreaterThanOrEqual(r.marked[2])
    expect(r.out[2] * ss).toBeGreaterThanOrEqual(r.stroked[2])
    expect(r.tight[2] * r.tight[3]).toBeGreaterThan(0)
    expect(r.tight[2] * r.tight[3]).toBeLessThan(g * g * 0.6)
  })

  it('gives empty rectangles, still inside the target, for a figure off the right edge', () => {
    const size = 990
    const ss = 2
    const g = size * ss
    const b = block()
    b[3] -= 10 // frame centre 10 m to the left: the figure is far off the right edge
    b[O_GROUND] = 0
    b[O_GROUND + 1] = 0 // and no ground line
    const r = passRects(figureBounds(b, g, g), b, g, g, ss, size / 720, look)
    for (const rect of [r.tight, r.marked, r.stroked]) {
      expect(inside(rect, g, g)).toBe(true)
      expect(rect[2] * rect[3]).toBe(0)
    }
    expect(inside(r.out, size, size)).toBe(true)
    expect(r.out[2] * r.out[3]).toBe(0)
  })

  it('still draws the ground line when the figure is off screen', () => {
    const size = 720
    const b = block()
    const span = [b[O_GROUND], b[O_GROUND + 1]]
    const off: [number, number, number, number] = [size + 50, 100, size + 300, 600]
    const r = passRects(off, b, size, size, 1, 1, look)
    expect(span[1]).toBeGreaterThan(span[0])
    expect(inside(r.out, size, size)).toBe(true)
    expect(r.out[2]).toBeGreaterThan(100)
    expect(r.tight[2] * r.tight[3]).toBe(0)
  })

  it('gives empty rectangles when the bounds are not numbers', () => {
    const b = block()
    b[O_GROUND] = Number.NaN
    b[O_GROUND + 1] = Number.NaN
    const r = passRects([Number.NaN, 0, Number.NaN, 10], b, 720, 720, 1, 1, look)
    expect([r.tight, r.marked, r.stroked, r.out]).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ])
  })
})

// A GPUDevice that records what the renderer does with it.
function fakeDevice() {
  const g = globalThis as Record<string, unknown>
  g.GPUBufferUsage = { UNIFORM: 1, COPY_DST: 2, QUERY_RESOLVE: 4, COPY_SRC: 8, MAP_READ: 16 }
  g.GPUTextureUsage = { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2, COPY_SRC: 4, COPY_DST: 8 }
  const alive = new Set<object>()
  const scissors: { target: [number, number]; rect: number[] }[] = []
  const writes: { size: number }[] = []
  const made = <T extends object>(o: T): T & { destroy(): void } => {
    const res = Object.assign(o, { destroy: () => void alive.delete(res) })
    alive.add(res)
    return res
  }
  const device = {
    createBuffer: (d: { size: number }) => made({ size: d.size }),
    createTexture: (d: { size: number[]; format: string }) => {
      const tex = made({ size: d.size, format: d.format, createView: () => ({ size: d.size }) })
      return tex
    },
    createSampler: () => ({}),
    createShaderModule: (d: { code: string }) => ({ code: d.code }),
    createRenderPipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: () => ({}),
    createQuerySet: () => made({}),
    createCommandEncoder: () => ({
      beginRenderPass: (d: { colorAttachments: { view: { size: number[] } }[] }) => {
        const size = d.colorAttachments[0].view.size
        return {
          setScissorRect: (...rect: number[]) =>
            scissors.push({ target: [size[0], size[1]], rect }),
          setPipeline: () => {},
          setBindGroup: () => {},
          draw: () => {},
          end: () => {},
        }
      },
      resolveQuerySet: () => {},
      finish: () => ({}),
    }),
    queue: {
      writeBuffer: (_b: unknown, _o: number, _d: unknown, _off: number, size: number) =>
        writes.push({ size }),
      writeTexture: () => {},
      submit: () => {},
    },
  }
  return { device: device as unknown as GPUDevice, alive, scissors, writes }
}

describe('createFigureRenderer on a recording device', () => {
  it.each([
    [990, 1],
    [720, 2],
  ])('draws four scissored passes inside their targets at %i px, supersample %i', (size, ss) => {
    const { device, scissors, writes } = fakeDevice()
    const renderer = createFigureRenderer(device, {
      format: 'bgra8unorm',
      width: size,
      height: size,
      supersample: ss,
      propSdf: loadPropSdf('kettlebell'),
    })
    expect(renderer.gridWidth).toBe(size * ss)
    const target = { size: [size, size] } as unknown as GPUTextureView
    for (const t of [0, 0.7, 1.9]) renderer.render(target, player.packed(t, t * 80))
    expect(scissors).toHaveLength(12)
    for (const s of scissors) {
      expect(inside(s.rect as Rect, s.target[0], s.target[1])).toBe(true)
      expect(s.rect[2] * s.rect[3]).toBeGreaterThan(0)
    }
    // the last pass of each frame draws to the output target
    expect(scissors[3].target).toEqual([size, size])
    expect(scissors[0].target).toEqual([size * ss, size * ss])
    // the whole packed block goes to the GPU every frame
    expect(writes.filter((w) => w.size === PACKED_FLOATS * 4)).toHaveLength(3)
  })

  it('skips drawing, without an invalid scissor, when there is nothing on screen', () => {
    const { device, scissors } = fakeDevice()
    const renderer = createFigureRenderer(device, { format: 'bgra8unorm', width: 330, height: 330 })
    const b = block()
    b[3] += 50
    b[O_GROUND] = 0
    b[O_GROUND + 1] = 0
    renderer.render({ size: [330, 330] } as unknown as GPUTextureView, b)
    expect(scissors).toHaveLength(0)
  })

  it('destroys everything it made, timing objects included', () => {
    const { device, alive } = fakeDevice()
    const renderer = createFigureRenderer(device, {
      format: 'bgra8unorm',
      width: 330,
      height: 330,
      timing: true,
      propSdf: loadPropSdf('kettlebell'),
    })
    expect(alive.size).toBeGreaterThan(6)
    renderer.destroy()
    expect(alive.size).toBe(0)
  })
})
