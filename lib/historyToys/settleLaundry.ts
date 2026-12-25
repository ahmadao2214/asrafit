import type { Cloth } from './cloth'

/** Lets cloths fall into place, and says where every point ends up. Slow: for baking and tests. */
export function settledLaundry<Name extends string>(laundry: Record<Name, Cloth>) {
  const settled = {} as Record<Name, Float32Array>
  for (const name in laundry) {
    for (let i = 0; i < 260; i++) laundry[name].step(1 / 120, 0)
    settled[name] = laundry[name].points
  }
  return settled
}
