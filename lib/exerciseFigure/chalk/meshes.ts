import { body, bell } from '../../../assets/exercise-figure/chalkMeshes'
import { base64ToBytes } from '../motion'
import type { ClipConsts } from '../types'
import { BONE_PROP2, equipment } from './apparatus'
import { VERTEX_BYTES, type MeshBuffers } from './sculpt'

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

let athlete: MeshBuffers | undefined
let primary: MeshBuffers | undefined
let secondary: MeshBuffers | undefined

export function meshesForClip(clip: ClipConsts) {
  const meshes = [(athlete ??= unpack(body))]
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
