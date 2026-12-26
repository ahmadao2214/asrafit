import { NAVY, INK, EMBER, CREAM, BLUE, SKY } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
  cross,
  unit,
  lengthOf,
  clamp,
  mix,
  ease,
  lerp,
  identity,
  translate,
  scale,
  rotateX,
  rotateY,
  rotateZ,
  multiply,
  chain,
  apply,
  between,
  type Vec3,
  type Mat4,
} from '../space'
import { Shape, type Mesh } from '../shape'
import { springTo, dice, type Spring, type Bit } from '../motion'
import { bend } from '../curves'
import { blade } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

type Blade = {
  p: Vec3
  h: number
  w: number
  out: Vec3
  side: Vec3
  c: Vec3
  ph: number
  len: number
  cut: boolean
  bend: Spring
  bloom: boolean
  at: number
}
/** Soccer: the grass has grown up round the ball. Swipe through it to mow, and the ball is found. */
export function soccer(stage: Stage, host: ToyHost): Toy {
  const r = 0.225
  const G = 0.05
  const STUB = 0.075
  const random = dice(11)
  const view = { yaw: -0.28, pitch: 0.34, middle: [0, 0, 0.45] as Vec3, width: 1.7, height: 1.6 }
  const right: Vec3 = [Math.cos(view.yaw), Math.sin(view.yaw), 0] // the ball: twelve five-sided patches and the seams between them
  const f = (1 + Math.sqrt(5)) / 2
  const V12 = (
    [
      [0, 1, f],
      [0, 1, -f],
      [0, -1, f],
      [0, -1, -f],
    ] as Vec3[]
  )
    .flatMap(
      ([a, b, c]) =>
        [
          [a, b, c],
          [b, c, a],
          [c, a, b],
        ] as Vec3[]
    )
    .map(unit)
  const ball = new Shape().ball(r, CREAM)
  const dark = new Shape()
  const tilt = chain(rotateX(0.35), rotateY(0.5))
  for (const v of V12) {
    const x = unit(cross(Math.abs(v[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], v))
    const y = cross(v, x)
    const nb = V12.filter((o) => o !== v && lengthOf(sub(o, v)) < 1.1).sort(
      (a, b) =>
        Math.atan2(
          a[0] * y[0] + a[1] * y[1] + a[2] * y[2],
          a[0] * x[0] + a[1] * x[1] + a[2] * x[2]
        ) -
        Math.atan2(b[0] * y[0] + b[1] * y[1] + b[2] * y[2], b[0] * x[0] + b[1] * x[1] + b[2] * x[2])
    )
    const c = nb.map((o) => lerp(v, o, 1 / 3))
    const on = (q: Vec3, k = 1.006) => mul(unit(q), r * k)
    for (let k = 0; k < 5; k++) {
      const a = c[k]
      const b = c[(k + 1) % 5]
      const N = 5
      const s = dark.positions.length
      for (let i = 0; i <= N; i++) {
        for (let j = 0; j <= N; j++) {
          const q = lerp(v, lerp(a, b, j / N), i / N)
          dark.vertex(apply(tilt, on(q)), unit(apply(tilt, q)), INK)
        }
      }
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          const o = s + i * (N + 1) + j
          dark.indices.push(o, o + N + 1, o + N + 2, o, o + N + 2, o + 1)
        }
      }
    }
    nb.forEach((o, k) => {
      if (V12.indexOf(o) > V12.indexOf(v)) {
        const b = lerp(o, v, 1 / 3)
        dark.tube(
          Array.from({ length: 5 }, (_, i) => apply(tilt, on(lerp(c[k], b, i / 4), 1.001))),
          0.0045,
          INK,
          false,
          6
        )
      }
    })
  }
  const Ball = ball.mesh()
  const Dark = dark.mesh()
  const turf = new Shape().lathe(
    [
      [0.001, 0],
      [0.7, 0],
      [0.74, 0.02],
      [0.74, G - 0.012],
      [0.725, G],
      [0.001, G],
    ],
    (i) => (i < 3 ? INK : NAVY),
    identity(),
    64
  )
  const short = new Shape()
  short.outline = []
  for (let i = 0; i < 260; i++) {
    const a = i * 2.39996
    const d = 0.73 * Math.sqrt((i + 0.5) / 260)
    blade(
      short,
      [Math.cos(a) * d, Math.sin(a) * d, G - 0.01],
      [(random() - 0.5) * 0.02, (random() - 0.5) * 0.02, 0.05 + random() * 0.03],
      [0, 0, 0],
      0.011,
      right,
      i % 3 ? BLUE : mul(BLUE, 0.8),
      2
    )
  }
  const Turf = turf.mesh()
  const Short = short.mesh()
  const Petals = (() => {
    const g = new Shape()
    for (let i = 0; i < 8; i++) {
      g.ball(
        0.03,
        CREAM,
        chain(rotateZ((i / 8) * PI * 2), translate(0.045, 0, 0), scale(1, 0.62, 0.35))
      )
    }
    return g
  })().mesh()
  const Eye = new Shape().ball(0.026, EMBER, scale(1, 1, 0.7)).mesh() // the part the mower goes round: low in front so the ball shows, tall behind
  const BLADE_COUNT = 190
  const blades: Blade[] = Array.from({ length: BLADE_COUNT }, (_, i) => {
    const bloom = i < 3
    const d = bloom
      ? [0.36, 0.38, 0.33][i]
      : 0.2 + 0.25 * Math.sqrt((i + 0.5) / BLADE_COUNT) + random() * 0.02
    const a = bloom ? [3.5, 0.15, 1.75][i] : i * 2.39996
    const p: Vec3 = [Math.cos(a) * d, Math.sin(a) * d, G - 0.01]
    const back = (-Math.sin(view.yaw) * p[0] + Math.cos(view.yaw) * p[1]) / d
    const h = bloom
      ? [0.6, 0.72, 0.8][i]
      : mix(0.25, 0.74, ease((back + 0.75) / 1.5)) * (0.8 + random() * 0.42)
    const t = (random() - 0.5) * 0.9
    return {
      p,
      h,
      w: bloom ? 0.009 : 0.016 + random() * 0.008,
      out: [Math.cos(a) * (0.05 + random() * 0.2), Math.sin(a) * (0.05 + random() * 0.2), 0],
      side: [Math.cos(view.yaw + t), Math.sin(view.yaw + t), 0],
      c: [BLUE, SKY, mul(BLUE, 0.78)][i % 3],
      ph: random() * 6,
      len: 1,
      cut: false,
      bend: { x: 0, v: 0 },
      bloom,
      at: random(),
    }
  })
  let clippings: (Bit & { c: Vec3 })[] = []
  let grass: Mesh | undefined
  let lastFinger: [number, number] | null = null
  let hop = 0
  let hopSpeed = 0
  let roll: Mat4 = identity()
  let wonAt = 0
  let growingSince = 0
  let shiver: Spring = { x: 0, v: 0 }
  const tip = (b: Blade, t: number): Vec3 =>
    add(b.p, [
      b.out[0] * t * t + b.bend.x * right[0] * t,
      b.out[1] * t * t + b.bend.x * right[1] * t,
      b.h * b.len * t,
    ])
  const cut = (b: Blade, dx: number) => {
    if (b.cut) return
    b.cut = true
    const L = b.h * b.len
    b.len = STUB / b.h
    if (!host.calm)
      clippings.push({
        p: add(b.p, [0, 0, STUB]),
        v: [
          clamp(dx * 0.05, -0.9, 0.9) + (random() - 0.5) * 0.9,
          (random() - 0.7) * 0.8,
          1.5 + random() * 1.4,
        ],
        a: 0,
        w: (random() - 0.5) * 16,
        s: b.w,
        k: Math.min(0.3, L - STUB),
        age: 0,
        c: b.c,
      })
    host.hit('grass', 1.2 + Math.abs(dx) * 0.06)
  }
  const swipe = (x: number, y: number, dx: number, dy: number, reach: number) => {
    const L = Math.hypot(dx, dy) || 1
    for (const b of blades) {
      if (b.cut) continue
      for (const t of [0.25, 0.5, 0.75, 1]) {
        const s = stage.toCanvas(tip(b, t))
        const k = clamp(((s[0] - x + dx) * dx + (s[1] - y + dy) * dy) / (L * L))
        const d = Math.hypot(s[0] - (x - dx + dx * k), s[1] - (y - dy + dy * k))
        if (d < reach) {
          cut(b, dx)
          break
        }
        if (d < reach * 3) b.bend.v += dx * 0.012
      }
    }
  }
  return {
    camera: view,
    down(x: number, y: number) {
      lastFinger = [x, y]
      if (wonAt) {
        if (stage.distanceFrom([0, 0, G + r + hop], x, y) < 70 && hop < 0.01) {
          hopSpeed = host.calm ? 0 : 2.4
          host.hit('ball', 2.4)
        }
        return
      }
      swipe(x, y, 0.01, 0, 17)
      shiver.v += 1.2
    },
    move(x: number, y: number) {
      if (!lastFinger) return
      const dx = x - lastFinger[0]
      const dy = y - lastFinger[1]
      if (Math.hypot(dx, dy) < 2) return
      if (!wonAt) swipe(x, y, dx, dy, 13)
      lastFinger = [x, y]
    },
    up() {
      lastFinger = null
    },
    step(dt: number, now: number) {
      for (const b of blades) {
        springTo(
          b.bend,
          lastFinger || host.calm
            ? 0
            : Math.sin(host.idle() / 1300 + b.p[0] * 3 + b.ph * 0.25) * 0.022,
          70,
          7,
          dt
        )
        b.bend.x = clamp(b.bend.x, -0.3, 0.3)
      }
      if (!wonAt && !growingSince && blades.filter((b) => b.cut).length > BLADE_COUNT * 0.72) {
        wonAt = now
        blades.forEach((b) => cut(b, 0))
        hopSpeed = host.calm ? 0 : 2.9
        host.payoff()
      }
      if (hopSpeed || hop > 0) {
        hopSpeed -= 9.8 * dt
        hop += hopSpeed * dt
        if (hop <= 0) {
          hop = 0
          if (hopSpeed < -0.5) {
            host.hit('ball', -hopSpeed)
            hopSpeed *= -0.52
          } else {
            hopSpeed = 0
          }
        }
        roll = chain(rotateY(dt * 2.4), rotateX(dt * hopSpeed * 1.1 + dt * 2), roll)
      }
      springTo(shiver, 0, 160, 9, dt)
      for (const b of clippings) {
        b.age += dt
        b.v[2] -= 6.5 * dt
        b.v = mul(b.v, 1 - dt * 1.1)
        b.p = add(b.p, mul(b.v, dt))
        b.a += b.w * dt
        const on = Math.hypot(b.p[0], b.p[1]) < 0.72 ? G + 0.03 : 0.012
        if (b.p[2] < on) {
          b.p[2] = on
          b.v = [0, 0, 0]
          b.w = 0
          b.a = Math.sign(Math.sin(b.a) || 1) * (PI / 2 - 0.12)
          b.k = Math.min(b.k, 0.11)
        }
        if (b.age > 0.9 && !b.w) b.s -= dt * 0.022
      }
      clippings = clippings.filter((b) => b.s > 0.001)
      // left alone, it grows back
      if (wonAt && now - wonAt > 6500 && !lastFinger) {
        wonAt = 0
        growingSince = now
        host.rest()
      }
      if (growingSince) {
        const t = (now - growingSince) / 1000
        let busy = false
        for (const b of blades) {
          const k = host.calm ? 1 : ease((t - b.at * 1.2) / 1.9)
          b.len = mix(STUB / b.h, 1, k)
          if (k < 1) busy = true
        }
        if (!busy) {
          growingSince = 0
          clippings = []
          blades.forEach((b) => ((b.cut = false), (b.len = 1)))
        }
      }
    },
    draw() {
      stage.draw(Turf)
      stage.draw(Short, identity(), { edge: 0.7 })
      const m = chain(translate(shiver.x * 0.1, 0, G + r + hop), roll)
      stage.draw(Ball, m)
      stage.draw(Dark, m, { edge: 0 })
      const g = new Shape()
      g.outline = []
      for (const b of blades) {
        blade(
          g,
          b.p,
          [b.bend.x * right[0], b.bend.x * right[1], b.h * b.len],
          mul(b.out, b.len),
          b.w,
          b.side,
          b.c
        )
      }
      for (const b of clippings) {
        blade(
          g,
          b.p,
          [Math.sin(b.a) * b.k * right[0], Math.sin(b.a) * b.k * right[1], Math.cos(b.a) * b.k],
          [0, 0, 0],
          b.s,
          right,
          b.c,
          3
        )
      }
      grass = g.mesh(grass)
      stage.draw(grass, identity(), { edge: 0.8 })
      for (const b of blades) {
        if (b.bloom && !b.cut && b.len > 0.6) {
          const e = chain(
            translate(...tip(b, 1)),
            rotateZ(view.yaw),
            rotateX(1.0),
            scale((b.len - 0.6) * 2.5)
          )
          stage.draw(Petals, e, { edge: 1.2 })
          stage.draw(Eye, multiply(e, translate(0, 0, 0.012)), { edge: 0 })
        }
      }
    },
  }
}
