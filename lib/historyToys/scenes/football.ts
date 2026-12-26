import { NAVY, INK, IRON, STEEL, EMBER, CREAM, BLUE, SKY, SOIL } from '../colors'
import {
  PI,
  add,
  mul,
  clamp,
  mix,
  ease,
  lerp,
  translate,
  scale,
  rotateX,
  rotateY,
  rotateZ,
  shear,
  multiply,
  chain,
  type Vec3,
} from '../space'
import { Shape } from '../shape'
import { springTo, dice, type Spring, type Bit } from '../motion'
import { smoothCurve } from '../curves'
import { sheet, floorLine } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Football: a plant grows in the helmet. Pull it out and it moves to the floor, and the helmet turns the right way up. */
export function football(stage: Stage, host: ToyHost): Toy {
  const A: Vec3 = [0.37, 0.3, 0.33]
  const shell = new Shape()
  const stripe = new Shape()
  const edge = (a: number) => {
    a = Math.abs(a)
    return a < 0.95
      ? mix(1.22, 2.3, ease((a - 0.72) / 0.23))
      : mix(2.3, 2.02, ease((a - 1.3) / 0.8))
  }
  const on = (a: number, t: number, k = 1): Vec3 => [
    A[0] * k * Math.sin(t) * Math.cos(a),
    A[1] * k * Math.sin(t) * Math.sin(a),
    A[2] * k * Math.cos(t),
  ] // most of its columns sit where the face opening turns down to the jaw, so no triangle there is stretched
  const col = (k: number) =>
    k < 0.16
      ? (k / 0.16) * 0.7
      : k < 0.66
        ? mix(0.7, 0.97, (k - 0.16) / 0.5)
        : mix(0.97, PI, (k - 0.66) / 0.34)
  sheet(
    shell,
    100,
    40,
    (u, v) => {
      const a = u < 0.5 ? -col(u * 2) : -PI * 2 + col(2 - u * 2)
      const t = Math.max(0.01, v * edge(a > -PI ? a : a + PI * 2))
      return on(a, t)
    },
    NAVY,
    0.016,
    IRON
  )
  // the stripe runs from the brow, over the top, to the back
  sheet(
    stripe,
    6,
    60,
    (u, v) => {
      const b = (u - 0.5) * 0.3
      const t = mix(1.14, -1.9, v)
      return [
        A[0] * 1.055 * Math.cos(b) * Math.sin(t),
        A[1] * 1.055 * Math.sin(b),
        A[2] * 1.055 * Math.cos(b) * Math.cos(t),
      ]
    },
    EMBER,
    0.004
  )
  for (const s of [-1, 1]) {
    const d = on(s * 1.62, 1.72, 1.06)
    shell.lathe(
      [
        [0.001, 0],
        [0.036, 0],
        [0.036, 0.006],
        [0.001, 0.006],
      ],
      INK,
      chain(translate(...d), rotateX((-s * PI) / 2)),
      18
    )
    shell.lathe(
      [
        [0.001, 0],
        [0.02, 0],
        [0.02, 0.016],
        [0.001, 0.016],
      ],
      STEEL,
      chain(translate(...on(s * 0.98, 1.5, 1.04)), rotateX((-s * PI) / 2), rotateY(0.5)),
      14
    )
  }
  const cage = new Shape()
  const bar = (z: number, out: number, back: number) =>
    cage.tube(
      smoothCurve(
        [
          [back, -0.29, z + 0.03],
          [0.3, -0.27, z + 0.01],
          [0.45 + out, -0.13, z],
          [0.48 + out, 0, z],
          [0.45 + out, 0.13, z],
          [0.3, 0.27, z + 0.01],
          [back, 0.29, z + 0.03],
        ],
        7
      ),
      0.017,
      STEEL
    )
  bar(-0.02, 0, 0.17)
  bar(-0.13, 0.015, 0.15)
  bar(-0.24, 0, 0.13)
  for (const y of [-0.09, 0.09]) {
    cage.tube(
      smoothCurve(
        [
          [0.42, y, 0.09],
          [0.475, y, -0.02],
          [0.49, y, -0.13],
          [0.47, y, -0.24],
        ],
        5
      ),
      0.015,
      STEEL
    )
  }
  // the plant and the soil it brought, which has taken the helmet's shape
  const soil = new Shape().lathe(
    [
      [0.001, -0.285],
      [0.13, -0.26],
      [0.22, -0.17],
      [0.262, -0.04],
      [0.262, 0.08],
      [0.235, 0.17],
      [0.16, 0.195],
      [0.001, 0.2],
    ],
    SOIL,
    scale(1.12, 0.98, 1),
    40
  )
  const rnd = dice(5)
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4
    const z = mix(-0.24, 0.12, rnd())
    const w = 0.262 * Math.sqrt(Math.max(0.1, 1 - (z / 0.32) ** 2))
    soil.ball(
      0.018 + rnd() * 0.012,
      i % 4 ? mul(SOIL, 0.8) : mul(STEEL, 0.75),
      translate(Math.cos(a) * w * 1.1, Math.sin(a) * w * 0.97, z)
    )
  }
  const leafy = (a: number, long: number, rise: number, w: number, c: Vec3, stem = 0.18) => {
    const g = new Shape()
    const d: Vec3 = [Math.cos(a), Math.sin(a), 0]
    const s: Vec3 = [-d[1], d[0], 0]
    const b: Vec3 = [d[0] * 0.04, d[1] * 0.04, 0.18]
    const m: Vec3 = add(b, [d[0] * stem * 0.45, d[1] * stem * 0.45, stem * rise])
    g.tube(smoothCurve([b, add(lerp(b, m, 0.5), [0, 0, 0.03]), m], 5), 0.012, mul(BLUE, 0.8))
    return sheet(
      g,
      6,
      12,
      (u, v) => {
        const x = (u - 0.5) * 2
        const k = w * Math.sin(PI * Math.pow(clamp(v, 0.012, 0.988), 0.72))
        const p = add(m, [
          d[0] * long * v,
          d[1] * long * v,
          long * (rise * 0.75 * v - 0.75 * v * v),
        ])
        return add(p, add(mul(s, -x * k), [0, 0, Math.abs(x) * k * 0.42]))
      },
      (u) => (Math.abs(u - 0.5) < 0.05 ? mul(c, 1.35) : c),
      0.004
    )
  }
  const leaves = (
    [
      [-2.2, 0.36, 1.05, 0.11, SKY],
      [-0.9, 0.38, 0.8, 0.12, BLUE],
      [-1.5, 0.3, 0.35, 0.11, BLUE],
      [0.2, 0.4, 0.75, 0.12, SKY],
      [2.9, 0.4, 0.75, 0.12, BLUE],
      [0.75, 0.36, 1.35, 0.1, BLUE],
      [2.35, 0.38, 1.6, 0.1, BLUE],
      [-2.7, 0.3, 1.5, 0.1, mul(BLUE, 1.15)],
      [-0.3, 0.3, 1.7, 0.1, mul(BLUE, 1.15)],
    ] as [number, number, number, number, Vec3][]
  ).map(([a, l, r, w, c]) => leafy(a, l, r, w, c, 0.12 + r * 0.12).mesh())
  const bloom = new Shape()
  const HEAD: Vec3 = [0.02, -0.03, 0.72]
  const face = chain(translate(...HEAD), rotateZ(-0.25), rotateX(1.15))
  bloom.tube(smoothCurve([[0, 0, 0.18], [0.03, 0.01, 0.42], HEAD], 6), 0.014, mul(BLUE, 0.8))
  for (let i = 0; i < 9; i++) {
    bloom.ball(
      0.062,
      EMBER,
      chain(face, rotateZ((i / 9) * PI * 2), translate(0.095, 0, 0), scale(1, 0.56, 0.3))
    )
  }
  bloom.ball(0.052, CREAM, multiply(face, scale(1, 1, 0.6)))
  const Shell = shell.mesh()
  const Stripe = stripe.mesh()
  const Cage = cage.mesh()
  const Soil = soil.mesh()
  const Bloom = bloom.mesh()
  const Crumb = new Shape().ball(1, SOIL).mesh()
  const floor = floorLine(stage, 0.95)
  const TURN = -1.95
  const REST = 0.35
  let hold: null | { x: number; y: number } = null
  /** How far the plant gives before it comes out. */
  let give: Spring = { x: 0, v: 0 }
  let pulled = 0
  let sideways: Spring = { x: 0, v: 0 }
  let sway = 0
  let outAt = 0
  let plant: Vec3 = [0, 0, REST]

  /** 0 is upside down, 1 is the right way up. */
  let turned = 0
  let rock: Spring = { x: 0, v: 0 }
  let taps = 0
  let crumbs: Bit[] = []
  /** Going back in, when it can't be pulled out. */
  let backSince = 0

  const HOME: Vec3 = [-0.41, 0.05, 0.285]
  const pop = (now: number) => {
    outAt = now
    plant = [0, 0, REST + give.x]
    host.hit('pop', 3, 1.4)
    host.hit('grit', 3)
    host.payoff()
    if (!host.calm) {
      for (let i = 0; i < 16; i++) {
        crumbs.push({
          p: [((i % 5) - 2) * 0.07, -0.1, 0.62],
          v: [Math.sin(i * 2.4) * 1.1, Math.cos(i * 2.4) * 0.6 - 0.4, 1 + (i % 4) * 0.4],
          a: 0,
          w: 0,
          s: 0.014 + (i % 3) * 0.007,
          k: 0,
          age: 0,
        })
      }
    }
  }
  return {
    camera: { yaw: 0, pitch: 0.24, middle: [0, 0, 0.62] as Vec3, width: 1.88, height: 1.58 },
    down(x: number, y: number) {
      hold = { x, y }
      if (!outAt) {
        if (!host.calm) {
          sideways.v += (x < stage.toCanvas([0, 0, 0.8])[0] ? 1 : -1) * 1.6
          give.v += 1.5
        }
        host.hit('grass', 1.2, 1.3)
      } else {
        rock.v += 2.2
        host.hit('plastic', 2, 1.8)
      }
    },
    move(x: number, y: number) {
      if (!hold || outAt || backSince) return
      const d = stage.drag(x - hold.x, y - hold.y)
      pulled = Math.max(0, d[2]) + Math.abs(d[0]) * 0.35
      sideways.x = clamp(d[0], -0.5, 0.5) * 0.7
      if (pulled > 0.34) pop(host.now())
    },
    up() {
      if (hold && !outAt && !backSince && pulled < 0.03 && ++taps > 2) pop(host.now())
      hold = null
      pulled = 0
    },
    step(dt: number, now: number) {
      if (!outAt && !backSince) {
        springTo(give, 0.13 * Math.tanh(pulled * 6), 240, 15, dt)
        springTo(sideways, hold && pulled ? sideways.x : 0, 90, 8, dt)
        plant = [0, 0, REST + Math.max(0, give.x)]
        rock.x = sideways.x * 0.12
      }
      sway = Math.sin(host.idle() / 1400) * 0.02
      if (outAt) {
        const t = (now - outAt) / 1000
        if (host.calm) {
          plant = HOME
          turned = 1
          rock.x = 0
        } else {
          // the plant hops out to the left, the helmet rolls over
          if (t < 0.62) {
            const u = t / 0.62
            plant = [
              mix(0, HOME[0], ease(u)),
              mix(0, HOME[1], u),
              mix(REST, HOME[2], u) + 1.7 * u * (1 - u) + 0.1 * (1 - u),
            ]
          } else {
            if (plant[2] !== HOME[2]) {
              sideways.v += 2.4
              plant = HOME
              host.hit('soft', 2.6)
              host.hit('grit', 2)
            }
            springTo(sideways, 0, 120, 7, dt)
          }
          const was = turned
          turned = clamp((t - 0.24) / 0.46)
          if (was < 1 && turned === 1) {
            rock.v = 3
            host.hit('plastic', 3, 2.2)
          }
          if (turned === 1) springTo(rock, 0, 130, 6, dt)
        }
        if (t > 7 && !hold) {
          outAt = 0
          backSince = now
          taps = 0
          host.rest()
        }
      }
      if (backSince) {
        const t = host.calm ? 1 : (now - backSince) / 1000
        turned = 1 - clamp(t / 0.5)
        const u = clamp((t - 0.35) / 0.65)
        plant = [mix(HOME[0], 0, ease(u)), 0, mix(HOME[2], REST, u) + 1.9 * u * (1 - u)]
        if (u === 1) {
          backSince = 0
          give = { x: 0, v: -1 }
          sideways.v = 1
        }
      }
      for (const b of crumbs) {
        b.age += dt
        b.v[2] -= 8 * dt
        b.p = add(b.p, mul(b.v, dt))
        if (b.p[2] < b.s) {
          b.p[2] = b.s
          b.v = mul(b.v, 0.2)
        }
        if (b.age > 5) b.s -= dt * 0.02
      }
      crumbs = crumbs.filter((b) => b.s > 0.001)
    },
    draw(now: number) {
      floor()
      const e = ease(turned)
      const up = Math.sin(e * PI) * 0.3
      const H = chain(
        translate(mix(0, 0.42, e), 0, mix(REST, 0.31, e) + up),
        rotateY(rock.x),
        rotateZ(TURN),
        rotateX(PI * (1 - e))
      )
      const P = chain(translate(...plant), rotateZ(-0.5))
      stage.draw(Shell, H)
      stage.draw(Stripe, H, { edge: 0 })
      stage.draw(Cage, H)
      stage.draw(Soil, P)
      const k = sideways.x * 0.55 + sway
      leaves.forEach((m, i) =>
        stage.draw(
          m,
          multiply(
            P,
            shear(
              k * (0.8 + (i % 3) * 0.25) +
                (host.calm ? 0 : Math.sin(host.idle() / 900 + i) * 0.012),
              0
            )
          )
        )
      )
      stage.draw(Bloom, multiply(P, shear(k * 1.1, 0)))
      for (const b of crumbs) {
        stage.draw(Crumb, chain(translate(...b.p), scale(b.s)), { edge: 0.7 })
      }
    },
  }
}
