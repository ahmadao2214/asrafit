import { NAVY, INK, IRON, STEEL, EMBER, CREAM, BLUE } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
  cross,
  unit,
  lengthOf,
  clamp,
  ease,
  lerp,
  identity,
  translate,
  rotateX,
  rotateY,
  rotateZ,
  multiply,
  chain,
  type Vec3,
} from '../space'
import { Shape, type Mesh } from '../shape'
import { spring, springTo, dice, Loose, STAY } from '../motion'
import { ballSeam } from '../curves'
import { floorLine } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Softball: a bucket of balls is mostly a seat. Press the worn cushion and the lid flies open. */
export function softball(stage: Stage, host: ToyHost): Toy {
  const rand = dice(21)
  const H0 = 0.62
  const r = 0.105
  const RB = 0.255
  const RT = 0.32
  const Glass = new Shape()
    .lathe(
      [
        [0.001, 0.015],
        [RB, 0.015],
        [RT, H0],
      ],
      STEEL,
      identity(),
      44
    )
    .mesh()
  const hard = new Shape()
    .lathe(
      [
        [0.001, 0],
        [RB - 0.005, 0],
        [RB + 0.008, 0.012],
        [RB + 0.016, 0.075],
        [RB + 0.004, 0.08],
      ],
      NAVY,
      identity(),
      44
    )
    .lathe(
      [
        [RT - 0.006, H0 - 0.055],
        [RT + 0.016, H0 - 0.05],
        [RT + 0.02, H0],
        [RT - 0.004, H0],
      ],
      NAVY,
      identity(),
      44
    )
  hard
    .tube(
      Array.from({ length: 21 }, (_, i): Vec3 => {
        const a = (i / 20) * PI
        return [Math.cos(a) * (RT + 0.02), Math.sin(a) * 0.3 + 0.02, H0 - 0.05 - Math.sin(a) * 0.27]
      }),
      0.009,
      STEEL,
      false,
      8
    )
    .tube(
      [
        [-0.06, 0.318, H0 - 0.315],
        [0.06, 0.318, H0 - 0.315],
      ],
      0.022,
      INK,
      false,
      10
    )
  const Hard = hard.mesh()
  const Lid = new Shape()
    .lathe(
      [
        [0.001, 0],
        [RT + 0.028, 0],
        [RT + 0.034, 0.012],
        [RT + 0.028, 0.034],
        [0.001, 0.034],
      ],
      NAVY,
      identity(),
      44
    )
    .mesh()
  const ball = new Shape().ball(r, [0.96, 0.87, 0.6])
  const path = ballSeam(r + 0.0005, 0.4, 72)
  const st = new Shape().tube(path, 0.0036, EMBER, true, 5)
  path.forEach((p, i) => {
    if (i % 2) return
    const n = unit(p)
    const t = unit(sub(path[(i + 1) % 72], p))
    const s = cross(n, t)
    st.tube(
      [add(p, mul(s, -0.014)), mul(n, r + 0.002), add(p, mul(s, 0.014))],
      0.0034,
      EMBER,
      false,
      5
    )
  })
  const shade = new Shape()
  const P8 = 8
  const RIBS = 6
  for (const s of [1, -1]) {
    for (let k = 0; k < P8; k++) {
      const base = shade.positions.length
      const A = (k / P8) * PI * 2
      const W = (PI * 2) / P8
      for (let j = 0; j <= 5; j++) {
        for (let i = 0; i <= RIBS; i++) {
          const a = A + (i / RIBS) * W
          const q = j / 5
          const sag = 1 - 0.06 * q * Math.sin((i / RIBS) * PI)
          shade.vertex(
            [
              Math.cos(a) * 0.46 * q * sag,
              Math.sin(a) * 0.46 * q * sag,
              0.2 * (1 - q ** 1.7) + (s - 1) * 0.004,
            ],
            mul(unit([Math.cos(a) * 0.45 * q, Math.sin(a) * 0.45 * q, 1]), s),
            mul(k % 2 ? CREAM : BLUE, s > 0 ? 1 : 0.8)
          )
        }
      }
      for (let j = 0; j < 5; j++) {
        for (let i = 0; i < RIBS; i++) {
          const a = base + j * (RIBS + 1) + i
          const b = a + RIBS + 1
          if (s > 0) {
            shade.indices.push(a, b, a + 1, a + 1, b, b + 1)
          } else {
            shade.indices.push(a, a + 1, b, a + 1, b + 1, b)
          }
        }
      }
    }
  }
  const Shade = shade.ball(0.028, EMBER, translate(0, 0, 0.215)).mesh()
  const Pole = new Shape()
    .tube(
      [
        [0, 0, 0],
        [0, 0, 1.32],
      ],
      0.017,
      STEEL,
      false,
      10
    )
    .lathe(
      [
        [0.001, 0],
        [0.13, 0],
        [0.13, 0.02],
        [0.04, 0.05],
        [0.001, 0.05],
      ],
      IRON,
      identity(),
      24
    )
    .mesh()
  const POLE = translate(-0.42, 0.38, 0)
  const flap = spring()
  const Ball = ball.mesh()
  const Stitch = st.mesh()
  const Cup = new Shape()
    .lathe(
      [
        [0.001, 0],
        [0.062, 0],
        [0.08, 0.2],
        [0.088, 0.205],
        [0.088, 0.225],
        [0.001, 0.228],
      ],
      (i) => (i > 1 ? CREAM : BLUE),
      identity(),
      24
    )
    .tube(
      [
        [0.01, 0, 0.2],
        [0.03, 0, 0.33],
        [0.075, 0, 0.36],
      ],
      0.011,
      EMBER,
      false,
      8
    )
    .mesh()
  const floor = floorLine(stage, 0.95)
  const HOME: Vec3[] = []
  for (let k = 0; k < 4; k++) {
    const a = k * 1.571 + 0.5
    HOME.push([Math.cos(a) * 0.14, Math.sin(a) * 0.14, 0.125])
  }
  for (let k = 0; k < 4; k++) {
    const a = k * 1.571 + 1.28
    HOME.push([Math.cos(a) * 0.165, Math.sin(a) * 0.165, 0.29])
  }
  for (let k = 0; k < 4; k++) {
    const a = k * 1.571 + 0.5
    HOME.push([Math.cos(a) * 0.18, Math.sin(a) * 0.18, 0.455])
  }
  const balls = HOME.map((p, i) =>
    Object.assign(new Loose(p.slice() as Vec3, r, 0.55, 0.9), {
      out: false,
      shake: spring(),
      due: 0,
      M: chain(rotateZ(i * 2.1), rotateX(i * 1.3)),
    })
  )
  // the cushion, with the seat somebody has worn into it
  const press = spring()
  /** Where on the cushion the finger is. */
  const pushedAt: [number, number] = [0, 0]
  const lid = spring()
  let hand: null | { y: number; t: number } = null
  let pressTo = 0
  let cushionMesh: Mesh
  let cushionKey = ''
  let wonAt = 0
  let backSince = 0
  let backFrom: Vec3[] = []
  let taps = 0
  const PR = RT + 0.012
  const worn = (x: number, y: number) =>
    Math.exp(-(((x / 0.215) ** 2 + ((y + 0.01) / 0.165) ** 2) ** 2))
  const top = (x: number, y: number) => {
    const q = Math.hypot(x, y) / PR
    const seat = worn(x, y)
    const hole = Math.exp(-(((x - pushedAt[0]) ** 2 + (y - pushedAt[1]) ** 2) / 0.016))
    return Math.max(
      0.012,
      0.165 * (1 - q ** 7) * (1 - 0.35 * clamp(press.x, -0.5, 1)) -
        0.06 * seat * (1 - clamp(-press.x)) -
        0.085 * hole * clamp(press.x)
    )
  }
  const cushion = () => {
    const k = press.x.toFixed(3) + pushedAt
    if (k === cushionKey) return
    cushionKey = k
    const g = new Shape()
    const n = 44
    const m = 18
    const base = 0
    for (let j = 0; j <= m; j++) {
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * PI * 2
        const q = PR * (j / m) ** 0.72
        const x = Math.cos(a) * q
        const y = Math.sin(a) * q
        const e = 0.012
        const nn =
          j === m
            ? ([Math.cos(a), Math.sin(a), 0.1] as Vec3)
            : ([
                -(top(x + e, y) - top(x - e, y)) / (2 * e),
                -(top(x, y + e) - top(x, y - e)) / (2 * e),
                1,
              ] as Vec3)
        g.vertex(
          [x, y, j === m ? 0 : top(x, y)],
          unit(nn),
          mul(EMBER, 1 - 0.15 * ease((worn(x, y) - 0.2) / 0.6) * (j === m ? 0 : 1))
        )
      }
    }
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < n; i++) {
        const a = base + j * (n + 1) + i
        const b = a + n + 1
        g.indices.push(a, b, a + 1, a + 1, b, b + 1)
      }
    }
    cushionMesh = g.mesh(cushionMesh)
  }
  const burst = (now: number, power: number) => {
    wonAt = now
    lid.v = 9
    host.hit('metal', 2.6, 1.8)
    host.hit('pop', 3, 1.4)
    if (!host.calm) flap.v = -1.3
    host.payoff()
    balls.forEach((b, i) => {
      if (i < 5) {
        b.shake.v = 1
        return
      }
      const a = i * 2.4 + 0.4
      b.out = true
      b.due = now + (i - 5) * 55
      b.p = [HOME[i][0] * 0.6, HOME[i][1] * 0.6, H0 - 0.1]
      b.v = host.calm
        ? [Math.cos(a) * 0.9, -0.5 - rand() * 0.3, 1.6]
        : [Math.cos(a) * (0.55 + rand() * 0.3), -0.42 - rand() * 0.3, 2.5 + rand() * power]
      b.w = [6, 3, 1]
    })
  }
  return {
    camera: { yaw: -0.2, pitch: 0.46, middle: [-0.06, 0, 0.66], width: 1.6, height: 1.95 },
    down(x, y) {
      if (backSince) return
      hand = { y, t: host.now() }
      host.hit('soft', 1.4)
      pressTo = 0.55
      const p = stage.onFloor(x, y, H0 + 0.1)
      const q = Math.hypot(p[0], p[1])
      const m = q > 0.2 ? 0.2 / q : 1
      pushedAt[0] = p[0] * m
      pushedAt[1] = p[1] * m
    },
    move(_, y) {
      if (hand) pressTo = clamp(0.55 + (y - hand.y) / 110, 0.2, 1)
    },
    up() {
      if (!hand) return
      const now = host.now()
      const held = now - hand.t > 280
      const d = pressTo
      hand = null
      pressTo = 0
      press.v -= 5
      if (wonAt) {
        return
      }
      if (d > 0.72 || held || ++taps > 1) {
        taps = 0
        burst(now, 0.6 + d * 0.5)
      } else {
        lid.v = 1.8
        balls.forEach((b, i) => (b.shake.v = 0.5 + (i % 3) * 0.15))
      }
    },
    step(dt, now) {
      const h = Math.min(dt, 0.022)
      springTo(flap, 0, 90, host.calm ? 20 : 4, h)
      springTo(press, hand ? pressTo : 0, 240, host.calm ? 30 : hand ? 20 : 9, h)
      const open =
        wonAt && !backSince ? now - wonAt < 620 : backSince ? now - backSince < 900 : false
      if (open) {
        springTo(lid, 1.25, 150, host.calm ? 24 : 14, h)
      } else {
        lid.v -= 16 * h
        lid.x += lid.v * h
        if (lid.x < 0) {
          if (lid.v < -1) {
            host.hit('metal', -lid.v * 0.6, 1.8)
            press.v += 2.5
          }
          lid.x = 0
          lid.v = lid.v < -1 && !host.calm ? -lid.v * 0.22 : 0
        }
      }
      balls.forEach((b) => {
        if (!b.out) {
          b.shake.v -= 6 * h
          b.shake.x += b.shake.v * h
          if (b.shake.x < 0) {
            b.shake.x = 0
            b.shake.v = 0
          }
          return
        }
        if (backSince || now < b.due) return
        b.step(h, 6, 0.6)
        host.hit('leather', b.thud, 0.7)
        const p = b.p
        const q = Math.hypot(p[0], p[1])
        const min = RT + r
        if (p[2] < H0 && q < min && b.v[2] < 0) {
          const f = min / (q || 1)
          p[0] *= f
          p[1] *= f
          b.v[0] += p[0] * 0.4
          b.v[1] += p[1] * 0.4
        }
        p[1] = clamp(p[1], -0.72, 0.5)
      })
      for (let i = 5; i < 12; i++) {
        for (let j = i + 1; j < 12; j++) {
          const a = balls[i]
          const b = balls[j]
          if (!a.out || !b.out || backSince) continue
          const d = sub(b.p, a.p)
          const l = lengthOf(d) || 1e-6
          if (l < 2 * r) {
            const m = mul(d, (2 * r - l) / l / 2)
            a.p = sub(a.p, m)
            b.p = add(b.p, m)
            a.v = add(a.v, mul(m, -5))
            b.v = add(b.v, mul(m, 5))
          }
        }
      }
      if (wonAt && !backSince && !hand && now - wonAt > STAY) {
        backSince = now
        backFrom = balls.map((b) => b.p.slice() as Vec3)
        host.rest()
      }
      if (backSince) {
        const t = (now - backSince) / 1000
        balls.forEach((b, i) => {
          if (!b.out) return
          const u = clamp((t - 0.12 - (i - 5) * 0.06) / 0.55)
          b.p = add(lerp(backFrom[i], HOME[i], ease(u)), [0, 0, Math.sin(u * PI) * 0.62])
        })
        if (t > 1.35) {
          backSince = 0
          wonAt = 0
          balls.forEach((b, i) => {
            b.out = false
            b.p = HOME[i].slice() as Vec3
          })
        }
      }
    },
    draw() {
      floor()
      const pose = (b: (typeof balls)[0]) =>
        b.out
          ? multiply(translate(...b.p), b.M)
          : multiply(translate(b.p[0], b.p[1], b.p[2] + b.shake.x), b.M)
      const show = (b: (typeof balls)[0]) => {
        const m = pose(b)
        stage.draw(Ball, m, { edge: 1.4 })
        stage.draw(Stitch, m, { edge: 0 })
      }
      balls.filter((b) => !b.out).forEach(show)
      stage.draw(Hard)
      stage.draw(Cup, translate(0.56, -0.12, 0))
      stage.draw(Pole, POLE)
      stage.draw(Shade, chain(POLE, translate(0.02, 0, 1.3), rotateY(0.3 + flap.x), rotateX(0.1)))
      const L = chain(translate(0, RT, H0), rotateX(-lid.x), translate(0, -RT, 0))
      stage.draw(Lid, L)
      cushion()
      stage.draw(cushionMesh, multiply(L, translate(0, 0, 0.034)), { glint: 0 })
      balls.filter((b) => b.out).forEach(show)
      stage.draw(Glass, identity(), { glass: 0.2 })
    },
  }
}
