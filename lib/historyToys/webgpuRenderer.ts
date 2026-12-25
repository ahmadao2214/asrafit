import type { CreateFigureRenderer } from '../exerciseFigure/types'
import type { Drawing, Stage } from './stage'
import { VERTEX_FLOATS, type Mesh } from './shape'

/** Offsets of one drawing's numbers in the uniform buffer have to be this far apart. */
const DRAW_STRIDE = 256
const DRAW_FLOATS = DRAW_STRIDE / 4
const SAMPLES = 4
/** The most see-through things in one frame: each marks the stencil with its own number. */
const MAX_GLASS = 255

/**
 * One step of shade, softened by a pixel, and an outline: the same mesh again, inside out and
 * grown by a few pixels. The camera has no perspective, so depth is only which is nearer.
 */
const SHADER = /* wgsl */ `
struct View {
  right: vec4f,
  up: vec4f,
  back: vec4f,
  // center x, center y, points per metre
  center: vec4f,
  outline: vec4f,
  size: vec4f,
}
struct Drawing {
  place: mat4x4f,
  flatColor: vec4f, // a > 0: unlit
  // alpha, glint, grow
  look: vec4f,
}
@group(0) @binding(0) var<uniform> view: View;
@group(1) @binding(0) var<uniform> drawing: Drawing;

struct Corner {
  @builtin(position) position: vec4f,
  @location(0) normal: vec3f,
  @location(1) color: vec3f,
}

fn toCamera(p: vec3f) -> vec3f {
  return vec3f(dot(view.right.xyz, p), dot(view.up.xyz, p), dot(view.back.xyz, p));
}
// A squashed shape's normals aren't squashed with it
fn turned(n: vec3f) -> vec3f {
  let x = drawing.place[0].xyz;
  let y = drawing.place[1].xyz;
  let z = drawing.place[2].xyz;
  return toCamera(normalize(cross(y, z) * n.x + cross(z, x) * n.y + cross(x, y) * n.z));
}

@vertex fn corner(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) outward: vec3f,
  @location(3) color: vec3f,
) -> Corner {
  let p = toCamera((drawing.place * vec4f(position, 1)).xyz);
  let grow = drawing.look.z;
  var at = (p.xy - view.center.xy) * view.center.z * 2 / view.size.xy;
  var depth = -p.z * 0.04;
  if (grow > 0) {
    at += normalize(turned(outward).xy + 1e-5) * grow * 2 / view.size.xy;
    depth += 0.0006;
  }
  var out: Corner;
  out.position = vec4f(at, depth * 0.5 + 0.5, 1);
  out.normal = turned(normal);
  out.color = color;
  return out;
}

@fragment fn paint(in: Corner) -> @location(0) vec4f {
  let n = normalize(in.normal);
  let toLight = dot(n, normalize(vec3f(-0.58, 0.77, 0.52))) * 0.5 + 0.5;
  let soft = clamp(0.48 * fwidth(toLight), 0.009, 0.048);
  let lit = 0.74 + 0.26 * smoothstep(0.545 - soft, 0.545 + soft, toLight);
  let rim = drawing.look.y * (1 - smoothstep(0.06, 0.26, n.z));
  let alpha = drawing.look.x;
  let color = select(in.color * lit + rim, drawing.flatColor.rgb, drawing.flatColor.a > 0);
  return vec4f(color * alpha, alpha);
}
`

const BLEND: GPUBlendState = {
  color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
}

interface MeshBuffers {
  vertices: GPUBuffer
  indices: GPUBuffer
  version: number
  count: number
}

/**
 * Puts a stage's list on a WebGPU canvas: every phone, and browsers that have it. It fits
 * `ExerciseFigure`, which owns the device, the canvas and the frame loop.
 */
