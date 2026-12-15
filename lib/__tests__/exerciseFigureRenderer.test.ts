import { MOTION_BASE64 } from '../../assets/exercise-figure'
import { chalkPalette } from '../exerciseFigure/chalk/palette'
import { createChalkPlayer } from '../exerciseFigure/chalk/player'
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
  DIST_H_WGSL,
  DIST_INF,
  DIST_V_WGSL,
  MARCH_WGSL,
  MARKS_WGSL,
} from '../exerciseFigure/renderer/figureWgsl'
import { deriveFigurePalette, packPalette, PALETTE_FLOATS } from '../exerciseFigure/palette'
import {
  BARBELL_AXIS,
  BARBELL_CENTRE,
  BARBELL_PARTS,
  KIND,
  N_CHAIN,
  N_FCONE,
  N_PRIM,
  OFF_FCONE,
  OFF_PRIM,
  V4_FCONE,
  V4_PRIM,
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
    for (const code of [
      MARCH_WGSL,
      MARKS_WGSL,
      COVER_WGSL,
      DIST_H_WGSL,
      DIST_V_WGSL,
      COMPOSE_WGSL,
    ]) {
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
      expect(MARCH_WGSL).toContain(`trace_finger(${from}, ${to}, o, d, inv,`)
      for (let c = from; c < to; c++) expect(b[(OFF_FCONE + c * V4_FCONE + 2) * 4 + 1]).toBe(object)
    }
    expect(ranges[ranges.length - 1][1]).toBe(N_FCONE)
  })
})

