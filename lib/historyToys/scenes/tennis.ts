import { NAVY, INK, STEEL, EMBER, CREAM, BLUE } from '../colors'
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
  type Mat4,
} from '../space'
import { Shape } from '../shape'
import { springTo, Loose, STAY } from '../motion'
import { roundedRect, ballSeam } from '../curves'
import { plate, floorLine } from '../parts'
import { Cords } from '../cords'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

const tennisBall = (r: number) => ({
  felt: new Shape().ball(r, EMBER),
  line: new Shape().tube(ballSeam(r + 0.0005, 0.44), r * 0.055, CREAM, true, 6),
})
/** Tennis: the balls are the chair's feet. Pull all four off, or tap them. */
export function tennis(stage: Stage, host: ToyHost): Toy {
  const r = 0.098
  const UP = 0.128
  const FX = 0.27
  const FY = 0.24
  const body = new Shape()
  const feet: Vec3[] = [
    [-FX, -FY, 0],
    [FX, -FY, 0],
    [-FX, FY, 0],
    [FX, FY, 0],
  ]
  for (const s of [-1, 1]) {
    body
      .tube(
        [
          [s * FX, -FY, 0],
          [s * 0.215, -0.19, 0.53],
          [s * 0.21, -0.12, 0.56],
          [s * 0.21, 0.1, 0.56],
          [s * 0.21, 0.19, 0.53],
          [s * FX, FY, 0],
        ],
        0.021,
        STEEL,
        false,
        12
      )
      .tube(
        [
          [s * 0.21, 0.12, 0.55],
          [s * 0.2, 0.22, 0.64],
          [s * 0.195, 0.285, 1.04],
        ],
        0.021,
        STEEL,
        false,
        12
      )
  }
  plate(
    body,
    roundedRect(0.275, 0.255, 0.07),
    -0.024,
    0.024,
    NAVY,
    chain(translate(0, -0.01, 0.59))
  )
  plate(
    body,
    roundedRect(0.26, 0.15, 0.06),
    -0.02,
    0.02,
    NAVY,
    chain(translate(0, 0.26, 0.98), rotateX(PI / 2 - 0.16))
  )
  // the racket leans on the corner of the seat, clear of every ball
  const oval = Array.from({ length: 40 }, (_, i): Vec3 => {
    const a = (i / 40) * PI * 2
    return [Math.cos(a) * 0.15, 0, 0.56 + Math.sin(a) * 0.19]
  })
  const racket = new Shape()
    .tube(oval, 0.016, CREAM, true, 10)
    .tube(
      [
        [-0.085, 0, 0.405],
        [-0.02, 0, 0.27],
        [-0.012, 0, 0.2],
      ],
      0.013,
      CREAM,
      false,
      8
    )
    .tube(
      [
        [0.085, 0, 0.405],
        [0.02, 0, 0.27],
        [0.012, 0, 0.2],
      ],
      0.013,
      CREAM,
      false,
      8
    )
    .tube(
      [
        [0, 0, 0.24],
        [0, 0, 0.012],
      ],
      0.026,
      INK,
      false,
      12
    )
    .lathe(
      [
        [0.001, 0],
        [0.032, 0],
        [0.032, 0.022],
        [0.026, 0.026],
      ],
      BLUE,
      identity(),
      14
    )
  const Body = body.mesh()
  const Racket = racket.mesh()
  const tb = tennisBall(r)
  const Felt = tb.felt.mesh()
  const Line = tb.line.mesh()
  const floor = floorLine(stage, 0.82)
  const strings = new Cords(stage)
  for (let i = -3; i <= 3; i++) {
    const t = i / 4
    const w = Math.sqrt(1 - t * t)
    strings.add([t * 0.15, 0, 0.56 - 0.19 * w], [t * 0.15, 0, 0.56 + 0.19 * w], 0.0032)
  }
  for (let i = -4; i <= 4; i++) {
    const t = i / 5
    const w = Math.sqrt(1 - t * t)
    strings.add([-0.15 * w, 0, 0.56 + 0.19 * t], [0.15 * w, 0, 0.56 + 0.19 * t], 0.0032)
  }
  const balls = feet.map((f, i) =>
    Object.assign(new Loose([f[0], f[1], r], r, 0.72, 0.7), {
      on: true,
      M: chain(rotateZ(i * 1.7 + 0.6), rotateX(0.9 + i)),
    })
  )
  const z = { x: UP, v: 0 }
  const roll = { x: 0, v: 0 }
  const tip = { x: 0, v: 0 }
  const jump = { x: 0, v: 0 }
  let held = -1
  let goal: Vec3 = [0, 0, 0]
  let grabY = 0
  let fingerSpeed: Vec3 = [0, 0, 0]
  let lastGoal: Vec3 = [0, 0, 0]
  let wonAt = 0

  let backSince = 0
  let backFrom: Vec3[] = []
  let hops = 0
  const seat = (): Mat4 => chain(translate(0, 0, z.x), rotateY(roll.x), rotateX(tip.x))
  const off = () => balls.filter((b) => !b.on).length
  const pop = (i: number, v: Vec3) => {
    const b = balls[i]
    b.on = false
    b.v = v
    z.v += 0.25
    host.hit('pop', 1.6)
  }
  return {
    camera: {
      yaw: -0.5,
      pitch: 0.26,
      middle: [0.13, -0.07, 0.62] as Vec3,
      width: 1.5,
      height: 1.72,
    },
    down(x: number, y: number) {
      if (backSince) return
      let m = 46
      balls.forEach((b, i) => {
        const d = stage.distanceFrom(b.p, x, y)
        if (d < m) {
          m = d
          held = i
        }
      })
      if (held >= 0) {
        grabY = balls[held].p[1]
        goal = stage.onWall(x, y, grabY)
        lastGoal = goal
        fingerSpeed = [0, 0, 0]
        return
      }
      z.v += 1.3
      jump.v += 1.2
      host.hit('wood', 1)
      roll.v += hops % 2 ? 1.2 : -1.2
      hops++
      const i = [1, 0, 2, 3].find((k) => balls[k].on)
      if (i !== undefined) pop(i, [Math.sign(feet[i][0]) * 0.8, i < 2 ? -0.35 : 0.2, 1.5])
    },
    move(x: number, y: number) {
      if (held < 0) return
      const w = stage.onWall(x, y, grabY)
      goal = [clamp(w[0], -0.72, 0.72), grabY, clamp(w[2], r, 1.35)]
      fingerSpeed = lerp(fingerSpeed, mul(sub(goal, lastGoal), 60), 0.35)
      lastGoal = goal
      const f = feet[held]
      const b = balls[held]
      if (b.on && lengthOf(sub(goal, [f[0], f[1], r])) > 0.17) pop(held, [0, 0, 0])
    },
    up() {
      if (held < 0) return
      const b = balls[held]
      const i = held
      held = -1
      if (b.on) return pop(i, [Math.sign(feet[i][0]) * 0.8, i < 2 ? -0.3 : 0.2, 1.4])
      const l = lengthOf(fingerSpeed)
      const m = l > 2.6 ? 2.6 / l : 1
      b.v = mul(fingerSpeed, m)
    },
    step(dt: number, now: number) {
      const h = Math.min(dt, 0.022)
      const H = balls.map((b) => (b.on ? UP : 0.012))
      const c = host.calm ? 26 : 7
      springTo(z, (H[0] + H[1] + H[2] + H[3]) / 4, 260, c + 4, h)
      springTo(roll, (H[0] + H[2] - H[1] - H[3]) / (4 * FX), 230, c, h)
      springTo(tip, (H[2] + H[3] - H[0] - H[1]) / (4 * FY), 230, c, h)
      jump.v -= 8 * h
      jump.x += jump.v * h
      if (jump.x < 0) {
        jump.x = 0
        host.hit('wood', -jump.v * 1.6, 1.6)
        jump.v = jump.v < -0.6 ? -jump.v * 0.3 : 0
      }
      // no leg goes through the floor
      const S = seat()
      let low = 0
      feet.forEach((f) => (low = Math.max(low, 0.012 - apply(S, f)[2])))
      z.x += low
      balls.forEach((b, i) => {
        if (b.on) {
          const f = apply(seat(), feet[i])
          const q: Vec3 = [f[0], f[1], Math.max(r, f[2] - 0.03)]
          b.p = held === i ? add(q, mul(sub(goal, q), 0.35)) : q
          return
        }
        if (backSince) return
        if (held === i) {
          b.p = lerp(b.p, goal, Math.min(1, h * 26))
          b.v = [0, 0, 0]
          return
        }
        b.step(h, 6.4, 0.56)
        host.hit('ball', b.thud, 0.7)
        b.p[1] = clamp(b.p[1], -0.28, 0.62)
      })
      // loose balls keep out of each other
      for (let i = 0; i < 4; i++) {
        for (let j = i + 1; j < 4; j++) {
          const a = balls[i]
          const b = balls[j]
          if (a.on || b.on || backSince) continue
          const d = sub(b.p, a.p)
          const l = lengthOf(d) || 1e-6
          if (l < 2 * r) {
            const m = mul(d, (2 * r - l) / l / 2)
            a.p = sub(a.p, m)
            b.p = add(b.p, m)
            a.v = add(a.v, mul(m, -6))
            b.v = add(b.v, mul(m, 6))
          }
        }
      }
      if (!wonAt && !backSince && off() === 4 && held < 0) {
        wonAt = now

        jump.v = 1.3
        if (!host.calm) balls.forEach((b, i) => (b.v = [b.v[0], b.v[1], 2 + (i % 2) * 0.5]))
        host.payoff()
      }
      if (wonAt && !backSince && held < 0 && now - wonAt > STAY) {
        backSince = now
        backFrom = balls.map((b) => b.p.slice() as Vec3)
        host.rest()
      }
      if (backSince) {
        const t = (now - backSince) / 800
        balls.forEach((b, i) => {
          const q: Vec3 = [feet[i][0], feet[i][1], r]
          const p = lerp(backFrom[i], q, ease(t))
          const d = sub(p, b.p)
          if (lengthOf(d) > 1e-5)
            b.M = multiply(rotateAbout([-d[1], d[0], 0.0001], lengthOf(d) / r), b.M)
          b.p = p
        })
        if (t > 0.72 && t < 0.8) z.v = Math.max(z.v, 1.5)
        if (t >= 1) {
          balls.forEach((b) => {
            b.on = true
            b.v = [0, 0, 0]
          })
          backSince = 0
          wonAt = 0
        }
      }
    },
    draw() {
      floor()
      const S = seat()
      stage.draw(Body, S)
      const m = chain(
        translate(0.612, -0.445, 0.006),
        rotateZ(-0.5),
        rotateY(-0.26 - (UP - z.x) * 0.3),
        scale(1.2)
      )
      stage.draw(Racket, m)
      strings.draw(m, 0.8)
      for (const b of balls) {
        stage.draw(Felt, b.at)
        stage.draw(Line, b.at, { edge: 0 })
      }
    },
  }
}