export const createToyRenderer =
  (stage: Stage): CreateFigureRenderer<null> =>
  (device, { format, width, height }) => {
    const module = device.createShaderModule({ code: SHADER })
    const uniforms = (hasDynamicOffset: boolean) =>
      device.createBindGroupLayout({
        entries: [
          {
            binding: 0,
            visibility: 0x1 | 0x2, // vertex and fragment
            buffer: { type: 'uniform', hasDynamicOffset },
          },
        ],
      })
    const viewLayout = uniforms(false)
    const drawLayout = uniforms(true)
    const layout = device.createPipelineLayout({ bindGroupLayouts: [viewLayout, drawLayout] })
    const pipeline = (
      cullMode: GPUCullMode,
      depthWriteEnabled: boolean,
      stencil?: 'mark' | 'outside'
    ) => {
      const face: GPUStencilFaceState =
        stencil === 'mark'
          ? { compare: 'always', passOp: 'replace' }
          : stencil === 'outside'
            ? { compare: 'not-equal' }
            : {}
      return device.createRenderPipeline({
        layout,
        vertex: {
          module,
          entryPoint: 'corner',
          buffers: [
            {
              arrayStride: VERTEX_FLOATS * 4,
              attributes: [0, 1, 2, 3].map((shaderLocation) => ({
                shaderLocation,
                offset: shaderLocation * 12,
                format: 'float32x3' as const,
              })),
            },
          ],
        },
        fragment: { module, entryPoint: 'paint', targets: [{ format, blend: BLEND }] },
        primitive: { topology: 'triangle-list', frontFace: 'ccw', cullMode },
        depthStencil: {
          format: 'depth24plus-stencil8',
          depthWriteEnabled,
          depthCompare: 'less',
          stencilFront: face,
          stencilBack: face,
        },
        multisample: { count: SAMPLES },
      })
    }
    const solid = pipeline('back', true)
    const outline = pipeline('front', true)
    const glass = pipeline('back', false, 'mark')
    const glassOutline = pipeline('front', false, 'outside')

    const surface = (textureFormat: GPUTextureFormat) =>
      device.createTexture({
        size: { width, height },
        format: textureFormat,
        sampleCount: SAMPLES,
        usage: 0x10, // render attachment
      })
    const color = surface(format)
    const depth = surface('depth24plus-stencil8')

    const VERTEX = 0x20
    const INDEX = 0x10
    const UNIFORM = 0x40
    const COPY_DST = 0x8
    const viewNumbers = new Float32Array(24)
    const viewBuffer = device.createBuffer({
      size: viewNumbers.byteLength,
      usage: UNIFORM | COPY_DST,
    })
    const viewGroup = device.createBindGroup({
      layout: viewLayout,
      entries: [{ binding: 0, resource: { buffer: viewBuffer } }],
    })
    let drawNumbers = new Float32Array(0)
    let drawBuffer: GPUBuffer | null = null
    let drawGroup: GPUBindGroup | null = null
    const roomFor = (draws: number) => {
      if (drawBuffer && drawGroup && drawNumbers.length >= draws * DRAW_FLOATS) return drawGroup
      drawBuffer?.destroy()
      drawNumbers = new Float32Array(Math.ceil(draws / 64) * 64 * DRAW_FLOATS)
      drawBuffer = device.createBuffer({ size: drawNumbers.byteLength, usage: UNIFORM | COPY_DST })
      drawGroup = device.createBindGroup({
        layout: drawLayout,
        entries: [{ binding: 0, resource: { buffer: drawBuffer, size: DRAW_STRIDE } }],
      })
      return drawGroup
    }

    const meshes = new Map<Mesh, MeshBuffers>()
    /** The buffer, or a new one if the numbers no longer fit. */
    const upload = (
      buffer: GPUBuffer | undefined,
      data: Float32Array | Uint32Array,
      usage: number
    ) => {
      let target = buffer
      if (!target || target.size < data.byteLength) {
        target?.destroy()
        target = device.createBuffer({
          size: Math.max(16, data.byteLength),
          usage: usage | COPY_DST,
        })
      }
      if (!data.byteLength) return target
      device.queue.writeBuffer(
        target,
        0,
        data.buffer as ArrayBuffer,
        data.byteOffset,
        data.byteLength
      )
      return target
    }
    const buffersOf = (mesh: Mesh): MeshBuffers => {
      const kept = meshes.get(mesh)
      if (kept?.version === mesh.version) return kept
      const buffers = {
        vertices: upload(kept?.vertices, mesh.vertices, VERTEX),
        indices: upload(kept?.indices, mesh.indices, INDEX),
        version: mesh.version,
        count: mesh.indices.length,
      }
      meshes.set(mesh, buffers)
      return buffers
    }

    const write = (slot: number, drawing: Drawing, grow: number) => {
      const k = slot * DRAW_FLOATS
      const flat = grow ? stage.lines.outline : drawing.flat
      drawNumbers.set(drawing.move, k)
      drawNumbers[k + 16] = flat ? flat[0] : 0
      drawNumbers[k + 17] = flat ? flat[1] : 0
      drawNumbers[k + 18] = flat ? flat[2] : 0
      drawNumbers[k + 19] = flat ? 1 : 0
      drawNumbers[k + 20] = grow ? 1 : drawing.alpha
      drawNumbers[k + 21] = drawing.glint
      drawNumbers[k + 22] = grow
    }

    return {
      render(target) {
        const { drawings } = stage
        const group = roomFor(Math.max(1, drawings.length * 2))
        stage.view.forEach((row, i) => viewNumbers.set(row, i * 4))
        viewNumbers.set([...stage.center, stage.pointsPerMetre], 12)
        viewNumbers.set([stage.width, stage.height], 20)
        device.queue.writeBuffer(viewBuffer, 0, viewNumbers)
        drawings.forEach((drawing, i) => {
          write(i * 2, drawing, 0)
          if (drawing.edge) write(i * 2 + 1, drawing, drawing.edge)
        })
        if (drawBuffer)
          device.queue.writeBuffer(drawBuffer, 0, drawNumbers, 0, drawings.length * 2 * DRAW_FLOATS)

        const encoder = device.createCommandEncoder()
        const pass = encoder.beginRenderPass({
          colorAttachments: [
            {
              view: color.createView(),
              resolveTarget: target,
              clearValue: { r: 0, g: 0, b: 0, a: 0 },
              loadOp: 'clear',
              storeOp: 'discard',
            },
          ],
          depthStencilAttachment: {
            view: depth.createView(),
            depthClearValue: 1,
            depthLoadOp: 'clear',
            depthStoreOp: 'discard',
            stencilClearValue: 0,
            stencilLoadOp: 'clear',
            stencilStoreOp: 'discard',
          },
        })
        pass.setBindGroup(0, viewGroup)
        let glasses = 0
        drawings.forEach((drawing, i) => {
          const { vertices, indices, count } = buffersOf(drawing.mesh)
          if (!count) return
          pass.setVertexBuffer(0, vertices)
          pass.setIndexBuffer(indices, 'uint32')
          if (drawing.glass) pass.setStencilReference((glasses++ % MAX_GLASS) + 1)
          pass.setPipeline(drawing.glass ? glass : solid)
          pass.setBindGroup(1, group, [i * 2 * DRAW_STRIDE])
          pass.drawIndexed(count)
          if (!drawing.edge) return
          pass.setPipeline(drawing.glass ? glassOutline : outline)
          pass.setBindGroup(1, group, [(i * 2 + 1) * DRAW_STRIDE])
          pass.drawIndexed(count)
        })
        pass.end()
        device.queue.submit([encoder.finish()])
      },
      setPalette() {
        // The colours are in the stage's list
      },
      destroy() {
        for (const { vertices, indices } of meshes.values()) {
          vertices.destroy()
          indices.destroy()
        }
        meshes.clear()
        for (const resource of [color, depth, viewBuffer, drawBuffer]) resource?.destroy()
      },
    }
  }