describe('the Chalk-Rub Pastel shaders', () => {
  it('bind the palette and the silhouette distance in compose, and nothing recolours by recompiling', () => {
    expect(COMPOSE_WGSL).toContain('@group(0) @binding(4) var<uniform> P: Palette;')
    expect(COMPOSE_WGSL).toContain('@group(0) @binding(5) var silDist: texture_2d<f32>;')
    // no colour constant is baked into compose: every fill comes from P
    expect(COMPOSE_WGSL).not.toMatch(/const (BG|LINE|GROUND) = vec3f/)
    expect(COMPOSE_WGSL).toContain('const SEED: f32 = 1.0;')
    // always opaque
    expect(COMPOSE_WGSL).toContain('return vec4f(acc / f32(ss * ss), 1.0);')
  })

  it('give every smoothstep a low edge below its high edge', () => {
    // Every smoothstep call in COMPOSE_WGSL must parse both bounds explicitly and satisfy low < high
    const calls = [...COMPOSE_WGSL.matchAll(/smoothstep\(([^,]+), ([^,]+), /g)].map((m) => [
      m[1].trim(),
      m[2].trim(),
    ])
    expect(calls.length).toBeGreaterThanOrEqual(3)
    const parseBound = (e: string): { kind: 'r' | 'num'; val: number } | null => {
      const m = /^r ([+-]) ([\d.]+) \* px$/.exec(e)
      if (m) return { kind: 'r', val: (m[1] === '+' ? 1 : -1) * Number(m[2]) }
      if (/^-?[\d.]+$/.test(e)) return { kind: 'num', val: Number(e) }
      return null
    }
    for (const [lo, hi] of calls) {
      const a = parseBound(lo)
      const b = parseBound(hi)
      expect([lo, hi, a !== null && b !== null && a.kind === b.kind && a.val < b.val]).toEqual([
        lo,
        hi,
        true,
      ])
    }
  })

  it('use a finite distance sentinel that fits r16float', () => {
    expect(DIST_INF).toBe(4096)
    expect(DIST_INF).toBeLessThan(65504)
    for (const code of [DIST_H_WGSL, DIST_V_WGSL])
      expect(code).toContain('const DIST_INF: f32 = 4096.0;')
    expect(DIST_V_WGSL).toContain('if (hx < 4000.0)')
  })

  it('march the Wedge: shield head, sleeves and socks, chain reach 0.30, exact light in ids.w', () => {
    expect(MARCH_WGSL).toContain('const HS = 0.86;')
    expect(MARCH_WGSL).toContain('const CHAIN_REACH = 0.3;')
    expect(MARCH_WGSL).toContain('vec3f(CHAIN_REACH)')
    expect(MARCH_WGSL).toContain('fn classify(x: vec3f, tag: i32, owner: i32) -> i32')
    expect(MARCH_WGSL).toContain('pow(max(sum, 1e-12), 1.0 / 3.0)')
    expect(MARCH_WGSL).toContain('0.010 * clamp(1.0 - length(p - a0.xyz) / a0.w, 0.0, 1.0)')
    expect(MARCH_WGSL).toContain('return vec4f(oid, rid, depth, lit);')
    // tie-breaking regression guard (plank phase 0.31, az 287 deg: equal-depth body vs finger)
    expect(MARCH_WGSL).toContain('if (th > max_t) { return vec3f(-1e9, -1.0, 1.0); }')
    expect(MARCH_WGSL).toContain('cand_d == cur_d && cand_oid < cur_oid')
    expect(MARCH_WGSL).toContain('if (beats(b.x, 1.0, depth, oid))')
    // no hair, no eyes, no face
    expect(MARCH_WGSL).not.toMatch(/\b(HAIR|EYE|BROWS|FACE|SCULPT|head_rid|hairline)\b/)
  })
})

describe('the cross-trainer', () => {
  it('is its own part kind in the march, never mistaken for the trunk chain', () => {
    expect(KIND.trainer).toBe(3)
    expect(MARCH_WGSL).toContain('fn trainer_dist(i: i32, p: vec3f) -> f32')
    expect(MARCH_WGSL).toContain('} else if (kind == 3) {\n    d = trainer_dist(i, p);')
    // only kind 2 turns on the trunk ellipsoids and their step bound (kind 3 is above 1.5)
    expect(MARCH_WGSL).not.toContain('info.x > 1.5')
    expect(MARCH_WGSL.match(/F\.prims\[i\]\.info\.x == 2\.0/g)?.length).toBe(2)
    // the approved profile: toe spring, instep, collar scoop, heel counter, waisted midfoot
    expect(MARCH_WGSL).toContain('let instep = 0.56 + 0.45 * smoothstep(0.12, 0.65, fraction);')
    expect(MARCH_WGSL).toContain('let scoop = 0.26 * smoothstep(0.61, 0.72, fraction);')
    expect(MARCH_WGSL).toContain('let heel = 0.18 * smoothstep(0.78, 0.88, fraction);')
    expect(MARCH_WGSL).toContain('let tip = 0.14 * (1.0 - smoothstep(0.0, 0.11, fraction));')
    expect(MARCH_WGSL).toContain('let bottom = 0.019 * (1.0 - smoothstep(0.0, 0.13, fraction));')
  })

  it("holds both shoes inside the figure's rectangle, through the lunge's toe bend", () => {
    const size = 720
    const camera = player.motion.consts.camera
    const ppm = size / camera.ortho
    const height = size / camera.aspect
    for (const t of [0, 0.6, 1.2, 1.8]) {
      const b = Float32Array.from(player.packed(t))
      const [x0, y0, x1, y1] = figureBounds(b, size, height)
      let shoes = 0
      for (let i = 0; i < b[12]; i++) {
        const o = (OFF_PRIM + i * V4_PRIM) * 4
        if (b[o + 20] !== KIND.trainer) continue
        shoes++
        // heel and toe ends of the sole, and the top of the instep over the ball
        const ends = [-b[o + 3], b[o + 7]].map((a) =>
          [0, 1, 2].map((k) => b[o + k] + b[o + 4 + k] * a)
        )
        ends.push([0, 1, 2].map((k) => b[o + k] + b[o + 8 + k] * b[o + 11]))
        for (const w of ends) {
          const u = (w[0] * b[0] + w[1] * b[1] + w[2] * b[2] - b[3]) * ppm + size / 2
          const v = (b[7] - (w[0] * b[8] + w[1] * b[9] + w[2] * b[10])) * ppm + height / 2
          expect([u > x0, u < x1, v > y0, v < y1]).toEqual([true, true, true, true])
        }
      }
      expect(shoes).toBe(2)
    }
  })
})

describe('the barbell', () => {
  const rdl = createFigurePlayer(base64ToBytes(MOTION_BASE64.rdl))
  const T = 1.2

  it("is drawn from the build script's three cylinders, with no grid", () => {
    expect(MARCH_WGSL).toContain('sd_cyl(rt.x, rt.y, 0.0135, 0.0, 0.558, 0.002)')
    expect(MARCH_WGSL).toContain('sd_cyl(rt.x, rt.y, 0.025, 0.545, 0.812, 0.004)')
    expect(MARCH_WGSL).toContain('sd_cyl(rt.x, rt.y, 0.155, 0.558, 0.668, 0.01)')
    expect(Math.hypot(...BARBELL_AXIS)).toBeCloseTo(1, 7)
    // each cylinder is entered exactly before the short trace to its rounded edge: tracing
    // from the barbell's whole box ran out of steps along a plate's face (barbell_check.ts)
    expect(MARCH_WGSL).toContain('fn bar_span(')
    expect(MARCH_WGSL).toContain(
      'array<vec4f, 3>(vec4f(0.0135, 0.0, 0.558, 0.002), vec4f(0.025, 0.545, 0.812, 0.004), vec4f(0.155, 0.558, 0.668, 0.01))'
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
    expect(
      [r.tight, r.marked, r.stroked, r.silHoriz, r.silDist].map((rect) => inside(rect, g, g))
    ).toEqual([true, true, true, true, true])
    expect(inside(r.out, size, size)).toBe(true)
    // each pass covers the one before it, and the last also covers the ground line
    expect(r.marked[2]).toBeGreaterThanOrEqual(r.tight[2])
    expect(r.stroked[2]).toBeGreaterThanOrEqual(r.marked[2])
    expect(r.silHoriz[2]).toBeGreaterThanOrEqual(r.stroked[2])
    expect(r.silDist[2]).toBeGreaterThanOrEqual(r.silHoriz[2])
    expect(r.silDist[3]).toBeGreaterThanOrEqual(r.silHoriz[3])
    expect(r.out[2] * ss).toBeGreaterThanOrEqual(r.silDist[2])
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
    for (const rect of [r.tight, r.marked, r.stroked, r.silHoriz, r.silDist]) {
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
    expect([r.tight, r.marked, r.stroked, r.silHoriz, r.silDist, r.out]).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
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
  g.GPUBufferUsage = {
    UNIFORM: 1,
    COPY_DST: 2,
    QUERY_RESOLVE: 4,
    COPY_SRC: 8,
    MAP_READ: 16,
    VERTEX: 32,
    INDEX: 64,
  }
  g.GPUTextureUsage = { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2, COPY_SRC: 4, COPY_DST: 8 }
  const alive = new Set<object>()
  const indexed: number[] = []
  const scissors: { target: [number, number]; rect: number[] }[] = []
  const writes: { size: number; buffer: unknown; data: unknown }[] = []
  const clears: { r: number; g: number; b: number; a: number }[] = []
  const bindGroups: { entries: { binding: number; resource: unknown }[] }[] = []
  const textures: { format: string; destroyed: () => boolean }[] = []
  const made = <T extends object>(o: T): T & { destroy(): void } => {
    const res = Object.assign(o, { destroy: () => void alive.delete(res) })
    alive.add(res)
    return res
  }
  const device = {
    createBuffer: (d: { size: number }) => made({ size: d.size }),
    createTexture: (d: { size: number[]; format: string }) => {
      const tex = made({ size: d.size, format: d.format, createView: () => ({ size: d.size }) })
      textures.push({ format: d.format, destroyed: () => !alive.has(tex) })
      return tex
    },
    createSampler: () => ({}),
    createShaderModule: (d: { code: string }) => ({ code: d.code }),
    createRenderPipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: (d: { entries: { binding: number; resource: unknown }[] }) => {
      bindGroups.push(d)
      return {}
    },
    createQuerySet: () => made({}),
    createCommandEncoder: () => ({
      beginRenderPass: (d: {
        colorAttachments: {
          view: { size: number[] }
          clearValue?: { r: number; g: number; b: number; a: number }
        }[]
      }) => {
        const size = d.colorAttachments[0].view.size
        clears.push(d.colorAttachments[0].clearValue ?? { r: 0, g: 0, b: 0, a: 1 })
        return {
          setScissorRect: (...rect: number[]) =>
            scissors.push({ target: [size[0], size[1]], rect }),
          setPipeline: () => {},
          setBindGroup: () => {},
          setVertexBuffer: () => {},
          setIndexBuffer: () => {},
          drawIndexed: (count: number) => indexed.push(count),
          draw: () => {},
          end: () => {},
        }
      },
      resolveQuerySet: () => {},
      finish: () => ({}),
    }),
    queue: {
      writeBuffer: (
        buffer: unknown,
        _o: number,
        data: { byteLength: number },
        _off?: number,
        size?: number
      ) => writes.push({ size: size ?? data.byteLength, buffer, data }),
      writeTexture: () => {},
      submit: () => {},
    },
  }
  return {
    device: device as unknown as GPUDevice,
    indexed,
    alive,
    scissors,
    writes,
    clears,
    bindGroups,
    textures,
  }
}

describe('Chalk-Cel on a recording device', () => {
  it.each([
    ['goblet', 'goblet_squat', 2],
    ['plank', 'plank', 1],
  ] as const)(
    'draws %s in two passes, recolors in place and releases its resources',
    (clip, slug, meshes) => {
      const { device, alive, clears, indexed, writes, bindGroups } = fakeDevice()
      const player = createChalkPlayer(clip, MOTION_BASE64[clip])
      const renderer = player.createRenderer(device, {
        format: 'bgra8unorm',
        width: 400,
        height: 400 / player.motion.consts.camera.aspect,
        palette: chalkPalette(slug, 'basketball', 'chalkboard'),
        propSdf: loadPropSdf(player.motion.consts.prop),
        timing: true,
      })
      const frame = player.packed(0)
      const before = frame.slice()
      const target = {} as GPUTextureView
      renderer.render(target, frame)
      expect(frame).toEqual(before)
      expect(clears).toHaveLength(2)
      expect(indexed).toHaveLength(meshes)
      expect(indexed.every((count) => count > 0 && count % 3 === 0)).toBe(true)
      const palette = chalkPalette(slug, 'soccer', 'whiteboard')
      const start = writes.length
      renderer.setPalette(palette)
      expect(writes.slice(start)).toEqual([
        expect.objectContaining({ data: palette.buffer, size: palette.byteLength }),
      ])
      renderer.render(target, frame)
      expect(bindGroups).toHaveLength(2)
      expect(clears).toHaveLength(4)
      expect(indexed).toHaveLength(2 * meshes)
      renderer.destroy()
      expect(alive.size).toBe(0)
    }
  )
})

describe('createFigureRenderer on a recording device', () => {
  it.each([
    [990, 1],
    [720, 2],
  ])('draws six scissored passes inside their targets at %i px, supersample %i', (size, ss) => {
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
    expect(scissors).toHaveLength(18)
    for (const s of scissors) {
      expect(inside(s.rect as Rect, s.target[0], s.target[1])).toBe(true)
      expect(s.rect[2] * s.rect[3]).toBeGreaterThan(0)
    }
    // the last pass of each frame draws to the output target
    expect(scissors[5].target).toEqual([size, size])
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

  it('clears the distance passes to the finite sentinel and compose to the palette board', () => {
    const { device, clears } = fakeDevice()
    const palette = deriveFigurePalette('soccer', 'chalkboard')
    const renderer = createFigureRenderer(device, {
      format: 'bgra8unorm',
      width: 330,
      height: 330,
      palette,
    })
    renderer.render({ size: [330, 330] } as unknown as GPUTextureView, block())
    expect(clears).toHaveLength(6)
    expect(clears[3]).toEqual({ r: DIST_INF, g: 0, b: 0, a: 1 })
    expect(clears[4]).toEqual({ r: DIST_INF, g: 0, b: 0, a: 1 })
    const bg = packPalette(palette)
    expect(clears[5]).toEqual({ r: bg[0], g: bg[1], b: bg[2], a: 1 })
    expect(clears[5].r).toBeCloseTo(0x11 / 255, 6)
  })

  it('binds a 192-byte palette uniform at compose binding 4, and setPalette rewrites it', () => {
    const { device, bindGroups, writes, clears } = fakeDevice()
    const renderer = createFigureRenderer(device, { format: 'bgra8unorm', width: 330, height: 330 })
    const compose = bindGroups.find((g) => g.entries.length === 6)
    if (!compose) throw new Error('no compose bind group')
    const paletteBuf = (compose.entries[4].resource as { buffer: { size: number } }).buffer
    expect(paletteBuf.size).toBe(PALETTE_FLOATS * 4)
    expect(PALETTE_FLOATS * 4).toBe(192)
    // default: basketball on the Whiteboard
    const first = writes.filter((w) => w.buffer === paletteBuf)
    expect(first).toHaveLength(1)
    expect(Array.from(first[0].data as Float32Array)).toEqual(
      Array.from(packPalette(deriveFigurePalette('basketball', 'whiteboard')))
    )
    const dark = deriveFigurePalette('basketball', 'chalkboard')
    renderer.setPalette(dark)
    const all = writes.filter((w) => w.buffer === paletteBuf)
    expect(all).toHaveLength(2)
    expect(Array.from(all[1].data as Float32Array)).toEqual(Array.from(packPalette(dark)))
    renderer.render({ size: [330, 330] } as unknown as GPUTextureView, block())
    expect(clears[5].r).toBeCloseTo(0x11 / 255, 6)
  })

  it('destroys everything it made, timing objects included', () => {
    const { device, alive, textures } = fakeDevice()
    const renderer = createFigureRenderer(device, {
      format: 'bgra8unorm',
      width: 330,
      height: 330,
      timing: true,
      propSdf: loadPropSdf('kettlebell'),
    })
    expect(alive.size).toBeGreaterThan(9)
    // the two distance targets
    expect(textures.filter((t) => t.format === 'r16float')).toHaveLength(2)
    renderer.destroy()
    expect(alive.size).toBe(0)
    expect(textures.every((t) => t.destroyed())).toBe(true)
  })

  it('encloses all four trap-bar rail corners in figureBounds at oblique orbit angles', () => {
    const tbPlayer = createFigurePlayer(base64ToBytes(MOTION_BASE64.trap_bar_deadlift))
    const packed = tbPlayer.packed((29 / 36) * tbPlayer.period, 29)
    const [x0, y0, x1, y1] = figureBounds(packed, 400, 400)
    const ppm = 400 / packed[11]
    const uc = packed[3]
    const zc = packed[7]
    const m = 34 * 4
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const d0 = sx * 0.31 - packed[m + 3]
        const d1 = sy * 0.26 - packed[m + 7]
        const d2 = 0 - packed[m + 11]
        const wx = packed[m] * d0 + packed[m + 4] * d1 + packed[m + 8] * d2
        const wy = packed[m + 1] * d0 + packed[m + 5] * d1 + packed[m + 9] * d2
        const wz = packed[m + 2] * d0 + packed[m + 6] * d1 + packed[m + 10] * d2
        const u = (wx * packed[0] + wy * packed[1] + wz * packed[2] - uc) * ppm + 200
        const v = (zc - (wx * packed[8] + wy * packed[9] + wz * packed[10])) * ppm + 200
        expect(u).toBeGreaterThanOrEqual(x0)
        expect(u).toBeLessThanOrEqual(x1)
        expect(v).toBeGreaterThanOrEqual(y0)
        expect(v).toBeLessThanOrEqual(y1)
      }
    }
  })

  it('extends highbar/lowbar upright tracing slabs above the rounded capsule cap', () => {
    expect(MARCH_WGSL).toContain('let post_top = bz + 0.05 + pr;')
    expect(MARCH_WGSL).not.toContain('bz + 0.06')
  })

  it('supports incline_bench, foam_roller, stability_ball, and wall in MARCH_WGSL and figureBounds', () => {
    for (const sym of [
      'PROP_DOWEL',
      'ENV_INCLINE_BENCH',
      'ENV_FOAM_ROLLER',
      'ENV_STABILITY_BALL',
      'ENV_WALL',
    ]) {
      expect(MARCH_WGSL).toContain(sym)
    }
    const envClips = [
      'adapt_incline_db_press',
      'foam_roll_quads',
      'stability_ball_plank',
      'wall_push_up',
      'shoulder_pass_through',
      'pallof_press',
    ] as const
    for (const clip of envClips) {
      const player = createFigurePlayer(base64ToBytes(MOTION_BASE64[clip]))
      const packed = player.packed(0.35 * player.period, 25)
      const [x0, y0, x1, y1] = figureBounds(packed, 400, 400)
      expect([x0, y0, x1, y1].every(Number.isFinite)).toBe(true)
      expect(x1 - x0).toBeGreaterThan(20)
      expect(y1 - y0).toBeGreaterThan(20)
    }
  })
})
