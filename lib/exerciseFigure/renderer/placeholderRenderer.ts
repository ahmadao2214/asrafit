/**
 * Placeholder figure renderer: proves the host and the GPU features the real
 * shader needs, on the device. Its look does not matter.
 *
 * It uses exactly what the real renderer will:
 * 1. The packed block (610 vec4, 9760 bytes) as a uniform buffer, rewritten
 *    every frame and indexed dynamically in the shader.
 * 2. A 3D `r8unorm` texture (61x59x87 by default, or `opts.propSdf`),
 *    sampled with linear filtering in a fragment shader.
 * 3. Two render passes: a full-screen pass into an offscreen `rgba16float`
 *    texture at the target's physical size, then a pass that reads it with
 *    `textureLoad` over a 9x9 neighbourhood and draws to the target.
 * 4. A 64-iteration sphere-tracing loop per pixel. Every pixel runs all 64
 *    steps (no early exit), so the cost is the worst case.
 *
 * The camera comes from header vec4 0-2 (CONTRACT.md); the blobs are the
 * first `v[3].x` prim slots, centre in `xyz`, radius in `w`.
 */
import { PACKED_FLOATS, type CreateFigureRenderer, type FigureRendererOptions } from '../types'

const PACKED_BYTES = PACKED_FLOATS * 4
const MAX_BLOBS = 40
const DEFAULT_SDF_SHAPE: [number, number, number] = [61, 59, 87]

const sceneWGSL = /* wgsl */ `
struct Packed { v: array<vec4f, 610> }
@group(0) @binding(0) var<uniform> P: Packed;
@group(0) @binding(1) var sdfTex: texture_3d<f32>;
@group(0) @binding(2) var sdfSamp: sampler;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
}

@vertex fn vs(@builtin(vertex_index) i: u32) -> VOut {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  var o: VOut;
  o.pos = vec4f(p * 2.0 - 1.0, 0.0, 1.0);
  o.uv = p;
  return o;
}

fn smin(a: f32, b: f32, k: f32) -> f32 {
  let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

fn map(p: vec3f) -> f32 {
  let n = min(u32(P.v[3].x), ${MAX_BLOBS}u);
  var d = 1e9;
  for (var i = 0u; i < n; i++) {
    let s = P.v[40u + 8u * i];
    d = smin(d, length(p - s.xyz) - s.w, 0.08);
  }
  // Ripple from the 3D texture: linear filtering, explicit LOD (derivatives
  // are not allowed inside the non-uniform loop).
  let uvw = fract(p * vec3f(0.9, 0.9, 0.6) + vec3f(0.5, 0.5, 0.0));
  let g = textureSampleLevel(sdfTex, sdfSamp, uvw, 0.0).r;
  return d + (g - 0.5) * 0.05;
}

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let right = P.v[0].xyz;
  let dir = P.v[1].xyz;
  let up = P.v[2].xyz;
  let ortho = P.v[2].w;
  let ro = right * (P.v[0].w + (in.uv.x - 0.5) * ortho)
         + up * (P.v[1].w + (in.uv.y - 0.5) * ortho)
         + dir * 3.0;
  let rd = -dir;

  var t = 0.0;
  var hit = false;
  for (var s = 0; s < 64; s++) {
    let d = map(ro + rd * t);
    if (d < 0.001) { hit = true; }
    t += select(max(d, 0.0), 0.0, hit);
  }
  if (!hit) { return vec4f(0.0); }

  let p = ro + rd * t;
  let e = vec2f(0.002, -0.002);
  let nrm = normalize(
      e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx)
    + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
  let light = normalize(vec3f(0.4, -0.6, 0.7));
  let diff = max(dot(nrm, light), 0.0);
  let rim = pow(1.0 - max(dot(nrm, dir), 0.0), 3.0);
  let base = vec3f(0.95, 0.45, 0.2);
  return vec4f(base * (0.25 + 0.85 * diff) + vec3f(0.4) * rim, 1.0);
}
`

const compositeWGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}

