/** The sofa in pieces: a seat, its cushion and an arm. It runs along y, and people face -x on it. */
import { Mesh } from './mesh'
import { MATERIAL } from './paint'
import type { Vec3 } from './space'

/** How long a seat is and how thick an arm, in metres. */
export const SEAT = 0.3
export const ARM = 0.085
/** From the bottom of the frame to the top of a cushion, and the legs under it. */
export const CUSHION_TOP = 0.31
export const LEGS = 0.09
/** Half as thick as a cushion is. */
export const CUSHION_HALF = 0.066

/** Three sofas' worth of cloth: seats that were added later never quite match. */
const CLOTH = [
  { back: MATERIAL.couch, cushion: MATERIAL.cushion },
  { back: MATERIAL.rust, cushion: MATERIAL.ember },
  { back: MATERIAL.cream, cushion: MATERIAL.paper },
]

export const seatMesh = (cloth: number) =>
  new Mesh()
    .box([0, 0, 0.09], [0.35, SEAT / 2 + 0.003, 0.09], MATERIAL.couchDark, 0.006)
    .box([0.27, 0, 0.4], [0.085, SEAT / 2 + 0.003, 0.33], CLOTH[cloth].back, 0.03)

export const cushionMesh = (cloth: number) =>
  new Mesh().box(
    [-0.09, 0, 0],
    [0.275, SEAT / 2 - 0.008, CUSHION_HALF],
    CLOTH[cloth].cushion,
    0.035
  )

export function armMesh(): Mesh {
  const along = (x: number): Vec3 => [x, 0, 0.485]
  const mesh = new Mesh()
    .box([-0.01, 0, 0.24], [0.375, ARM, 0.24], MATERIAL.couch, 0.02)
    .tube([along(-0.4), along(0.36)], 0.105, MATERIAL.couch, 16)
    .tube([along(-0.404), along(-0.4)], 0.06, MATERIAL.couchDark, 14)
  for (const x of [-0.31, 0.3]) {
    mesh.tube(
      [
        [x, 0, 0.01],
        [x, 0, -LEGS],
      ],
      (u) => 0.032 - 0.01 * u,
      MATERIAL.cocoa
    )
  }
  return mesh
}
