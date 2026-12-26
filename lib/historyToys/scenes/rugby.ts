import { NAVY, INK, STEEL, EMBER, CREAM } from '../colors'
import {
  PI,
  add,
  mul,
  clamp,
  mix,
  ease,
  identity,
  translate,
  rotateX,
  rotateY,
  rotateZ,
  chain,
  apply,
  between,
  type Vec3,
  type Mat4,
} from '../space'
import { Shape } from '../shape'
import { springTo, STAY, type Spring } from '../motion'
import { floorLine } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Rugby: the posts hold a swing with the ball on it. Push the swing high enough and the ball flies between them. */
export function rugby(stage: Stage, host: ToyHost): Toy {
  const W = 0.55
  const BAR = 1.08
  const A = 0.17
  const L = 0.28
  const SEAT = 0.34
  const SIT = SEAT + 0.02 + A
  const G = 9
  const FLY = 7.5
  const posts = new Shape()
  for (const s of [-1, 1]) {
    posts
      .tube(
        [
          [s * W, 0, 0],
          [s * W, 0, 1.98],
        ],
        0.03,
        CREAM
      )
      .lathe(
        [
          [0.001, 0],
          [0.085, 0],
          [0.092, 0.02],
          [0.092, 0.48],
          [0.08, 0.5],
          [0.001, 0.5],
        ],
        EMBER,
        translate(s * W, 0, 0),
        26
      )
  }
  posts.tube(
    [
      [-W, 0, BAR],
      [W, 0, BAR],
    ],
    0.028,
    CREAM
  )
  const seat = new Shape().box([0, 0, SEAT], [0.35, 0.115, 0.02], [0.86, 0.7, 0.48])
  for (const s of [-1, 1]) {
    seat
      .tube(
        [
          [s * 0.315, 0, SEAT + 0.01],
          [s * 0.315, 0, BAR],
        ],
        0.011,
        STEEL,
        false,
        8
      )
      .tube(
        Array.from({ length: 16 }, (_, i): Vec3 => [
          s * 0.315,
          Math.cos((i / 16) * PI * 2) * 0.04,
          BAR + Math.sin((i / 16) * PI * 2) * 0.04,
        ]),
        0.011,
        STEEL,
        true,
        8
      )
  }
  const n = 44
  const ball = new Shape().lathe(
    Array.from({ length: n + 1 }, (_, i): [number, number] => {
      const t = -PI / 2 + (i / n) * PI
      return [Math.max(0.001, A * Math.cos(t) ** 0.92), L * Math.sin(t)]
    }),
    (i) => (i < 12 || i > n - 13 ? NAVY : i < 14 || i > n - 15 ? EMBER : CREAM),
    identity(),
    44
  )
  const lines = new Shape()
  for (let k = 0; k < 4; k++) {
    const a = PI / 4 + (k * PI) / 2
    lines.tube(
      Array.from({ length: 25 }, (_, i): Vec3 => {
        const t = -1.4 + (i / 24) * 2.8
        const q = A * 1.004 * Math.cos(t) ** 0.92
        return [q * Math.cos(a), q * Math.sin(a), L * 1.004 * Math.sin(t)]
      }),
      0.0045,
      INK,
      false,
      6
    )
  }
  const Posts = posts.mesh()
  const Seat = seat.mesh()
  const Ball = ball.mesh()
  const Lines = lines.mesh()
  const floor = floorLine(stage, 0.95)
  const swingAngle: Spring = { x: 0, v: 0 }
  let hold: null | { x: number; a: number; far: number } = null
  let swingTo = 0
  let taps = 0
  /** Which way a tap pushes, until the ball goes. */
  let shoveWay = 0
  let flewAt = 0
  let wonAt = 0

  let backSince = 0
  let ballAt: Vec3 = [0, 0, 0]
  let ballSpeed: Vec3 = [0, 0, 0]
  let flewFrom: Vec3 = [0, 0, 0]
  let spin = 0
  let spinSpeed = 0
  /** 1 once the ball lies flat. */
  let level = 0
  let leftSide = 1
  let bumps = 0
  let way = 1
  let creak = 0
  const swing = (): Mat4 =>
    chain(translate(0, 0, BAR), rotateX(swingAngle.x), translate(0, 0, -BAR))
  const launch = (now: number) => {
    flewAt = now
    shoveWay = 0
    host.hit('leather', 2.6)
    host.hit('air', 3)
    ballAt = apply(swing(), [0, 0, SIT])
    flewFrom = ballAt
    way = -Math.sign(ballAt[1]) || 1
    ballSpeed = [host.calm ? 0 : way * 0.24, way * 1.15, host.calm ? 0 : 3.7]
    spin = 0
    level = 0
    bumps = 0
    spinSpeed = -way * 9
    leftSide = ballAt[1]
    swingAngle.v *= 0.5
  }
  const shove = () => {
    const s = Math.sign(swingAngle.v || -swingAngle.x) || 1
    shoveWay = s
    swingAngle.v =
      s * Math.sqrt(Math.max(0, 2 * G * (Math.cos(swingAngle.x) - Math.cos(1.4)))) * 1.12
  }
  const score = (now: number) => {
    wonAt = now

    host.payoff()
  }
  return {
    camera: { yaw: -0.6, pitch: 0.17, middle: [0, 0, 0.97] as Vec3, width: 1.62, height: 2.16 },
    down(x: number, y: number) {
      if (flewAt || shoveWay) return
      hold = { x, a: swingAngle.x, far: 0 }
      host.hit('creak', 0.7)
      swingTo = swingAngle.x
      void y
    },
    move(x: number) {
      if (!hold) return
      hold.far = Math.max(hold.far, Math.abs(x - hold.x))
      swingTo = clamp(hold.a - (x - hold.x) / 95, -1.05, 1.05)
    },
    up() {
      if (!hold) return
      const h = hold
      hold = null
      if (h.far < 9) {
        taps++
        if (taps > 2) return shove()
        swingAngle.v += (Math.sign(swingAngle.v) || 1) * (host.calm ? 0.5 : 1.3)
        return
      }
      if (Math.abs(swingAngle.x) > 0.5 || Math.abs(swingTo) > 0.6) shove()
    },
    step(dt: number, now: number) {
      const h = dt / 3
      for (let i = 0; i < 3; i++) {
        if (hold && hold.far >= 9) {
          springTo(swingAngle, swingTo, 260, 26, h)
        } else {
          const s = Math.sign(swingAngle.x)
          swingAngle.v +=
            (-G * Math.sin(swingAngle.x) -
              swingAngle.v *
                (shoveWay ? 0 : host.calm ? 6 : flewAt ? 1.1 : mix(4, 0.35, host.idlePace()))) *
            h
          swingAngle.x += swingAngle.v * h
          if (
            s &&
            s !== Math.sign(swingAngle.x) &&
            Math.abs(swingAngle.v) > 0.5 &&
            now - creak > 300
          ) {
            creak = now
            host.hit('creak', Math.abs(swingAngle.v) * 0.8)
          }
        }
        if (shoveWay && !flewAt) {
          if (
            Math.sign(swingAngle.v) !== shoveWay &&
            Math.abs(swingAngle.x) > 0.2 &&
            Math.sign(swingAngle.x) === shoveWay
          ) {
            launch(now)
          } else if (host.calm ? shoveWay * swingAngle.x > 0.25 : shoveWay * swingAngle.x > 1.12)
            launch(now)
        }
      }
      if (!flewAt && !hold && !shoveWay && Math.abs(swingAngle.v) + Math.abs(swingAngle.x) < 0.09)
        swingAngle.v += Math.sin(host.idle() / 520) * 0.12 * dt * 9 * host.idlePace()
      if (flewAt && !backSince) {
        if (host.calm) {
          const t = clamp((now - flewAt) / 600)
          const e = ease(t)
          ballAt = [0, mix(flewFrom[1], way * 0.62, e), mix(flewFrom[2], A, e) + 3.6 * t * (1 - t)]
          level = e
          if (!wonAt && t > 0.5) score(now)
        } else if (bumps < 9) {
          ballSpeed[2] -= FLY * dt
          ballAt = add(ballAt, mul(ballSpeed, dt))
          spin += spinSpeed * dt
          level = clamp(level + dt * 4)
          if (!wonAt && leftSide * ballAt[1] <= 0) score(now)
          const up = Math.abs(Math.sin(spin))
          const r = mix(A, L, up)
          if (ballAt[2] < r && ballSpeed[2] < 0) {
            ballAt[2] = r
            bumps++
            const hit = -ballSpeed[2]
            if (hit > 0.7) {
              host.hit('ball', hit, 1.3)
              ballSpeed = [
                way * (bumps % 2 ? 1.15 : 0.5),
                ballSpeed[1] * 0.45,
                hit * (bumps === 1 ? 0.5 : 0.42),
              ]
              spinSpeed *= bumps === 1 ? -0.55 : 0.6
            } else {
              bumps = 9
            }
          }
          if (bumps >= 9) {
            ballSpeed = [0, 0, 0]
            spinSpeed = Math.round(spin / PI) * PI
          }
        } else {
          spin += (spinSpeed - spin) * Math.min(1, dt * 8)
          ballAt[2] += (A + (L - A) * Math.abs(Math.sin(spin)) - ballAt[2]) * Math.min(1, dt * 14)
          ballAt[0] = clamp(ballAt[0], -0.4, 0.4)
        }
        if (wonAt && now - wonAt > STAY && Math.abs(swingAngle.x) < 0.25) {
          backSince = now
          flewFrom = ballAt
          host.rest()
        }
      }
      if (backSince) {
        const t = clamp((now - backSince) / (host.calm ? 350 : 750))
        const e = ease(t)
        const g = apply(swing(), [0, 0, SIT])
        ballAt = [
          mix(flewFrom[0], g[0], e),
          mix(flewFrom[1], g[1], e),
          mix(flewFrom[2], g[2], e) + (host.calm ? 0.3 : 0.75) * t * (1 - t),
        ]
        level = 1 - e
        spin = Math.round(spin / PI) * PI
        if (t >= 1) {
          backSince = flewAt = wonAt = taps = level = spin = 0
          swingAngle.v += host.calm ? 0 : 0.7
        }
      }
    },
    draw() {
      floor()
      stage.draw(Posts)
      const S = swing()
      stage.draw(Seat, S)
      const m = flewAt
        ? chain(translate(...ballAt), rotateX(spin), rotateZ((level * PI) / 2), rotateY(PI / 2))
        : chain(S, translate(0, 0, SIT), rotateY(PI / 2))
      stage.draw(Ball, m)
      stage.draw(Lines, m, { edge: 0 })
    },
  }
}
