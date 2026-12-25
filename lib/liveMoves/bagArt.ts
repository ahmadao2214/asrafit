/** A paper grocery bag, what sticks out of it, and its handles. A bag's rim is at z 0. */
import { Mesh } from './mesh'
import { MATERIAL } from './paint'
import { add, mul, sub, unit, cross, dot, type Vec3 } from './space'

export type Item = 'baguette' | 'baguettes' | 'greens' | 'carton' | 'orange'

/** Metres. `sewn` is how far under the rim the handles start. */
export const BAG = { wide: 0.25, deep: 0.115, high: 0.285, sewn: 0.03 } as const

type Place = (p: Vec3) => Vec3
/** Stands a thing at `at`, leaning along `lean`, with its x towards `side`. */
function standing(at: Vec3, lean: Vec3, side: Vec3 = [1, 0, 0]): Place {
  const z = unit(lean)
  const x = unit(sub(side, mul(z, dot(side, z))))
  const y = cross(z, x)
  return (p) => add(at, add(add(mul(x, p[0]), mul(y, p[1])), mul(z, p[2])))
}

function baguette(mesh: Mesh, long: number, put: Place) {
  const bow = (z: number) => 0.05 * Math.sin((Math.PI * z) / long) - 0.02
  const path = Array.from({ length: 13 }, (_, k) => (long * k) / 12)
  mesh.tube(
    path.map((z) => put([bow(z), 0, z])),
    (u) => 0.036 * Math.sqrt(Math.max(0.05, 1 - Math.abs(2 * u - 1) ** 4.5)),
    MATERIAL.crust,
    12
  )
  // The baker's cuts, on both faces
  for (const face of [1, -1]) {
    for (let k = 0; k < 4; k++) {
      const z = long * (0.4 + 0.15 * k)
      const x = bow(z)
      const y = face * 0.037
      mesh.poly(
        [
          put([x - 0.024, y * 0.8, z - 0.03]),
          put([x - 0.008, y, z - 0.012]),
          put([x + 0.024, y * 0.8, z + 0.03]),
          put([x + 0.008, y, z + 0.004]),
        ],
        MATERIAL.score
      )
    }
  }
}

/** Which way each leaf goes, how far back it leans, and how long it is. */
const LEAVES = [
  [-0.95, 0.1, 0.26],
  [-0.5, -0.5, 0.33],
  [-0.05, 0.35, 0.37],
  [0.4, -0.35, 0.34],
  [0.9, 0.2, 0.27],
  [0.2, 0.8, 0.28],
] as const

/** How deep a leaf's fold is, metres. */
const CREASE = 0.016

function greens(mesh: Mesh, put: Place) {
  const stalk: Vec3[] = [
    [0, 0, 0],
    [0, 0, 0.12],
    [0, 0, 0.2],
  ]
  mesh.tube(stalk.map(put), (u) => 0.028 + 0.012 * u, MATERIAL.stalk, 10)
  LEAVES.forEach(([angle, back, long], k) => {
    const side = unit([Math.cos(angle), 0.3 * back, -Math.sin(angle) * 0.3])
    const edges = Array.from({ length: 7 }, (_, j) => {
      const u = j / 6
      const middle: Vec3 = [
        Math.sin(angle) * long * 0.75 * u * (0.5 + 0.7 * u),
        back * 0.11 * u * u,
        0.15 + long * u * (1 - 0.42 * Math.abs(angle) * u),
      ]
      const wide = Math.sin(Math.PI * (0.28 + 0.7 * u))
      const half = mul(side, 0.03 * wide)
      // Folded along its middle, so it is never seen as a line
      const fold = add(middle, [0, CREASE * wide * (k % 2 ? 1 : -1), 0])
      return [put(sub(middle, half)), put(fold), put(add(middle, half))]
    })
    for (let j = 1; j < 7; j++) {
      for (const half of [0, 1]) {
        const [from, to] = [edges[j - 1], edges[j]]
        mesh.poly(
          [from[half], from[half + 1], to[half + 1], to[half]],
          k % 2 ? MATERIAL.leafDark : MATERIAL.leaf
        )
      }
    }
  })
}

function carton(mesh: Mesh, put: Place) {
  const w = 0.044
  const block = (half: number, low: number, high: number, material: number) => {
    const ring = (z: number): Vec3[] => [
      put([-half, -half, z]),
      put([half, -half, z]),
      put([half, half, z]),
      put([-half, half, z]),
    ]
    const [from, to] = [ring(low), ring(high)]
    for (let k = 0; k < 4; k++) {
      const next = (k + 1) % 4
      mesh.poly([from[k], from[next], to[next], to[k]], material)
    }
  }
  block(w, 0, 0.2, MATERIAL.milk)
  block(w + 0.0015, 0.06, 0.12, MATERIAL.blue)
  for (const s of [1, -1]) {
    // The roof, and its two blue ends
    mesh.poly(
      [put([-w, s * w, 0.2]), put([w, s * w, 0.2]), put([w, 0, 0.25]), put([-w, 0, 0.25])],
      MATERIAL.milk
    )
    mesh.poly([put([s * w, -w, 0.2]), put([s * w, w, 0.2]), put([s * w, 0, 0.25])], MATERIAL.blue)
    mesh.poly(
      [
        put([-w, s * 0.004, 0.248]),
        put([w, s * 0.004, 0.248]),
        put([w, 0, 0.276]),
        put([-w, 0, 0.276]),
      ],
      MATERIAL.milk
    )
  }
}

