import { NAVY, INK, EMBER, CREAM } from '../colors'
import {
  PI,
  add,
  mul,
  unit,
  clamp,
  mix,
  ease,
  identity,
  translate,
  scale,
  rotateY,
  rotateZ,
  chain,
  apply,
  type Vec3,
  type Mat4,
} from '../space'
import { Shape } from '../shape'
import { springTo, STAY, type Spring } from '../motion'
import { ramp, roundedRect } from '../curves'
import { plate, limb, skin } from '../parts'
import { Cords } from '../cords'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

const SAGE: Vec3 = [0.36, 0.53, 0.49]
/** Wrestling: nobody has beaten the cactus. Push it over, or poke it three times, and it is pinned. */
export function wrestling(stage: Stage, host: ToyHost): Toy {
  const H = 1.2
  const FOOT = 0.17
  const MAT = 0.055
  const wide = (v: number) =>
    ramp(
      [
        [0, 0.17],
        [0.1, 0.205],
        [0.45, 0.215],
        [0.58, 0.19],
        [0.66, 0.15],
        [0.78, 0.168],
        [0.9, 0.14],
        [0.97, 0.07],
        [1, 0.001],
      ],
      v
    )
  const mat = plate(new Shape(), roundedRect(0.7, 0.7, 0.05), 0, MAT, NAVY, identity(), CREAM)
  const ring = skin(
    new Shape(),
    64,
    1,
    (u, v) => {
      const t = u * PI * 2
      const r = 0.61 - 0.045 * v
      return [Math.cos(t) * r, Math.sin(t) * r, MAT + 0.002]
    },
    CREAM,
    { loop: true }
  )
  const plant = new Shape()
  const spines = new Cords(stage)
  const arms = [-1, 1].map((s): Vec3[] => [
    [s * 0.14, 0, 0.6],
    [s * 0.33, 0, 0.6],
    [s * 0.42, 0, 0.69],
    [s * 0.43, 0, s > 0 ? 0.98 : 0.9],
  ])
  skin(
    plant,
    72,
    46,
    (u, v) => {
      const a = u * PI * 2
      const r = wide(v) * (1 + 0.05 * Math.cos(a * 12))
      return [Math.cos(a) * r, Math.sin(a) * r, H * v]
    },
    SAGE,
    { loop: true }
  )
  arms.forEach((p) => limb(plant, p, [0.075, 0.085, 0.09, 0.075], SAGE, 20))
  const prick = (p: Vec3, n: Vec3, side: Vec3) => {
    for (const k of [-0.6, 0.6]) {
      spines.add(p, add(p, mul(unit(add(n, mul(side, k))), 0.036)), 0.0034)
    }
  }
  for (let k = 0; k < 12; k++) {
    for (const v of [0.05, 0.7, 0.88, 0.95]) {
      const a = ((k + 0.0) / 12) * PI * 2
      const r = wide(v) * 1.045
      prick([Math.cos(a) * r, Math.sin(a) * r, H * v], [Math.cos(a), Math.sin(a), 0.2], [0, 0, 1])
    }
  }
  arms.forEach((p, i) => {
    const s = i ? 1 : -1
    for (let k = 0; k < 3; k++) {
      for (const a of [-2.4, -1.5, -0.6]) {
        prick(
          [p[3][0] + Math.cos(a) * 0.084, Math.sin(a) * 0.084, 0.68 + k * 0.1],
          [Math.cos(a), Math.sin(a), 0],
          [0, 0, 1]
        )
      }
    }
    prick([s * 0.27, -0.084, 0.6], [0, -1, 0], [1, 0, 0])
  })
  // the singlet: scooped at the front, cut high over the hips, with a flat strap over each shoulder
  const on = (a: number, q: number, o: number): Vec3 => [
    Math.cos(a) * (wide(q) + o),
    Math.sin(a) * (wide(q) + o),
    H * q,
  ]
  const suit = skin(
    new Shape(),
    96,
    30,
    (u, v) => {
      const a = u * PI * 2
      const f = Math.max(0, -Math.sin(a))
      const c = Math.cos(a) ** 2
      return on(a, mix(0.12 + 0.11 * c * c, 0.48 - 0.07 * f * f, v), 0.017)
    },
    (u, v) =>
      v > 0.93 || v < 0.07
        ? CREAM
        : Math.abs(Math.abs(Math.cos(u * PI * 2)) - 1) < 0.02
          ? CREAM
          : EMBER,
    { loop: true, thin: 0.004 }
  )
  for (const s of [-1, 1]) {
    skin(
      suit,
      8,
      28,
      (u, v) => {
        const t = v * 2 - 1
        const a = t * 1.05
        const q = mix(0.665, 0.4, Math.abs(t) ** 1.7)
        const p = on(a + (u - 0.5) * 0.52, q, 0.022)
        return [s * p[0], p[1], p[2]]
      },
      (u) => (u < 0.14 || u > 0.86 ? CREAM : EMBER),
      { thin: 0.004 }
    )
  }
  // headgear: a cup over each ear, a band across the forehead, one over the top and one under the chin
  const gear = new Shape()
  const hm = translate(0, 0, H * 0.8)
  const strap = (z0: number, z1: number, a0: number, a1: number) =>
    gear.tube(
      Array.from({ length: 27 }, (_, i): Vec3 => {
        const t = i / 26
        const a = mix(a0, a1, t)
        const z = mix(z0, z1, Math.sin(t * PI))
        const q = 0.8 + z / H
        const r = wide(q) * 1.05 + 0.006
        return apply(hm, [Math.cos(a) * r, Math.sin(a) * r, z])
      }),
      0.0145,
      NAVY,
      false,
      8
    )
  strap(0.03, 0.085, -0.1, 0.1 - PI)
  strap(-0.05, -0.15, -0.1, 0.1 - PI)
  strap(0, 0.02, 0.1, PI - 0.1)
  gear.tube(
    Array.from({ length: 25 }, (_, i): Vec3 => {
      const q = mix(0.82, 1, Math.sin((i / 24) * PI))
      const r = i === 12 ? 0 : wide(q) * 1.05 + 0.006
      return [(i < 12 ? 1 : -1) * r, 0, H * q + 0.008]
    }),
    0.0145,
    NAVY,
    false,
    8
  )
  for (const s of [-1, 1]) {
    gear.lathe(
      [
        [0.001, -0.02],
        [0.088, -0.02],
        [0.094, 0.012],
        [0.074, 0.032],
        [0.05, 0.032],
        [0.042, 0.004],
        [0.001, 0.004],
      ],
      (i) => (i > 3 ? INK : NAVY),
      chain(
        hm,
        translate(s * 0.176, -0.01, -0.02),
        rotateY((s * PI) / 2),
        rotateZ(0.2),
        scale(1.15, 0.92, 1)
      ),
      26
    )
  }
  const flower = new Shape()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2
    flower.ball(
      1,
      CREAM,
      chain(rotateZ(a), translate(0.075, 0, 0.03), rotateY(-0.35), scale(0.062, 0.032, 0.014))
    )
  }
  flower.ball(0.034, EMBER, translate(0, 0, 0.035))
  const Mat = mat.mesh()
  const Ring = ring.mesh()
  const Plant = plant.mesh()
  const Suit = suit.mesh()
  const Gear = gear.mesh()
  const Flower = flower.mesh()
  const lean: Spring = { x: 0, v: 0 }
  const bloom: Spring = { x: 0, v: 0 }
  const thump: Spring = { x: 0, v: 0 }
  let hold: null | { x: number; far: number } = null
  let leanTo = 0
  let pokes = 0
  let fellAt = 0
  let fallSide = 1
  let angle = 0
  let angleSpeed = 0
  let pinnedAt = 0
  let backSince = 0

  const drop = (s: number) => {
    fallSide = s
    fellAt = host.now()
    angle = Math.abs(lean.x)
    angleSpeed = Math.max(1.6, Math.abs(lean.v))
    host.hit('air', 2)
    hold = null
  }
  /** t: 0 standing, PI / 2 flat. On the way down it turns, so it lands on its back with both arms out. */
  const body = (t: number, s: number, now: number): Mat4 => {
    const k = ease(t / (PI / 2))
    return chain(
      translate(s * (FOOT - 0.76 * k), 0, MAT + 0.06 * k),
      rotateY(s * t),
      translate(-s * FOOT * (1 - k * 0.2), 0, 0),
      rotateZ((-s * k * PI) / 2 + (t > 0.1 ? 0 : Math.sin(host.idle() / 1300) * 0.05))
    )
  }
  return {
    camera: { yaw: -0.3, pitch: 0.38, middle: [0, 0, 0.54] as Vec3, width: 1.8, height: 1.72 },
    down(x: number, y: number) {
      if (fellAt || backSince) return
      hold = { x, far: 0 }
      leanTo = 0
      pokes++
      host.hit('soft', 1 + pokes * 0.4, 0.7)
      const s = x > stage.toCanvas([0, 0, 0.6])[0] ? -1 : 1
      if (pokes > 2) return drop(s)
      lean.v += s * (host.calm ? 0.5 : 2.1 + pokes)
    },
    move(x: number) {
      if (!hold || fellAt) return
      const d = stage.drag(x - hold.x, 0)[0]
      hold.far = Math.max(hold.far, Math.abs(x - hold.x))
      if (hold.far > 9) pokes = 0
      leanTo = clamp(d * 1.25, -1, 1)
    },
    up() {
      hold = null
      leanTo = 0
    },
    step(dt: number, now: number) {
      if (hold && !fellAt && Math.abs(lean.x) > 0.5 && Math.abs(leanTo) > 0.58)
        drop(Math.sign(lean.x))
      const n = 2
      const h = dt / n
      for (let i = 0; i < n; i++) {
        if (!fellAt && !backSince)
          springTo(
            lean,
            hold ? leanTo : 0,
            hold && leanTo ? 190 : 62,
            host.calm ? 16 : hold && leanTo ? 16 : 2.6,
            h
          )
        springTo(bloom, pinnedAt && !backSince ? 1 : 0, 150, host.calm ? 26 : 9, h)
        springTo(thump, 0, 420, 15, h)
        if (fellAt && !backSince) {
          if (host.calm) {
            angle = Math.min(PI / 2, angle + h * 4)
          } else {
            angleSpeed += Math.sin(Math.max(0.35, angle)) * 13 * h
            angle += angleSpeed * h
          }
          if (angle >= PI / 2) {
            angle = PI / 2
            if (!pinnedAt) {
              pinnedAt = now
              host.hit('soft', 4, 1.8)
              host.hit('leather', 3.4, 1.6)
              host.payoff()
              if (!host.calm) thump.v = -1.1
            }
            angleSpeed = angleSpeed > 1.2 && !host.calm ? -angleSpeed * 0.16 : 0
          }
        }
      }
      if (pinnedAt && !backSince && now - pinnedAt > STAY) {
        backSince = now
        host.rest()
      }
      if (backSince) {
        const t = clamp((now - backSince) / (host.calm ? 400 : 850))
        angle = (PI / 2) * (1 - ease(t))
        if (t >= 1) {
          backSince = fellAt = pinnedAt = angle = angleSpeed = pokes = 0
          lean.x = 0
          lean.v = host.calm ? 0 : -fallSide * 1.1
        }
      }
    },
    draw(now: number) {
      const m = translate(0, 0, thump.x * 0.5)
      stage.draw(Mat, chain(m, scale(1, 1, 1)))
      stage.draw(Ring, m, { edge: 0 })
      const s = fellAt ? fallSide : Math.sign(lean.x) || 1
      const M = chain(m, body(fellAt ? angle : Math.abs(lean.x), s, now))
      stage.draw(Plant, M)
      spines.draw(M, 0.95)
      stage.draw(Suit, M)
      stage.draw(Gear, M)
      if (bloom.x > 0.02)
        stage.draw(Flower, chain(M, translate(0, 0, H * 0.985), scale(bloom.x * 1.15)))
    },
  }
}
