import { NAVY, INK, STEEL, EMBER, CREAM, BLUE } from '../colors'
import {
  PI,
  apply,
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
import { Shape, movingShape, outlineByNormals, type Mesh } from '../shape'
import { fingerTrack, spring, springTo } from '../motion'
import { floorLine, skin } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** From `a` to `b` as `u` goes from 0 to 1, setting off at the speed `from` and arriving at `to`. */
const curve = (a: number, b: number, from: number, to: number, u: number) =>
  a + (b - a) * u * u * (3 - 2 * u) + from * u * (1 - u) ** 2 - to * u * u * (1 - u)

/**
 * Gymnastics: a bat sleeps on the bar. Let go of it at the top of a swing, or tap it, and it goes
 * all the way round, as a gymnast does.
 */
export function gymnastics(stage: Stage, host: ToyHost): Toy {
  /** How high the bar is, how thick, and how far out its posts stand. */
  const HIGH = 1.02
  const BAR = 0.021
  const POST = 0.56
  const rig = new Shape()
  for (const s of [-1, 1]) {
    rig
      .box([s * POST, 0, HIGH / 2], [0.024, 0.024, HIGH / 2 - 0.02], NAVY, identity(), 0.008)
      .box([s * POST, 0, 0.018], [0.04, 0.24, 0.018], NAVY, identity(), 0.008)
      .box([s * POST, 0, HIGH], [0.034, 0.036, 0.042], EMBER, identity(), 0.01)
  }
  const Mat = new Shape().box([0, 0, 0.03], [0.46, 0.4, 0.03], NAVY, identity(), 0.012).mesh()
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
  const Rig = rig.mesh()
  const floor = floorLine(stage, 1.2)
  const Bat = b.mesh()
  const hand = fingerTrack(host)
  let bar: Mesh | undefined
  /** The bend it was last made with. */
  let barBend = NaN
  let wings: Mesh | undefined
  let wingsOpen = 0
  /** How far the bat has swung, away from the viewer when it is more than 0. */
  const swing = spring()
  /** How far the middle of the bar is bent, by the bat's weight and more by a swing. */
  const REST = 0.012
  /** How fast it still swings when it has gone round, radians a second. */
  const AFTER = 1.7
  const bend = spring(REST)
  let open = 0
  let held = false
  let swingTo = 0
  let turnAt = 0

  let spin = 0
  let turnWay = 0
  /** This turn has come round. */
  let round = false
  /** When the first turn since it was asleep came round. */
  let landedAt = 0
  let flapping = 0
  /** Beats of its wings heard in this turn. */
  let beats = 0
  /** Where its feet are: on the bar, which bends. */
  const feet = (): Vec3 => [0, -0.004, HIGH - bend.x]
  const hanging = () => chain(translate(...feet()), rotateX(swing.x + spin))
  const flip = (dir: number) => {
    turnAt = host.now()
    turnWay = dir
    round = false
    beats = 0
    host.hit('cloth', 2)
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
    camera: { yaw: 0.56, pitch: 0.12, middle: [0, 0, 0.86] as Vec3, width: 1.28, height: 1.88 },
    down(x: number, y: number) {
      hand.down(x, y)
      if (turnAt) return
      if (stage.distanceFrom(apply(hanging(), [0, 0, -0.34]), x, y) < 125) {
        held = true
        swingTo = swing.x
      } else if (stage.distanceFrom(feet(), x, y) < 170) {
        // The bar, knocked: the bat rocks on it
        bend.v += 0.5
        swing.v += 0.9
        host.hit('metal', 1.4, 1.5)
      }
    },
    move(x: number, y: number) {
      const [dx] = hand.move(x, y)
      // Seen from the side it swings to, so it stays under the finger until it is nearly level
      if (held) swingTo = 1.25 * Math.tanh(dx / 78)
    },
    up() {
      if (!held) return
      held = false
      if (hand.tap || Math.abs(swing.x) > 0.42) flip(swing.x > 0 ? -1 : 1)
    },
    step(dt: number, now: number) {
      const h = Math.min(dt, 0.022)
      if (held) springTo(swing, swingTo, 120, 16, h)
      else {
        springTo(swing, 0, 13, host.calm ? 5 : 0.7, h)
        if (!host.calm) swing.v += Math.sin(host.idle() / 1300) * 0.05 * host.idlePace() * h
      }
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
          // Fastest upright on top of the bar, and it comes out of the turn still swinging
          const windUp = -0.5 * Math.sin(PI * clamp(t / T0 / 2)) ** 2 * (1 - k)
          const turned = k < 0.5 ? 2 * k * k : curve(0.5, 1, 1, (AFTER * T1) / (PI * 4), k * 2 - 1)
          spin = turnWay * (windUp + PI * 2 * turned)
          if (k < 1 && t > T0 + beats * 0.26) {
            beats++
            host.hit('air', 1.6 + 2 * Math.sin(PI * k))
          }
          flapping = t < T0 + T1 ? 1 : flapping * (1 - dt * 5)
          if (k >= 1 && !round) {
            round = true
            host.hit('metal', 2.4, 1.6)
            swing.v += turnWay * AFTER
            // The turn ended partway into this frame, so it swings on for the rest of it
            swing.x += turnWay * AFTER * Math.min(t - T0 - T1, 0.05)
            if (!landedAt) {
              landedAt = now
              host.payoff()
            }
          }
          if (k >= 1) spin = 0
          if (t > 4.3) turnAt = 0
        }
      }
      // The bar bends toward the bat, and most as it comes through the bottom
      const fast = turnAt && !host.calm && spin ? 0.034 * Math.cos(swing.x + spin) : 0
      springTo(bend, REST + fast + Math.min(0.02, swing.v ** 2 * 0.004), 500, 14, h)
      if (landedAt && !turnAt && now - landedAt > 6500) {
        landedAt = 0
        host.rest()
      }
    },
    draw(now: number) {
      floor()
      stage.draw(Mat)
      stage.draw(Rig)
      if (!bar || Math.abs(bend.x - barBend) > 1e-5) {
        bar = outlineByNormals(
          new Shape().tube(
            Array.from({ length: 21 }, (_, i): Vec3 => {
              const x = (i / 20 - 0.5) * 2
              return [x * POST, 0, HIGH - bend.x * (1 - x * x)]
            }),
            BAR,
            STEEL
          )
        ).mesh(bar)
        barBend = bend.x
      }
      stage.draw(bar)
      const sleep = turnAt ? 0 : Math.sin(host.idle() / 850) * 0.014
      const M = chain(hanging(), scale(1 + sleep, 1 + sleep, 1 - sleep * 0.4))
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
