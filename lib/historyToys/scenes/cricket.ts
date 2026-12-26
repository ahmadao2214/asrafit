import { NAVY, EMBER, CREAM, BLUE, WOOD, BARK, ASH } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
  lengthOf,
  clamp,
  ease,
  lerp,
  identity,
  translate,
  scale,
  rotateX,
  rotateY,
  rotateZ,
  rotateAbout,
  multiply,
  chain,
  apply,
  type Vec3,
} from '../space'
import { Shape } from '../shape'
import { spring, springTo, Loose, STAY } from '../motion'
import { roundedRect } from '../curves'
import { plate, floorLine } from '../parts'
import { Cords } from '../cords'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Cricket: a cup of tea balances on the stumps. Bowl the ball at them and tea is over. */
export function cricket(stage: Stage, host: ToyHost): Toy {
  const HZ = 0.8
  const GAP = 0.135
  const rs = 0.034
  const Stump = new Shape()
    .lathe(
      [
        [0.001, 0.002],
        [rs, 0.09],
        [rs, 0.12],
        [rs, HZ - 0.05],
        [rs * 0.8, HZ - 0.035],
        [rs, HZ - 0.02],
        [rs * 0.8, HZ],
        [0.001, HZ + 0.004],
      ],
      ASH,
      identity(),
      20
    )
    .lathe(
      [
        [rs + 0.001, HZ * 0.55],
        [rs + 0.001, HZ * 0.78],
      ],
      EMBER,
      identity(),
      20
    )
    .mesh()
  const Bail = new Shape()
    .lathe(
      [
        [0.001, -0.068],
        [0.013, -0.066],
        [0.013, -0.045],
        [0.021, -0.03],
        [0.021, 0.03],
        [0.013, 0.045],
        [0.013, 0.066],
        [0.001, 0.068],
      ],
      WOOD,
      rotateY(PI / 2),
      12
    )
    .mesh()
  const cup = new Shape()
    .lathe(
      [
        [0.001, 0.02],
        [0.06, 0.02],
        [0.062, 0.035],
        [0.1, 0.07],
        [0.128, 0.13],
        [0.135, 0.2],
        [0.127, 0.2],
        [0.12, 0.175],
      ],
      CREAM,
      identity(),
      36
    )
    .lathe(
      [
        [0.121, 0.172],
        [0.001, 0.172],
      ].map(([a, b]) => [a, b] as [number, number]),
      BARK,
      identity(),
      30
    )
  cup
    .tube(
      [
        [0.122, 0, 0.17],
        [0.175, 0, 0.178],
        [0.2, 0, 0.14],
        [0.175, 0, 0.098],
        [0.112, 0, 0.085],
      ],
      0.013,
      CREAM,
      false,
      10
    )
    .lathe(
      [
        [0.1305, 0.142],
        [0.1345, 0.166],
      ],
      BLUE,
      identity(),
      36
    )
  const Cup = cup.mesh()
  const Saucer = new Shape()
    .lathe(
      [
        [0.001, 0],
        [0.08, 0],
        [0.095, 0.008],
        [0.225, 0.034],
        [0.228, 0.042],
        [0.1, 0.022],
        [0.001, 0.02],
      ],
      (i) => (i === 4 ? BLUE : CREAM),
      identity(),
      40
    )
    .mesh()
  const Biscuit = plate(new Shape(), roundedRect(0.062, 0.036, 0.012, 4), 0, 0.022, ASH).mesh()
  const TagM = plate(
    new Shape(),
    [
      [-0.026, -0.062],
      [0.026, -0.062],
      [0.026, -0.008],
      [0, 0],
      [-0.026, -0.008],
    ],
    -0.003,
    0.003,
    EMBER,
    rotateX(PI / 2),
    EMBER,
    0.001
  ).mesh()
  const br = 0.098
  const bg = new Shape().ball(br, EMBER)
  const sg = new Shape()
  for (const k of [-0.09, 0, 0.09]) {
    sg.tube(
      Array.from({ length: 40 }, (_, i): Vec3 => {
        const a = (i / 40) * PI * 2
        const q = Math.sqrt(1 - k * k) * (br + 0.0005)
        return [Math.cos(a) * q, Math.sin(a) * q, k * br]
      }),
      0.0032,
      CREAM,
      true,
      5
    )
  }
  const Ball = bg.mesh()
  const Seam = sg.mesh()
  const Drop = new Shape().ball(0.014, BARK).mesh()
  const floor = floorLine(stage, 0.9)
  const tagString = new Cords(stage)
  const steam = new Cords(stage)
  const Foot = plate(new Shape(), roundedRect(0.225, 0.085, 0.05), 0, 0.075, NAVY).mesh()
  const SPOT: Vec3 = [-0.5, -0.3, br]
  const ball = Object.assign(new Loose(SPOT.slice() as Vec3, br, 0.5, 1.1), {
    M: chain(rotateX(1.1), rotateZ(0.4), rotateX(0.5)),
  })
  const lift = spring()
  const tilt = spring()
  const rock = [spring(), spring()]
  const slosh = spring()
  const stump = { p: [0, 0, 0] as Vec3, v: [0, 0, 0] as Vec3, a: 0, w: 0, yaw: 0 }
  const bails = [-1, 1].map((s) => ({
    s,
    p: [s * GAP * 0.5, 0, HZ + 0.02] as Vec3,
    v: [0, 0, 0] as Vec3,
    a: 0,
    w: 0,
  }))
  let mode: 'still' | 'bowl' | 'out' | 'back' = 'still'
  let modeSince = 0
  let wonAt = 0
  let hand: null | 'ball' | 'cup' = null
  let grabbedY = 0
  /** How high the finger lifts the cup. */
  let liftTo = 0
  let grabOffset: Vec3 = [0, 0, 0]
  let fingerSpeed: Vec3 = [0, 0, 0]
  let lastFinger: Vec3 = [0, 0, 0]
  let bowledFrom: Vec3 = SPOT
  let drops: Loose[] = []
  /** The angle the stump landed at. */
  let landedAngle = 0
  /** Where everything lay when it set off back. */
  const lying = () => ({
    ball: ball.p,
    stump: stump.p,
    angle: stump.a,
    yaw: stump.yaw,
    bails: bails.map(({ p, a }) => ({ p, a })),
  })
  let backFrom = lying()
  const cupZ = () =>
    HZ +
    (mode === 'still' || mode === 'bowl'
      ? 0.038
      : mode === 'back'
        ? 0.038 * ease((host.now() - modeSince) / 900)
        : 0.004)
  const bowl = (now: number) => {
    if (mode !== 'still') return
    mode = 'bowl'
    modeSince = now
    bowledFrom = ball.p.slice() as Vec3
  }
  const hit = (now: number) => {
    mode = 'out'
    wonAt = now
    host.hit('leather', 3)
    host.hit('wood', 4)
    host.after(60, () => host.hit('wood', 2.4, 0.45))
    host.payoff()
    const c = host.calm
    stump.v = c ? [0.5, 0.5, 0.9] : [0.45, 0.42, 2.7]
    stump.w = c ? -3 : -11
    bails.forEach((b) => {
      b.v = c ? [b.s * 0.5, -0.2, 0.8] : [b.s * 0.75 + 0.1, -0.35, 2.3 + b.s * 0.3]
      b.w = b.s * 13
    })
    ball.v = [-0.5, -0.5, 0.9]
    lift.v = c ? 0.3 : 1.75
    tilt.v = c ? 0 : 2.2
    slosh.v = 5
    rock[0].v = -1.6
    rock[1].v = 1.6
    if (!c)
      drops = Array.from({ length: 6 }, (_, i) => {
        const d = new Loose([(i - 2.5) * 0.03, -0.05, HZ + 0.26], 0.014, 0, 9)
        d.v = [(i - 2.5) * 0.28, -0.3, 1.9 + (i % 3) * 0.3]
        return d
      })
  }
  return {
    camera: { yaw: -0.3, pitch: 0.24, middle: [0, 0, 0.56], width: 1.5, height: 1.6 },
    down(x, y) {
      if (mode === 'out') {
        lift.v = 0.7
        host.hit('china', 0.8)
        tilt.v += 1.2
        slosh.v += 2
        return
      }
      if (mode !== 'still') return
      if (stage.distanceFrom(ball.p, x, y) < 44) {
        hand = 'ball'
        grabOffset = sub(ball.p, stage.onWall(x, y, ball.p[1]))
        lastFinger = ball.p
        fingerSpeed = [0, 0, 0]
        return
      }
      if (stage.distanceFrom([0, 0, HZ + 0.14], x, y) < 62) {
        hand = 'cup'
        grabbedY = y
        liftTo = 0
        slosh.v += 1.5
        host.hit('china', 0.7)
        tilt.v += 0.8
        return
      }
      bowl(host.now())
    },
    move(x, y) {
      if (hand === 'ball') {
        const g = add(stage.onWall(x, y, lastFinger[1]), grabOffset)
        const p: Vec3 = [clamp(g[0], -0.72, 0.72), lastFinger[1], clamp(g[2], br, 1.3)]
        fingerSpeed = lerp(fingerSpeed, mul(sub(p, lastFinger), 60), 0.4)
        lastFinger = p
      }
      if (hand === 'cup') liftTo = clamp(stage.drag(0, y - grabbedY)[2], 0, 0.42)
    },
    up() {
      const w = hand
      hand = null
      liftTo = 0
      if (w === 'ball') {
        ball.v = [clamp(fingerSpeed[0], -2, 2), 0, clamp(fingerSpeed[2], -2, 2.2)]
        bowl(host.now())
      }
      if (w === 'cup' && lift.x < 0.03) lift.v = 0.6
    },
    step(dt, now) {
      const h = Math.min(dt, 0.022)
      const c = host.calm ? 26 : 5
      springTo(tilt, 0, 190, c, h)
      springTo(slosh, 0, 150, host.calm ? 24 : 3, h)
      rock.forEach((q) => springTo(q, 0, 260, host.calm ? 26 : 6, h))
      if (hand === 'cup') {
        springTo(lift, liftTo, 260, 24, h)
      } else {
        lift.v -= 7 * h
        lift.x += lift.v * h
        if (lift.x < 0) {
          if (lift.v < -0.5) {
            host.hit('china', -lift.v * 1.3)
            tilt.v += lift.v * 0.7
            slosh.v += 1.6
          }
          lift.x = 0
          lift.v = lift.v < -0.6 && !host.calm ? -lift.v * 0.32 : 0
        }
      }
      if (hand === 'ball') ball.p = lerp(ball.p, lastFinger, Math.min(1, h * 28))
      if (mode === 'bowl') {
        const t = (now - modeSince) / (host.calm ? 420 : 330)
        const e: Vec3 = [0, -rs - br, 0.4]
        const p = lerp(bowledFrom, e, t)
        p[2] = bowledFrom[2] + (e[2] - bowledFrom[2]) * t + Math.abs(Math.sin(clamp(t) * PI)) * 0.16
        ball.M = multiply(rotateAbout([1, 0.6, 0], -h * 22), ball.M)
        ball.p = p
        if (t >= 1) hit(now)
      }
      if (mode === 'out') {
        ball.step(h, 6, 0.7)
        host.hit('leather', ball.thud, 0.7)
        ball.p[1] = Math.max(-0.45, ball.p[1])
        const rest = -0.4 + rs + 0.4 * Math.abs(Math.cos(stump.a))
        stump.yaw += (1.15 - stump.yaw) * Math.min(1, h * 5)
        if (stump.w) {
          stump.v[2] -= 6 * h
          stump.p = add(stump.p, mul(stump.v, h))
          stump.a += stump.w * h
          if (stump.p[2] < rest && stump.v[2] < 0) {
            host.hit('wood', -stump.v[2], 1.3)
            stump.v = [0, 0, 0]
            stump.w = 0
            landedAngle = stump.a
          }
        } else {
          stump.a += (LIE_S(landedAngle) - stump.a) * Math.min(1, h * 12)
          stump.p[2] = rest
        }
        bails.forEach((b) => {
          if (b.p[2] <= 0.02 && b.v[2] <= 0) return
          b.v[2] -= 6 * h
          b.p = add(b.p, mul(b.v, h))
          b.a += b.w * h
          if (b.p[2] < 0.02) {
            b.p[2] = 0.02
            host.hit('wood', -b.v[2] * 0.6, 0.45)
            b.v = [0, 0, 0]
            b.a = Math.round(b.a / PI) * PI + b.s * 0.4
          }
        })
        drops.forEach((d) => d.step(h, 6))
        drops = drops.filter((d) => d.p[2] > 0.02)
        if (now - wonAt > STAY && !lift.x) {
          mode = 'back'
          modeSince = now
          backFrom = lying()
          host.rest()
        }
      }
      if (mode === 'back') {
        const t = ease((now - modeSince) / 900)
        const up = Math.sin(t * PI) * 0.35
        const A = Math.round(backFrom.angle / (PI * 2)) * PI * 2
        const p = lerp(backFrom.ball, SPOT, t)
        const d = sub(p, ball.p)
        if (lengthOf(d) > 1e-5)
          ball.M = multiply(rotateAbout([-d[1], d[0], 1e-4], lengthOf(d) / br), ball.M)
        ball.p = p
        stump.p = add(lerp(backFrom.stump, [0, 0, 0], t), [0, 0, up * 0.5])
        stump.a = backFrom.angle + (A - backFrom.angle) * t
        stump.yaw = backFrom.yaw * (1 - t)
        bails.forEach((b, i) => {
          b.p = add(lerp(backFrom.bails[i].p, [b.s * GAP * 0.5, 0, HZ + 0.02], t), [
            0,
            -up * 0.5,
            up * 0.3,
          ])
          b.a = backFrom.bails[i].a * (1 - t)
        })
        if (t >= 1) {
          mode = 'still'
          wonAt = 0
          stump.a = 0
          stump.v = [0, 0, 0]
          bails.forEach((b) => (b.a = 0))
          ball.v = [0, 0, 0]
          lift.v = 0.4
        }
      }
    },
    draw(now) {
      floor()
      stage.draw(Foot)
      for (const s of [-1, 1]) {
        stage.draw(Stump, chain(translate(s * GAP, 0, 0), rotateY(rock[s < 0 ? 0 : 1].x * 0.5)))
      }
      stage.draw(
        Stump,
        chain(
          translate(stump.p[0], stump.p[1], stump.p[2] + 0.4),
          rotateZ(stump.yaw),
          rotateX(stump.a),
          translate(0, 0, -0.4)
        )
      )
      bails.forEach((b) =>
        stage.draw(Bail, chain(translate(...b.p), rotateZ(b.a * 0.4), rotateY(b.a)), { edge: 1.3 })
      )
      const C = chain(
        translate(0, 0, cupZ() + lift.x),
        rotateY(tilt.x * 0.16),
        rotateX(tilt.x * 0.07),
        scale(1.12)
      )
      stage.draw(Saucer, C)
      const K = chain(C, rotateY(slosh.x * 0.03))
      stage.draw(Cup, K)
      stage.draw(Biscuit, chain(C, translate(-0.155, -0.1, 0.032), rotateZ(0.7), rotateY(0.12)))
      const e: Vec3[] = [
        [-0.03, -0.12, 0.18],
        [-0.032, -0.137, 0.2],
        [-0.034, -0.142, 0.14],
        [-0.034, -0.14, 0.12],
      ]
      const tg = chain(K, translate(...e[3]), rotateY(slosh.x * 0.12))
      for (let i = 1; i < 4; i++) {
        tagString.add(apply(K, e[i - 1]), apply(K, e[i]), 0.0036)
      }
      tagString.draw()
      stage.draw(TagM, tg, { edge: 1.2 })
      const top = apply(K, [0, 0, 0.22])
      for (const s of [-1, 0, 1]) {
        const P = (u: number): Vec3 => [
          top[0] +
            s * 0.05 +
            Math.sin(u * 5.5 + s * 1.6 - host.idle() / 620) * 0.024 * (0.4 + u) -
            tilt.x * u * 0.1,
          0,
          top[2] + 0.02 + u * (s ? 0.17 : 0.24),
        ]
        for (let i = 0; i < 12; i++) {
          steam.add(P(i / 12), P((i + 1) / 12), 0.0065 * Math.sin(((i + 0.8) / 13) * PI))
        }
      }
      steam.draw(identity(), 0.6)
      stage.draw(Ball, ball.at)
      stage.draw(Seam, ball.at, { edge: 0 })
      drops.forEach((d) => stage.draw(Drop, translate(...d.p), { edge: 0 }))
    },
  }
}
/** The nearest way for a tumbling stump to come to rest lying down. */
const LIE_S = (a: number) => Math.round((a - PI / 2) / PI) * PI + PI / 2
