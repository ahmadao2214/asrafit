import type { Stage } from './stage'
import { VERTEX_FLOATS, type Mesh } from './shape'

/** The shading of `webgpuRenderer`, for browsers without WebGPU. Change both together. */
const VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 outward;
layout(location = 3) in vec3 color;
uniform mat4 move;
uniform mat3 toCamera;
uniform vec3 center; // x, y, points per metre
uniform vec2 size;
uniform float grow;
out vec3 facing;
out vec3 paint;
vec3 turned(vec3 n) {
  mat3 m = mat3(move);
  return toCamera * normalize(cross(m[1], m[2]) * n.x + cross(m[2], m[0]) * n.y + cross(m[0], m[1]) * n.z);
}
void main() {
  vec3 p = toCamera * (move * vec4(position, 1.)).xyz;
  vec2 at = (p.xy - center.xy) * center.z * 2. / size;
  float depth = -p.z * .04;
  if (grow > 0.) {
    at += normalize(turned(outward).xy + 1e-5) * grow * 2. / size;
    depth += .0006;
  }
  gl_Position = vec4(at, depth, 1.);
  facing = turned(normal);
  paint = color;
}`
const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec3 facing;
in vec3 paint;
uniform vec4 flatColor; // a > 0: unlit
uniform float alpha;
uniform float glint;
out vec4 pixel;
void main() {
  vec3 n = normalize(facing);
  float toLight = dot(n, normalize(vec3(-.58, .77, .52))) * .5 + .5;
  float soft = clamp(.48 * fwidth(toLight), .009, .048);
  float lit = .74 + .26 * smoothstep(.545 - soft, .545 + soft, toLight);
  float rim = glint * (1. - smoothstep(.06, .26, n.z));
  vec3 color = flatColor.a > 0. ? flatColor.rgb : paint * lit + rim;
  pixel = vec4(color * alpha, alpha);
}`

interface MeshBuffers {
  corners: WebGLVertexArrayObject
  vertices: WebGLBuffer
  indices: WebGLBuffer
  version: number
}

export interface WebglRenderer {
  render(): void
  destroy(): void
}

/** Puts a stage's list on a WebGL2 canvas. Null in a browser that has no WebGL2 either. */
export function createWebglRenderer(canvas: HTMLCanvasElement, stage: Stage): WebglRenderer | null {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, stencil: true })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const at = {
    move: uniform('move'),
    toCamera: uniform('toCamera'),
    center: uniform('center'),
    size: uniform('size'),
    grow: uniform('grow'),
    flatColor: uniform('flatColor'),
    alpha: uniform('alpha'),
    glint: uniform('glint'),
  }

  const meshes = new Map<Mesh, MeshBuffers>()
  const bind = (mesh: Mesh) => {
    let kept = meshes.get(mesh)
    if (!kept) {
      kept = {
        corners: gl.createVertexArray(),
        vertices: gl.createBuffer(),
        indices: gl.createBuffer(),
        version: -1,
      }
      meshes.set(mesh, kept)
      gl.bindVertexArray(kept.corners)
      gl.bindBuffer(gl.ARRAY_BUFFER, kept.vertices)
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(i)
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, VERTEX_FLOATS * 4, i * 12)
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, kept.indices)
    }
    gl.bindVertexArray(kept.corners)
    if (kept.version === mesh.version) return
    gl.bindBuffer(gl.ARRAY_BUFFER, kept.vertices)
    gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.DYNAMIC_DRAW)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.DYNAMIC_DRAW)
    kept.version = mesh.version
  }

  return {
    render() {
      gl.useProgram(program)
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.depthMask(true)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT)
      gl.enable(gl.DEPTH_TEST)
      gl.enable(gl.CULL_FACE)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE)
      gl.uniformMatrix3fv(at.toCamera, true, stage.view.flat())
      gl.uniform3f(at.center, ...stage.center, stage.pointsPerMetre)
      gl.uniform2f(at.size, stage.width, stage.height)
      let glasses = 0
      for (const { mesh, move, flat, alpha, glint, edge, glass } of stage.drawings) {
        if (!mesh.indices.length) continue
        bind(mesh)
        // Something see-through marks the stencil with its own number, and is outlined outside it
        if (glass) {
          glasses = (glasses % 255) + 1
          gl.enable(gl.STENCIL_TEST)
          gl.stencilFunc(gl.ALWAYS, glasses, 255)
        } else gl.disable(gl.STENCIL_TEST)
        gl.depthMask(!glass)
        gl.uniformMatrix4fv(at.move, false, move)
        gl.uniform4f(at.flatColor, ...(flat ?? ([0, 0, 0] as const)), flat ? 1 : 0)
        gl.uniform1f(at.alpha, alpha)
        gl.uniform1f(at.glint, glint)
        gl.uniform1f(at.grow, 0)
        gl.cullFace(gl.BACK)
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0)
        if (!edge) continue
        if (glass) gl.stencilFunc(gl.NOTEQUAL, glasses, 255)
        gl.uniform4f(at.flatColor, ...stage.lines.outline, 1)
        gl.uniform1f(at.alpha, 1)
        gl.uniform1f(at.grow, edge)
        gl.cullFace(gl.FRONT)
        gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_INT, 0)
      }
    },
    destroy() {
      for (const { corners, vertices, indices } of meshes.values()) {
        gl.deleteVertexArray(corners)
        gl.deleteBuffer(vertices)
        gl.deleteBuffer(indices)
      }
      meshes.clear()
      gl.deleteProgram(program)
    },
  }
}
