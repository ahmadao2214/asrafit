/**
 * Stands in for the renderer's `./meshes` while the stills are drawn (build.ts): the figure's
 * renderer draws the piece it is given in place of an athlete.
 */
import type { Geometry, MeshBuffers } from '../../lib/exerciseFigure/chalk/sculpt'

let piece: MeshBuffers | undefined
export function show(model: Geometry) {
  piece = model.buffers()
}

export function meshesForClip(): MeshBuffers[] {
  if (!piece) throw new Error('Nothing to draw')
  return [piece]
}
export function swappedMeshes(): never {
  throw new Error('A still has nothing to swap')
}