function ball(mesh: Mesh, [x, y, z]: Vec3, radius: number, material: number) {
  const around = 14
  const rings = Array.from({ length: 9 }, (_, k) => {
    const t = (Math.PI * (k + 0.02)) / 8.04
    return Array.from({ length: around }, (_, j): Vec3 => {
      const a = (2 * Math.PI * j) / around
      const r = radius * Math.sin(t)
      return [x + r * Math.cos(a), y + r * Math.sin(a), z - radius * Math.cos(t)]
    })
  })
  mesh.loft(rings, material)
}

function paper(mesh: Mesh) {
  const { wide, deep, high } = BAG
  const [w, d] = [wide / 2, deep / 2]
  /** It narrows this much to its foot. */
  const foot = 0.93
  const teeth = 18
  for (const s of [1, -1]) {
    const rim = Array.from({ length: teeth + 1 }, (_, k): Vec3 => [
      w - (wide * k) / teeth,
      s * d,
      k % 2 ? -0.009 : 0.003,
    ])
    mesh.poly(
      [[-w * foot, s * d * foot, -high], [w * foot, s * d * foot, -high], ...rim],
      MATERIAL.kraft
    )
    // The side folds in along its middle
    for (const q of [1, -1]) {
      mesh.poly(
        [
          [s * w * foot, q * d * foot, -high],
          [s * w * foot, 0, -high],
          [s * (w - 0.012), 0, -0.004],
          [s * w, q * d, -0.004],
        ],
        q > 0 ? MATERIAL.kraft : MATERIAL.kraftDark
      )
    }
    // A folded band where the handles are glued on
    const y = s * (d + 0.0015)
    mesh.poly(
      [
        [-0.058, y, -0.05],
        [0.058, y, -0.05],
        [0.058, y, -0.014],
        [-0.058, y, -0.014],
      ],
      MATERIAL.kraftDark
    )
  }
  const floor = (x: number, y: number, z: number, material: number) =>
    mesh.poly(
      [
        [-x, -y, z],
        [x, -y, z],
        [x, y, z],
        [-x, y, z],
      ],
      material
    )
  floor(w * foot, d * foot, -high, MATERIAL.kraftDark)
  floor(w * 0.88, d * 0.93, -0.03, MATERIAL.dark)
}

/** Where the first and the second thing stand in a bag. */
const SPOTS = [
  [-0.0375, 0],
  [0.0425, 0.00345],
] as const

export function bagMesh(items: readonly Item[]): Mesh {
  const mesh = new Mesh()
  paper(mesh)
  items.forEach((item, k) => {
    const [x, y] = SPOTS[k]
    const lean = Math.sign(x)
    if (item === 'baguette') baguette(mesh, 0.5, standing([x, y, -0.24], [lean * 0.12, 0.03, 1]))
    if (item === 'baguettes') {
      baguette(mesh, 0.52, standing([x, y + 0.009, -0.24], [-0.12, 0.015, 1]))
      baguette(mesh, 0.47, standing([x + 0.03, y - 0.016, -0.22], [0.1, -0.015, 1]))
    }
    if (item === 'greens') greens(mesh, standing([x, y, -0.15], [lean * 0.1, 0, 1]))
    if (item === 'carton') carton(mesh, standing([x, y, -0.215], [0.05, 0, 1], [1, 0.08, 0]))
    if (item === 'orange') {
      for (const q of [-1, 0, 1])
        ball(mesh, [x * 0.6 + q * 0.05, y + 0.012 * q, q ? -0.008 : 0.012], 0.04, MATERIAL.orange)
    }
  })
  return mesh
}

/**
 * Both handles, from where they are sewn on at z 0 to the hand at z 1: the bone they hang on
 * stretches them to where the hand is. `drop` is how far under it the bag's rim hangs.
 */
export function strapMesh(overArm: boolean, drop: number): Mesh {
  const mesh = new Mesh()
  const tall = drop + BAG.sewn
  for (const side of [1, -1]) {
    const sewn = (x: number): Vec3 => [x, (side * BAG.deep) / 2, 0]
    const top = overArm
      ? Array.from({ length: 7 }, (_, k): Vec3 => {
          const a = Math.PI * (0.5 - k / 6)
          return [0.043 * Math.sin(a), side * 0.007, tall + 0.043 * Math.cos(a)]
        })
      : [0.05, 0.042, 0, -0.042, -0.05].map((x): Vec3 => [
          x,
          0,
          tall - (Math.abs(x) > 0.045 ? 0.012 : 0),
        ])
    mesh.tube([sewn(0.05), ...top, sewn(-0.05)], 0.0048, MATERIAL.kraftDark, 6)
  }
  for (let at = 2; at < mesh.v.length; at += 8) mesh.v[at] /= tall
  return mesh
}
