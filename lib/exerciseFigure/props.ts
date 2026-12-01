import { base64ToBytes } from './motion'
import type { FigureRendererOptions, PropKind } from './types'

type PropSdf = NonNullable<FigureRendererOptions['propSdf']>

const cache: Partial<Record<string, PropSdf>> = {}

/**
 * The prop's signed-distance grid for the renderer, or undefined when the exercise has no
 * prop or one that needs no grid (the barbell is drawn from a formula). Decoded once and kept.
 */
export function loadPropSdf(kind: PropKind): PropSdf | undefined {
  if (kind !== 'kettlebell') return undefined
  let sdf = cache[kind]
  if (!sdf) {
    // required here, not imported: the grid is 55 KB of base64 that only a figure screen needs
    const grid =
      require('../../assets/exercise-figure/kettlebell.sdf.ts') as typeof import('../../assets/exercise-figure/kettlebell.sdf')
    sdf = {
      data: base64ToBytes(grid.base64),
      shape: grid.shape,
      voxelM: grid.voxelM,
      ijk0: grid.ijk0,
    }
    cache[kind] = sdf
  }
  return sdf
}