@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let hi = vec2i(textureDimensions(src)) - 1;
  let c = vec2i(pos.xy);
  let centre = textureLoad(src, clamp(c, vec2i(0), hi), 0);
  var maxA = 0.0;
  var sum = vec4f(0.0);
  for (var y = -4; y <= 4; y++) {
    for (var x = -4; x <= 4; x++) {
      let s = textureLoad(src, clamp(c + vec2i(x, y), vec2i(0), hi), 0);
      maxA = max(maxA, s.a);
      sum += s;
    }
  }
  // Ink outline where a neighbour is covered and this pixel is not, plus a
  // faint 9x9 glow. Premultiplied alpha.
  let outline = clamp(maxA - centre.a, 0.0, 1.0);
  let fig = clamp(centre, vec4f(0.0), vec4f(1.0));
  let ink = vec4f(0.07, 0.08, 0.11, 1.0) * outline;
  let glow = (sum / 81.0) * 0.25;
  let col = fig + ink * (1.0 - fig.a) + vec4f(glow.rgb, glow.a) * (1.0 - fig.a) * (1.0 - outline);
  return clamp(col, vec4f(0.0), vec4f(1.0));
}
`

/** A wavy 8-bit grid in the prop SDF encoding, for when no prop is given. */
function syntheticSdf(shape: [number, number, number]): Uint8Array {
  const [nx, ny, nz] = shape
  const data = new Uint8Array(nx * ny * nz)
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      for (let k = 0; k < nz; k++) {
        const v = Math.sin(i * 0.31) * Math.cos(j * 0.27) + Math.sin(k * 0.19)
        data[(i * ny + j) * nz + k] = Math.round(Math.max(-1, Math.min(1, v * 0.5)) * 127 + 128)
      }
    }
  }
  return data
}

function sdfTexture(device: GPUDevice, opts: FigureRendererOptions): GPUTexture {
  const shape = opts.propSdf?.shape ?? DEFAULT_SDF_SHAPE
  const data = opts.propSdf?.data ?? syntheticSdf(shape)
  const [nx, ny, nz] = shape
  if (data.length !== nx * ny * nz) {
    throw new Error(`propSdf has ${data.length} bytes, expected ${nx * ny * nz}`)
  }
  // Index (i * ny + j) * nz + k: k is the fastest axis, so it is the
  // texture's width (x), j its height (y) and i its depth (z).
  const size = [nz, ny, nx]
  const texture = device.createTexture({
    label: 'figure-sdf',
    size,
    dimension: '3d',
    format: 'r8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  })
  device.queue.writeTexture(
    { texture },
    data as Uint8Array<ArrayBuffer>,
    { bytesPerRow: nz, rowsPerImage: ny },
    size
  )
  return texture
}

export const createPlaceholderRenderer: CreateFigureRenderer = (device, opts) => {
  const { format, width, height } = opts
  if (!(width > 0 && height > 0)) throw new Error(`Bad target size ${width}x${height}`)

  const uniforms = device.createBuffer({
    label: 'figure-packed',
    size: PACKED_BYTES,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const sdf = sdfTexture(device, opts)
  const sampler = device.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
    addressModeW: 'clamp-to-edge',
  })
  const offscreen = device.createTexture({
    label: 'figure-offscreen',
    size: [width, height],
    format: 'rgba16float',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  })
  const offscreenView = offscreen.createView()

  const sceneModule = device.createShaderModule({ label: 'figure-scene', code: sceneWGSL })
  const scenePipeline = device.createRenderPipeline({
    label: 'figure-scene',
    layout: 'auto',
    vertex: { module: sceneModule, entryPoint: 'vs' },
    fragment: { module: sceneModule, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
    primitive: { topology: 'triangle-list' },
  })
  const sceneBindGroup = device.createBindGroup({
    layout: scenePipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniforms } },
      { binding: 1, resource: sdf.createView({ dimension: '3d' }) },
      { binding: 2, resource: sampler },
    ],
  })

  const compositeModule = device.createShaderModule({
    label: 'figure-composite',
    code: compositeWGSL,
  })
  const compositePipeline = device.createRenderPipeline({
    label: 'figure-composite',
    layout: 'auto',
    vertex: { module: compositeModule, entryPoint: 'vs' },
    fragment: { module: compositeModule, entryPoint: 'fs', targets: [{ format }] },
    primitive: { topology: 'triangle-list' },
  })
  const compositeBindGroup = device.createBindGroup({
    layout: compositePipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: offscreenView }],
  })

  return {
    render(target, packed) {
      if (packed.length !== PACKED_FLOATS) {
        throw new Error(`packed has ${packed.length} floats, expected ${PACKED_FLOATS}`)
      }
      device.queue.writeBuffer(uniforms, 0, packed as Float32Array<ArrayBuffer>)
      const encoder = device.createCommandEncoder({ label: 'figure-frame' })

      const scene = encoder.beginRenderPass({
        colorAttachments: [
          { view: offscreenView, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
        ],
      })
      scene.setPipeline(scenePipeline)
      scene.setBindGroup(0, sceneBindGroup)
      scene.draw(3)
      scene.end()

      const composite = encoder.beginRenderPass({
        colorAttachments: [
          { view: target, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' },
        ],
      })
      composite.setPipeline(compositePipeline)
      composite.setBindGroup(0, compositeBindGroup)
      composite.draw(3)
      composite.end()

      device.queue.submit([encoder.finish()])
    },
    destroy() {
      uniforms.destroy()
      sdf.destroy()
      offscreen.destroy()
    },
  }
}

const placeholderBlock = new Float32Array(PACKED_FLOATS)

/**
 * A packed block for the placeholder: a front camera and eight blobs that
 * drift with time. Returns the same array every call (the renderer copies it
 * to the GPU straight away).
 */
export function placeholderPacked(tSeconds: number): Float32Array {
  const v = placeholderBlock
  const set = (index: number, x: number, y: number, z: number, w: number) => {
    v[index * 4] = x
    v[index * 4 + 1] = y
    v[index * 4 + 2] = z
    v[index * 4 + 3] = w
  }
  set(0, 1, 0, 0, 0) // camera right, uc
  set(1, 0, -1, 0, 0.9) // camera dir (figure to camera), zc
  set(2, 0, 0, 1, 2.0) // camera up, ortho
  const blobs = 8
  set(3, blobs, 0, 0, 0)
  for (let i = 0; i < blobs; i++) {
    const t = tSeconds
    set(
      40 + 8 * i,
      0.35 * Math.sin(t * 1.3 + i * 0.785),
      0.2 * Math.cos(t * 0.9 + i),
      0.9 + 0.45 * Math.sin(t * 0.7 + i * 1.1),
      0.16 + 0.05 * Math.sin(t * 2 + i)
    )
  }
  return v
}
