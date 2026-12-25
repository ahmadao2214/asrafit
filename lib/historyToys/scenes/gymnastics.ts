import { NAVY, INK, STEEL, EMBER, CREAM, BLUE } from '../colors'
import {
  PI,
  add,
  clamp,
  mix,
  ease,
  identity,
  translate,
  scale,
  rotateX,
  rotateY,
  chain,
  type Vec3,
} from '../space'
import { Shape, movingShape, type Mesh } from '../shape'
import { fingerTrack } from '../motion'
import { skin } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Gymnastics: a bat sleeps on the rings. Let go of it at the top of a swing, or tap it, and it does a full turn. */
export function gymnastics(stage: Stage, host: ToyHost): Toy {
  /** The straps' length, and how high the rail is that they hang from. */
  const LONGS = 0.78
  const TOPZ = 1.9
  const RIN = 0.125
  const GAPX = [-0.06, 0.44]
  const ringG = new Shape().tube(
    Array.from({ length: 40 }, (_, i): Vec3 => {
      const a = (i / 40) * PI * 2
      return [Math.cos(a) * RIN, 0, Math.sin(a) * RIN - RIN]
    }),
    0.021,
    CREAM,
    true,
    14
  )
  const strap = new Shape()
    .box([0, 0, LONGS / 2], [0.02, 0.006, LONGS / 2], STEEL, identity(), 0.002)
    .box([0, -0.003, 0.2], [0.032, 0.016, 0.026], EMBER, identity(), 0.006)
    .box([0, 0, 0.0], [0.024, 0.014, 0.03], STEEL, identity(), 0.005)
  const rail = new Shape().box(
    [(GAPX[0] + GAPX[1]) / 2, 0, TOPZ + 0.012],
    [0.41, 0.034, 0.026],
    NAVY,
    identity(),
    0.01
  )
  // it hangs down from its feet at the origin
  const b = new Shape()
  for (const s of [-1, 1]) {
    b.tube(
      [
        [s * 0.032, 0, 0.022],
        [s * 0.036, -0.026, 0.012],
        [s * 0.036, -0.02, -0.03],
        [s * 0.05, 0, -0.1],
      ],
      0.0125,
      INK,
      false,
      8
    )
    const ear = (k: number, c: Vec3, y: number) =>
      b.lathe(
        [
          [0.046 * k, 0],
          [0.044 * k, 0.03 * k],
          [0.022 * k, 0.09 * k],
          [0.001, 0.13 * k],
        ],
        c,
        chain(translate(s * 0.066, y, -0.6), rotateX(PI), rotateY(s * 0.34), scale(1, 0.5, 1)),
        18
      )
    ear(1.15, NAVY, 0)
    ear(0.78, EMBER, -0.0165)
  }
  b.ball(1, NAVY, chain(translate(0, 0, -0.27), scale(0.105, 0.092, 0.19)))
    .ball(1, NAVY, chain(translate(0, -0.008, -0.53), scale(0.112, 0.1, 0.098)))
    .ball(1, BLUE, chain(translate(0, -0.092, -0.503), scale(0.046, 0.034, 0.03)))
  for (const s of [-1, 1]) {
    b.lathe(
      [
        [0.0085, 0],
        [0.001, 0.032],
      ],
      CREAM,
      translate(s * 0.017, -0.118, -0.482),
      10
    )
  }
  // a sleep mask, so nobody has to see its eyes
  const face = (x: number, z: number): Vec3 => {
    const X = x / 0.112
    const Z = (z + 0.53) / 0.098
    return [x, -0.008 - 0.1 * Math.sqrt(Math.max(0.02, 1 - X * X - Z * Z)) - 0.006, z]
  }
  skin(
    b,
    20,
    5,
    (u, v) => {
      const x = (u - 0.5) * 0.205
      const w =
        0.029 * (1 - 0.35 * Math.exp(-((x / 0.017) ** 2))) * (1 - 0.25 * Math.abs(u - 0.5) * 2)
      return face(x, -0.561 + (v - 0.5) * 2 * w)
    },
    EMBER,
    {}
  )
  const strapPts = Array.from({ length: 22 }, (_, i): Vec3 => {
    const a = (i / 21) * (PI + 0.7) - 0.35
    return [Math.cos(a) * 0.109, Math.sin(a) * 0.1, -0.561]
  })
  b.tube(strapPts, 0.009, EMBER, false, 8)
  const Ring = ringG.mesh()
  const Strap = strap.mesh()
  const Rail = rail.mesh()
  const Bat = b.mesh()
  const hand = fingerTrack(host)
  let wings: Mesh | undefined
  let wingsOpen = 0
  /** How far each ring has swung. */
  let angles = [0.0, 0.0]
  let swingSpeeds = [0, 0]
  /** How far the bat trails behind its ring. */
  let lag = 0
  let lagSpeed = 0
  let open = 0
  let held = false
  let swingTo = 0
  let turnAt = 0

  let idleSince = 0
  let spin = 0
  let turnWay = 0
  let landedAt = 0
  let flapping = 0
  const foot = (i: number): Vec3 => [
    GAPX[i] + Math.sin(angles[i]) * (LONGS + RIN * 2),
    0,
    TOPZ - Math.cos(angles[i]) * (LONGS + RIN * 2),
  ]
  const flip = (dir: number) => {
    turnAt = host.now()
    turnWay = dir
  }
  const wing = (g: Shape, s: number, o: number, now: number) => {
    const L = 0.46
    const k = mix(
      s > 0 ? 8.6 : 7.7,
      0.35 + (host.calm ? 0 : flapping * Math.sin(now / 70) * 1.3),
      o
    )
    const dy = s > 0 ? 0 : 0.008
    skin(
      g,
      21,
      8,
      (u, v) => {
        const a = u * L
        const q = k * a
        const x = 0.028 + Math.sin(q) / k
        const y = 0.116 + dy - (1 - Math.cos(q)) / k
        const sc = Math.abs(Math.sin(u * PI * 3)) * 0.05
        const hip = mix(-0.075 - u * 0.02 - 0.012 * sc * 10, mix(-0.13, -0.38, u ** 1.5) - sc, o)
        const neck = mix(-0.452 + u * 0.03, -0.44 - Math.sin(u * PI * 0.8) * 0.12 + u * 0.05, o)
        const w = s > 0 ? v : 1 - v
        const slim = mix(
          0.6 + 0.4 * Math.sin(Math.min(1, w * 1.25) * PI * 0.5) - 0.1 * clamp(w - 0.8) * 5,
          1,
          o
        )
        return [s * x * slim, y * slim, mix(hip, neck, w)]
      },
      (u) => (Math.abs(u - 1 / 3) < 0.025 || Math.abs(u - 2 / 3) < 0.025 || u > 0.96 ? INK : BLUE),
      { thin: 0.0065 }
    )
  }
  return {
    camera: { yaw: 0.16, pitch: 0.05, middle: [0.05, 0, 1.03] as Vec3, width: 1.28, height: 1.88 },
    down(x: number, y: number) {
      hand.down(x, y)
      if (turnAt) return
      const s = stage.toCanvas(add(foot(0), [0, 0, -0.3]))
      if (Math.hypot(s[0] - x, s[1] - y) < 125) {
        held = true
        swingTo = angles[0]
      } else {
        const r = stage.toCanvas(add(foot(1), [0, 0, RIN]))
        if (Math.hypot(r[0] - x, r[1] - y) < 70) {
          swingSpeeds[1] += 1.6
        }
      }
    },
    move(x: number, y: number) {
      const [dx] = hand.move(x, y)
      if (held) swingTo = clamp(dx / 275, -0.5, 0.5)
    },
    up() {
      if (!held) return
      held = false
      idleSince = host.now()
      if (hand.tap || Math.abs(angles[0]) > 0.24) flip(angles[0] > 0 ? -1 : 1)
    },
    step(dt: number, now: number) {
      const h = Math.min(dt, 0.022)
      for (const i of [0, 1]) {
        const w =
          i === 0 && held
            ? (swingTo - angles[0]) * 120 - swingSpeeds[0] * 16
            : -angles[i] * 11.5 -
              swingSpeeds[i] * 0.55 +
              (host.calm ? 0 : Math.sin(host.idle() / 1300 + i * 2) * 0.035)
        swingSpeeds[i] += w * h
        angles[i] += swingSpeeds[i] * h
      }
      if (Math.abs(swingSpeeds[0]) > 0.2) swingSpeeds[1] += swingSpeeds[0] * 0.22 * h
      lagSpeed += ((-angles[0] - lag) * 40 - lagSpeed * 5 - swingSpeeds[0] * 3) * h
      lag += lagSpeed * h
      if (turnAt) {
        const t = (now - turnAt) / 1000
        if (host.calm) {
          open = ease(t * 3) * (1 - ease((t - 3) * 2))
          if (!landedAt && t > 0.3) {
            landedAt = now
            host.payoff()
          }
          if (t > 3.6) turnAt = 0
        } else {
          // winds up, goes all the way round, then holds it
          open = ease(t * 5) * (1 - ease((t - 3.5) * 1.6))
          const T0 = 0.18
          const T1 = 1.12
          const k = clamp((t - T0) / T1)
          spin =
            turnWay *
            (-0.5 * Math.sin(PI * clamp(t / T0 / 2)) * (1 - k) +
              PI * 2 * (k < 0.5 ? 2 * k * k * 0.92 : 1 - (1 - k) ** 2 * 2 * 1.08))
          if (k > 0.5) spin = turnWay * PI * 2 * mix(0.46, 1, 1 - (1 - (k - 0.5) * 2) ** 2.1)
          flapping = t < T0 + T1 ? 1 : flapping * (1 - dt * 5)
          swingSpeeds[0] += Math.cos(PI * 2 * k) * turnWay * 1.6 * h * (k < 1 ? 1 : 0)
          if (k >= 1 && !landedAt) {
            landedAt = now
            spin = 0
            lagSpeed += turnWay * 5
            host.payoff()
          }
          if (k >= 1) spin = 0
          if (t > 4.3) {
            turnAt = 0
          }
        }
      }
      if (landedAt && !turnAt && now - landedAt > 6500) {
        landedAt = 0
        host.rest()
      }
    },
    draw(now: number) {
      for (const i of [1, 0]) {
        const M = chain(translate(GAPX[i], 0, TOPZ), rotateY(-angles[i]), translate(0, 0, -LONGS))
        stage.draw(Strap, M)
        stage.draw(Ring, M)
      }
      stage.draw(Rail)
      const f = foot(0)
      const sleep = turnAt ? 0 : Math.sin(host.idle() / 850) * 0.014
      const M = chain(
        translate(f[0], -0.004, f[2]),
        rotateY(-angles[0] - lag * 0.5 - spin),
        scale(1 + sleep, 1 + sleep, 1 - sleep * 0.4)
      )
      stage.draw(Bat, M)
      if (!wings || open !== wingsOpen || flapping > 0.01) {
        const g = movingShape()
        wing(g, -1, open, now)
        wing(g, 1, open, now)
        wings = g.mesh(wings)
        wingsOpen = open
      }
      stage.draw(wings, M)
    },
  }
}
