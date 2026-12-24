import { body, bell } from '../../../assets/exercise-figure/chalkMeshes'
import { femaleBody } from '../../../assets/exercise-figure/femaleBody'
import type { Athlete } from '../athlete'
import { base64ToBytes } from '../motion'
import type { ClipConsts } from '../types'
import { BONE_PROP2, equipment } from './apparatus'
import { VERTEX_BYTES, VERTEX_FLOATS, type MeshBuffers } from './sculpt'
import { TAIL_VERTS, tailIndices, tailVertices } from './tail'

// The sculpt and surface nets are expensive on a phone. Decode their packed GPU
// buffers once, on demand, and share immutable views across canvas instances.
function unpack({ data, vertexBytes }: typeof body): MeshBuffers {
  const decoder = Uint8Array as typeof Uint8Array & { fromBase64?: (s: string) => Uint8Array }
  const bytes = decoder.fromBase64?.(data) ?? base64ToBytes(data)
  return {
    v: new Float32Array(bytes.buffer, bytes.byteOffset, vertexBytes / 4),
    i: new Uint16Array(
      bytes.buffer,
      bytes.byteOffset + vertexBytes,
      (bytes.byteLength - vertexBytes) / 2
    ),
  }
}

let standard: MeshBuffers | undefined
let female: MeshBuffers | undefined
let primary: MeshBuffers | undefined
let secondary: MeshBuffers | undefined

/**
 * The female athlete: the standard body with her baked positions and normals (weights, part ids
 * and triangles shared), then the ponytail's vertices and triangles in the same buffers, so
 * the tail shares the body's depth and outlines.
 */
function femaleMesh(base: MeshBuffers): MeshBuffers {
  const decoder = Uint8Array as typeof Uint8Array & { fromBase64?: (s: string) => Uint8Array }
  const raw = decoder.fromBase64?.(femaleBody.data) ?? base64ToBytes(femaleBody.data)
  const shape = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength))
  const n = base.v.length / VERTEX_FLOATS
  if (shape.length !== n * 6) throw new Error('Female body does not match the standard body')
  const v = new Float32Array((n + TAIL_VERTS) * VERTEX_FLOATS)
  v.set(base.v)
  for (let k = 0; k < n; k++) {
    const o = k * VERTEX_FLOATS
    v.set(shape.subarray(k * 6, k * 6 + 3), o)
    v.set(shape.subarray(k * 6 + 3, k * 6 + 6), o + 4)
  }
  v.set(tailVertices(), n * VERTEX_FLOATS)
  const i = new Uint16Array(base.i.length + tailIndices(0).length)
  i.set(base.i)
  i.set(tailIndices(n), base.i.length)
  return { v, i }
}

export function meshesForClip(clip: ClipConsts, athlete: Athlete = 'standard') {
  standard ??= unpack(body)
  // A held piece that is swapped comes from `swappedMeshes`.
  if (clip.opens) clip = { ...clip, prop: null }
  const meshes = [athlete === 'female' ? (female ??= femaleMesh(standard)) : standard]
  if (clip.prop === 'kettlebell' && !clip.env && (!clip.prop2 || clip.prop2 === 'kettlebell')) {
    const first = (primary ??= unpack(bell))
    meshes.push(first)
    if (clip.prop2) {
      if (!secondary) {
        const v = first.v.slice()
        const bytes = new Uint8Array(v.buffer)
        for (let offset = 32; offset < bytes.length; offset += VERTEX_BYTES)
          bytes[offset] = bytes[offset + 1] = BONE_PROP2
        secondary = { v, i: first.i }
      }
      meshes.push(secondary)
    }
  } else if (clip.prop || clip.env || clip.prop2) {
    meshes.push(equipment(clip).buffers())
  }
  return meshes
}

/** The two held pieces of a sequence that swaps them, which share a bone: only one is drawn. */
export function swappedMeshes(clip: ClipConsts) {
  return {
    opening: (primary ??= unpack(bell)),
    own: equipment({ ...clip, prop2: null, env: null }).buffers(),
  }
}
