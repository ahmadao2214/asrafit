import { NAVY, INK, IRON, EMBER, CREAM, BLUE, WOOD, ASH } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
  unit,
  clamp,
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
import { spring, springTo, dice, Loose, STAY, type Spring } from '../motion'
import { roundedRect } from '../curves'
import { plate } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

type Bite = {
  m: Mesh
  x: number
  y: number
  r: number
  a: number
  hop: Spring
  loose: Loose | null
  from: Vec3 | null
  spin: number
  round?: boolean
}
/** Pickleball: the paddle is a cheese board. Flick it and it serves the ball that sat among the snacks. */
export function pickleball(stage: Stage, host: ToyHost): Toy {
  const rand = dice(5)
  const TH = 0.02
  const W = 0.4
  const L = 0.46
  const paddle = new Shape()
  const edge = roundedRect(W, L, 0.13, 9)
  const CHEDDAR: Vec3 = [0.97, 0.8, 0.5]
  plate(
    paddle,
    [
      ...edge,
      [-0.17, -L],
      [-0.085, -0.56],
      [-0.075, -0.62],
      [0.075, -0.62],
      [0.085, -0.56],
      [0.17, -L],
    ],
    -TH,
    TH,
    BLUE,
    identity(),
    CREAM
  )
  paddle
    .tube(
      [
        [0, -0.58, 0],
        [0, -0.96, 0],
      ],
      0.058,
      INK,
      false,
      14
    )
    .tube(
      [
        [0, -0.95, 0],
        [0, -0.985, 0],
      ],
      0.068,
      EMBER,
      false,
      16
    )
  for (let i = 0; i < 6; i++) {
    paddle.tube(
      [
        [-0.055, -0.64 - i * 0.055, 0.02],
        [0, -0.655 - i * 0.055, 0.06],
        [0.055, -0.67 - i * 0.055, 0.02],
      ],
      0.006,
      IRON,
      false,
      6
    )
  }
  const Paddle = paddle.mesh()
  // cheese, with the holes a pickleball player keeps seeing everywhere
  const wedge = new Shape()
  const dent = (g: Shape, p: Vec3, n: Vec3, r: number, c: Vec3) =>
    g.ball(r, c, multiply(between(p, add(p, mul(unit(n), 1))), scale(1, 1, 0.12)))
  plate(
    wedge,
    [
      [-0.16, -0.1],
      [0.17, -0.12],
      [0.02, 0.17],
    ],
    0,
    0.16,
    CHEDDAR,
    identity(),
    CHEDDAR,
    0.008
  )
  const HOLE = mul(CHEDDAR, 0.7)
  const front = unit([-0.06, -1, 0])
  for (const [x, z, r] of [
    [-0.09, 0.1, 0.03],
    [0.02, 0.055, 0.036],
    [0.11, 0.11, 0.024],
  ]) {
    dent(wedge, [x, -0.111 - (x - 0) * 0.06, z], front, r, HOLE)
  }
  dent(wedge, [0.02, 0.0, 0.16], [0, 0, 1], 0.03, HOLE)
  dent(wedge, [-0.07, -0.05, 0.16], [0, 0, 1], 0.02, HOLE)
  const cracker = new Shape().lathe(
    [
      [0.001, 0],
      [0.092, 0],
      [0.098, 0.008],
      [0.092, 0.018],
      [0.001, 0.018],
    ],
    ASH,
    identity(),
    22
  )
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05
    dent(cracker, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.018], [0, 0, 1], 0.0085, WOOD)
  }
  const grapes = new Shape()
  for (const [x, y, z] of [
    [0, 0, 0.045],
    [0.08, 0.02, 0.045],
    [-0.07, 0.04, 0.045],
    [0.02, 0.085, 0.045],
    [-0.04, -0.075, 0.045],
    [0.055, -0.065, 0.045],
    [0.01, 0.01, 0.115],
    [-0.03, 0.06, 0.105],
    [0.06, 0.05, 0.11],
  ]) {
    grapes.ball(0.047, NAVY, translate(x, y, z))
  }
  grapes.tube(
    [
      [0.01, 0.03, 0.14],
      [0.02, 0.05, 0.19],
      [0.06, 0.06, 0.2],
    ],
    0.009,
    WOOD,
    false,
    6
  )
  const cube = new Shape()
    .box([0, 0, 0.055], [0.055, 0.055, 0.055], CHEDDAR, identity(), 0.01)
    .tube(
      [
        [0, 0, 0.1],
        [0, 0, 0.29],
      ],
      0.006,
      ASH,
      false,
      6
    )
  plate(
    cube,
    [
      [0, -0.09],
      [0.13, -0.045],
      [0, 0],
    ],
    -0.004,
    0.004,
    EMBER,
    chain(translate(0.004, 0, 0.285), rotateX(PI / 2)),
    EMBER,
    0.001
  )
  const br = 0.105
  const pb = new Shape().ball(br, EMBER, translate(0, 0, br))
  for (let i = 0; i < 26; i++) {
    const z = 1 - ((i + 0.5) / 26) * 2
    const a = i * 2.39996
    const q = Math.sqrt(1 - z * z)
    const d: Vec3 = [q * Math.cos(a), q * Math.sin(a), z]
    dent(pb, add([0, 0, br], mul(d, br - 0.0015)), d, 0.019, INK)
  }
  const bite = (
    g: Shape | Mesh,
    x: number,
    y: number,
    a: number,
    r = 0.02,
    round = false
  ): Bite => ({
    m: g instanceof Shape ? g.mesh() : g,
    x,
    y,
    a,
    r,
    hop: spring(),
    loose: null,
    from: null,
    spin: 0,
    round,
  })
  const cm = cracker.mesh()
  const snacks: Bite[] = [
    bite(pb, 0.17, -0.19, 0.4, br, true),
    bite(wedge, -0.12, 0.17, 0.2),
    bite(cm, -0.27, -0.13, 0),
    bite(cm, -0.24, -0.22, 1),
    bite(cm, -0.17, -0.3, 2),
    bite(grapes, 0.24, 0.26, 0.3),
    bite(cube, 0.03, -0.02, 0.5),
    bite(cube, 0.27, 0.0, 0.2),
  ]
  const pball = snacks[0]
  snacks[3].hop.x = 0
  const boardHeight = spring(TH + 0.015)
  const tipForward = spring()
  const tipSideways = spring()
  let hand: null | { x: number; y: number; m: number } = null
  let liftTo = 0
  let leanTo = 0
  let wonAt = 0
  let backSince = 0
  let taps = 0

  let bounce: Spring | null = null
  const board = (): Mat4 =>
    chain(
      translate(0, 0, boardHeight.x),
      rotateZ(-0.5),
      translate(0, 0.1, 0),
      rotateX(tipForward.x),
      rotateY(tipSideways.x)
    )
  const shelf = (b: Bite) => (b === snacks[3] ? 0.012 : b === snacks[4] ? 0.024 : 0)
  const serve = (now: number, power: number) => {
    wonAt = now

    host.payoff()
    host.hit('wood', 2 + power)
    boardHeight.v = 2.4
    const B = board()
    for (const b of snacks) {
      const p = apply(B, [b.x, b.y, TH + shelf(b)])
      if (b === pball) {
        bounce = { x: 0.02, v: host.calm ? 1.5 : 3.1 }
        continue
      }
      const o = unit([p[0], p[1] * 0.6, 0])
      b.loose = new Loose([p[0], p[1], p[2] + 0.01], 0.004, 0.3, 5)
      b.loose.v = host.calm
        ? [o[0] * 0.75, o[1] * 0.5, 1.2]
        : [o[0] * (0.42 + rand() * 0.3), o[1] * 0.32, 2 + rand() * power]
      b.spin = host.calm ? 0 : (rand() - 0.5) * 9
    }
  }
  return {
    camera: { yaw: 0.06, pitch: 0.72, middle: [0, -0.1, 0.12], width: 1.54, height: 1.75 },
    down(x, y) {
      if (backSince) return
      hand = { x, y, m: 0 }
    },
    move(x, y) {
      if (!hand) return
      const dx = x - hand.x
      const dy = y - hand.y
      hand.m = Math.max(hand.m, Math.hypot(dx, dy))
      liftTo = clamp(-dy / 190, 0, 0.55)
      leanTo = clamp(dx / 260, -0.42, 0.42)
    },
    up() {
      if (!hand) return
      const far = liftTo
      host.hit('wood', 0.8, 0.8)
      const now = host.now()
      const tap = hand.m < 8
      hand = null
      liftTo = 0
      leanTo = 0
      if (wonAt) {
        if (bounce) bounce.v = Math.max(bounce.v, 1.5)
        host.hit('plastic', 1.5)
        boardHeight.v += 0.4
        return
      }
      if (far > 0.16 || (tap && ++taps > 2)) {
        taps = 0
        serve(now, 0.4 + far)
      } else {
        boardHeight.v += 0.8
        snacks.forEach((b, i) => (b.hop.v = 1 + ((i * 7) % 5) * 0.13))
      }
    },
    step(dt, now) {
      const h = Math.min(dt, 0.022)
      const c = host.calm ? 30 : 15
      springTo(boardHeight, TH + 0.015 + liftTo, 260, c, h)
      springTo(tipSideways, leanTo, 160, c, h)
      springTo(tipForward, liftTo * 0.35, 160, c, h)
      if (boardHeight.x < TH + 0.01) {
        boardHeight.x = TH + 0.01
        host.hit('wood', -boardHeight.v * 1.5)
        boardHeight.v = Math.abs(boardHeight.v) * 0.2
      }
      for (const b of snacks) {
        b.hop.v -= 7 * h
        b.hop.x += b.hop.v * h
        if (b.hop.x < 0) {
          b.hop.x = 0
          host.hit('wood', -b.hop.v, 0.45)
          b.hop.v = 0
        }
        if (b.loose && !backSince) {
          b.loose.step(h, 6, 0.6)
          host.hit('soft', b.loose.thud, 0.6)
          b.a += b.spin * h
          if (b.loose.p[2] <= 0.005) b.spin *= 1 - 8 * h
          // what lands on the paddle slides off it
          const p = b.loose.p
          const o = Math.hypot(p[0] * 0.9, p[1] - 0.02)
          if (p[2] < 0.3 && o < 0.66) {
            const k = (0.66 - o) * h * 9
            p[0] += (p[0] / (o || 1)) * k
            p[1] += ((p[1] - 0.02) / (o || 1)) * k * 0.7
            if (p[2] < TH * 2 && o < 0.58) p[2] = TH * 2
          }
        }
      }
      for (const a of snacks) {
        for (const b of snacks) {
          if (a.loose && b.loose && a !== b && !backSince) {
            const d = sub(b.loose.p, a.loose.p)
            const l = Math.hypot(d[0], d[1]) || 1e-3
            if (l < 0.19 && Math.abs(d[2]) < 0.1) {
              const k = ((0.19 - l) / l) * h * 5
              b.loose.p[0] += d[0] * k
              b.loose.p[1] += d[1] * k
            }
          }
        }
      }
      if (bounce) {
        bounce.v -= 6.4 * h
        bounce.x += bounce.v * h
        const k = Math.min(1, h * 3)
        pball.x += (0 - pball.x) * k
        pball.y += (0.02 - pball.y) * k
        if (bounce.x < 0) {
          bounce.x = 0
          const s = -bounce.v
          if (s > 0.35) {
            boardHeight.v -= s * 0.12
            host.hit('plastic', s * 1.3)
            bounce.v = s * (host.calm ? 0.4 : 0.8)
          } else {
            bounce.v = 0
          }
        }
      }
      if (wonAt && !backSince && !hand && now - wonAt > STAY) {
        backSince = now
        snacks.forEach(
          (b) => (b.from = b.loose ? (b.loose.p.slice() as Vec3) : [pball.x, pball.y, 0])
        )
        host.rest()
      }
      if (backSince) {
        const t = (now - backSince) / 1000
        if (bounce) {
          const k = ease(t / 0.5)
          pball.x = 0.17 * k
          pball.y = 0.02 - 0.21 * k
          bounce.x *= 0.8
        }
        if (t > 1.5) {
          backSince = 0
          wonAt = 0
          bounce = null
          snacks.forEach((b) => {
            b.loose = null
            b.from = null
            b.hop = spring()
          })
        }
      }
    },
    draw(now) {
      const B = board()
      stage.draw(Paddle, B)
      snacks.forEach((b, i) => {
        const lift = b === pball && bounce ? bounce.x : b.hop.x
        const on = chain(B, translate(b.x, b.y, TH + shelf(b) + lift), rotateZ(b.a))
        if (!b.loose) return stage.draw(b.m, on, { edge: 1.4 })
        let p = b.loose.p
        if (backSince && b.from) {
          const t = ease(((now - backSince) / 1000 - i * 0.09) / 0.7)
          const g = apply(on, [0, 0, 0])
          p = add(lerp(b.from, g, t), [0, 0, Math.sin(t * PI) * 0.3])
        }
        stage.draw(b.m, chain(translate(...p), rotateZ(b.a - 0.5)), { edge: 1.4 })
      })
    },
  }
}
