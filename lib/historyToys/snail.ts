import { CREAM, EMBER } from './colors'
import { outlineByNormals, Shape, type Mesh } from './shape'
import {
  PI,
  add,
  chain,
  cross,
  ease,
  identity,
  lengthOf,
  lerp,
  multiply,
  rotateY,
  sub,
  translate,
  unit,
  type Mat4,
  type Vec3,
} from './space'
import type { Stage } from './stage'
import type { ToyHost } from './toy'

/** The snail of the track scenes, which each put it on top of something else. */

/** Its shell's radius, when it is shut in it and rolls. */
export const SHELL = 0.155

/** Where the snail is and what it is doing. */
export interface SnailPose {
  /** Under its foot, or the middle of the shell when it rolls. */
  at: Vec3
  /** Which way it faces, and which way its shell sticks out. */
  facing: Vec3
  up: Vec3
  /** Shut in its shell and loose, turned this far. */
  loose: boolean
  spin: number
  /** 1 is out, 0 is inside its shell. */
  out: number
  /** Moves it with what it sits on. */
  move?: Mat4
}

export const makeSnail = (stage: Stage, host: ToyHost) => {
  // a shell is a tube that winds in on itself and gets thinner
  const turns = 2.4
  const n = 90
  const Shell = new Shape()
    .tube(
      Array.from({ length: n }, (_, i): Vec3 => {
        const t = i / (n - 1)
        const a = -1.0 + t * turns * PI * 2
        const r = 0.103 * Math.exp(-t * 1.75)
        return [Math.cos(a) * r, -0.05 * t, Math.sin(a) * r]
      }),
      (i) => 0.056 * Math.exp(-(i / (n - 1)) * 1.6),
      (i) => (i % 9 > 6 && i < 60 ? CREAM : EMBER),
      false,
      14
    )
    .mesh()
  let body: Mesh | undefined
  let trail: Mesh | undefined
  return {
    /** The shiny line it leaves behind it. */
    slime(points: Vec3[], move?: Mat4) {
      trail = outlineByNormals(new Shape().tube(points, 0.011, CREAM, false, 6)).mesh(trail)
      stage.draw(trail, move, { flat: [0.78, 0.86, 0.95], edge: 0, alpha: 0.8 })
    },
    draw({ at, facing: x, up, loose, spin, out, move = identity() }: SnailPose) {
      const y = unit(cross(up, x))
      const z = cross(x, y)
      const base = loose ? sub(at, [0, 0, SHELL]) : at
      const F: Mat4 = [...x, 0, ...y, 0, ...z, 0, ...base, 1]
      const M = loose ? F : multiply(move, F)
      const k = ease(out)
      const wob = loose ? 0 : Math.sin(host.idle() / 620) * 0.012
      const spine: Vec3[] = [
        [-0.215, 0, 0.012],
        [-0.15, 0, 0.022],
        [-0.06, 0, 0.034],
        [0.04, 0, 0.038],
        [0.12, 0, 0.042],
        [0.175 + wob, 0, 0.072],
        [0.205 + wob, 0, 0.125],
        [0.225 + wob, 0, 0.17],
        [0.236 + wob, 0, 0.186],
      ]
      const rad = [0.006, 0.02, 0.034, 0.04, 0.041, 0.038, 0.036, 0.034, 0.014]
      const C: Vec3 = [0, 0, 0.11]
      if (k > 0.03) {
        const g = new Shape()
        g.tube(
          spine.map((q) => lerp(C, q, k)),
          (i) => rad[i] * (0.3 + 0.7 * k),
          CREAM,
          false,
          12
        )
        for (const s of [-1, 1]) {
          const a = spine[7]
          const sway = host.calm ? 0 : Math.sin(host.idle() / 480 + s) * 0.012
          const e = add(a, [0.05 + sway, s * 0.045, 0.125 * k])
          g.tube(
            [a, lerp(a, e, 0.5), e].map((q) => lerp(C, q, k)),
            0.0085,
            CREAM,
            false,
            7
          ).ball(0.0165 * k, CREAM, translate(...lerp(C, e, k)))
        }
        body = outlineByNormals(g).mesh(body)
        stage.draw(body, M)
      }
      stage.draw(Shell, chain(M, translate(-0.015, 0, loose ? SHELL : 0.165), rotateY(spin)))
    },
  }
}

/** Where something is after it has gone `share` of the way along a path, and which leg it is on. */
export const alongPath = (path: Vec3[], share: number) => {
  const legs = path.slice(1).map((b, i) => lengthOf(sub(b, path[i])))
  let left = share * legs.reduce((a, b) => a + b)
  let leg = 0
  while (leg < legs.length - 1 && left > legs[leg]) left -= legs[leg++]
  return {
    at: lerp(path[leg], path[leg + 1], left / legs[leg]),
    way: unit(sub(path[leg + 1], path[leg])),
    leg,
  }
}
