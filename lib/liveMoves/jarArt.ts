/** The jar of pickles, its lid and one pickle, each one across and one tall. */
import { Mesh } from './mesh'
import { MATERIAL } from './paint'
import type { Vec3 } from './space'

const TURN = Math.PI * 2
const AROUND = 28

const at = (radius: number, angle: number, z: number): Vec3 => [
  radius * Math.cos(angle),
  radius * Math.sin(angle),
  z,
]
const ring = (radius: number, z: number, notch = 1): Vec3[] =>
  Array.from({ length: AROUND }, (_, k) =>
    at(k % 2 ? radius : radius * notch, (TURN * k) / AROUND, z)
  )

/** How thick a pickle is along its length. */
const thick = (ends: number, near: number, middle: number) => (u: number) =>
  [ends, near, middle, near, ends][Math.round(u * 4)]

export function jarMesh(): Mesh {
  const mesh = new Mesh()
  mesh.loft(
    [
      ring(0.4, 0),
      ring(0.47, 0.012),
      ring(0.5, 0.06),
      ring(0.5, 0.76),
      ring(0.47, 0.84),
      ring(0.42, 0.88),
      ring(0.42, 0.97),
    ],
    MATERIAL.brine
  )
  // Pickles against the glass, in two rows
  for (let k = 0; k < 9; k++) {
    for (const [low, high, shift] of [
      [0.07, 0.36, 0],
      [0.42, 0.74, 0.5],
    ]) {
      const lean = (radius: number, z: number) =>
        at(radius, ((k + shift) * TURN) / 9 + 0.12 * (z - low), z)
      mesh.tube(
        [
          lean(0.42, low),
          lean(0.432, low + 0.04),
          lean(0.44, (low + high) / 2),
          lean(0.432, high - 0.04),
          lean(0.42, high),
        ],
        thick(0.03, 0.08, 0.1),
        k % 2 ? MATERIAL.pickle : MATERIAL.pickleDark
      )
    }
  }
  // A paper label with one stripe
  const band = (radius: number, low: number, high: number, material: number) => {
    const from = -Math.PI * 0.8
    const pieces = 10
    for (let k = 0; k < pieces; k++) {
      const [a, b] = [k, k + 1].map((q) => from + (Math.PI * 0.6 * q) / pieces)
      mesh.poly(
        [at(radius, a, low), at(radius, b, low), at(radius, b, high), at(radius, a, high)],
        material
      )
    }
  }
  band(0.556, 0.22, 0.6, MATERIAL.paper)
  band(0.562, 0.38, 0.44, MATERIAL.ember)
  return mesh
}

export function lidMesh(): Mesh {
  const mesh = new Mesh().loft(
    [ring(0.47, 0, 0.985), ring(0.48, 0.05, 0.985), ring(0.48, 0.85, 0.985), ring(0.45, 1, 0.985)],
    MATERIAL.ember
  )
  // A stripe over the top and down the sides, so every bit it turns can be seen
  const wide = 0.26
  for (const a of [-0.13, Math.PI - 0.13]) {
    const b = a + wide
    mesh.poly(
      [at(0.1, a, 1.03), at(0.1, b, 1.03), at(0.452, b, 1.03), at(0.452, a, 1.03)],
      MATERIAL.paper
    )
    mesh.poly(
      [at(0.492, a, 0.1), at(0.492, b, 0.1), at(0.492, b, 0.86), at(0.492, a, 0.86)],
      MATERIAL.paper
    )
  }
  return mesh
}

export function pickleMesh(): Mesh {
  return new Mesh().tube(
    [
      [-0.05, 0, -0.008],
      [-0.036, 0, 0],
      [0, 0, 0.008],
      [0.036, 0, 0],
      [0.05, 0, -0.008],
    ],
    thick(0.005, 0.016, 0.019),
    MATERIAL.pickle,
    9
  )
}
