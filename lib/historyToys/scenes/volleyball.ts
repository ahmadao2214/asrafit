import { NAVY, INK, IRON, STEEL, EMBER, CREAM, BLUE } from '../colors'
import {
  PI,
  add,
  mul,
  unit,
  clamp,
  ease,
  translate,
  rotateX,
  rotateY,
  rotateZ,
  chain,
  between,
  type Vec3,
} from '../space'
import { Shape, type Mesh } from '../shape'
import { spring, springTo, STAY } from '../motion'
import { smoothPath } from '../curves'
import { pillow, stripedTube, floorLine } from '../parts'
import { Cords } from '../cords'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Eighteen panels, three to a side of a cube, each its own color with a dark seam between. */
const volley = (r: number) => {
  const g = new Shape()
  const n = 9
  const ax: Vec3[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  for (let f = 0; f < 3; f++) {
    for (const s of [1, -1]) {
      const N = ax[f]
      const A = ax[(f + 1) % 3]
      const B = mul(ax[(f + 2) % 3], s)
      const q = (a: number, b: number) =>
        unit(add(mul(N, s), add(mul(A, Math.tan((a * PI) / 4)), mul(B, Math.tan((b * PI) / 4)))))
      for (let k = 0; k < 3; k++) {
        const base = g.positions.length
        for (let j = 0; j <= 3; j++) {
          for (let i = 0; i <= n; i++) {
            const d = q(-1 + (i / n) * 2, -1 + ((k + j / 3) / 3) * 2)
            g.vertex(mul(d, r), d, k === 1 ? BLUE : CREAM)
          }
        }
        for (let j = 0; j < 3; j++) {
          for (let i = 0; i < n; i++) {
            const a = base + j * (n + 1) + i
            const b = a + n + 1
            g.indices.push(a, a + 1, b + 1, a, b + 1, b)
          }
        }
      }
    }
  }
  return g
}
const volleySeams = (r: number) => {
  const g = new Shape()
  const ax: Vec3[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]
  for (let f = 0; f < 3; f++) {
    for (const s of [1, -1]) {
      for (const b of [-1, -1 / 3, 1 / 3]) {
        g.tube(
          Array.from({ length: 11 }, (_, i) =>
            mul(
              unit(
                add(
                  mul(ax[f], s),
                  add(
                    mul(ax[(f + 1) % 3], Math.tan(((-1 + i / 5) * PI) / 4)),
                    mul(ax[(f + 2) % 3], Math.tan((b * s * PI) / 4))
                  )
                )
              ),
              r
            )
          ),
          0.0042,
          INK,
          false,
          6
        )
      }
    }
  }
  return g
}
/** Volleyball: the ball naps in the net. Pull it down and let go, or tap, and it is up. */
export function volleyball(stage: Stage, host: ToyHost): Toy {
  const X = 0.62
  const TOP = 1.16
  const REST = 0.44
  const r = 0.19
  const posts = new Shape()
  for (const s of [-1, 1]) {
    posts
      .lathe(
        [
          [0.15, 0],
          [0.15, 0.03],
          [0.05, 0.05],
          [0.032, 0.07],
          [0.032, TOP + 0.06],
          [0.001, TOP + 0.075],
        ],
        (i) => (i < 2 ? IRON : NAVY),
        translate(s * (X + 0.03), 0, 0),
        26
      )
      .lathe(
        [
          [0.048, 0.34],
          [0.052, 0.35],
          [0.052, 0.8],
          [0.048, 0.81],
        ],
        EMBER,
        translate(s * (X + 0.03), 0, 0),
        22
      )
      .box([s * X, 0, TOP - 0.01], [0.03, 0.05, 0.03], STEEL)
  }
  const Posts = posts.mesh()
  const Ball = volley(r).mesh()
  const Seams = volleySeams(r + 0.0005).mesh()
  const floor = floorLine(stage, 0.95) // the nightcap: a cone that flops over, a rolled brim and a pom-pom
  const [cone, wide] = smoothPath(
    [
      [0, 0, 0.125],
      [0, 0, 0.18],
      [-0.015, -0.005, 0.235],
      [-0.06, -0.025, 0.275],
      [-0.12, -0.07, 0.275],
      [-0.165, -0.12, 0.23],
      [-0.185, -0.15, 0.17],
    ],
    [0.13, 0.118, 0.096, 0.073, 0.052, 0.034, 0.02],
    3
  )
  const Cap = stripedTube(cone, wide, (i) => (i % 4 < 2 ? STEEL : NAVY))
    .tube(
      Array.from({ length: 30 }, (_, i): Vec3 => {
        const a = (i / 30) * PI * 2
        return [Math.cos(a) * 0.13, Math.sin(a) * 0.13, 0.136]
      }),
      0.017,
      NAVY,
      true,
      12
    )
    .ball(0.05, EMBER, translate(-0.188, -0.155, 0.135))
    .mesh()
  const Pillow = pillow(0.17, 0.19, 0.07, STEEL).mesh()
  const cords = new Cords(stage)
  const sag = spring(REST + 4.6 / 150)
  const sway = spring()
  const ballHeight = spring(TOP - REST + r - 4.6 / 150)
  const spin = spring()
  let tape: Mesh | undefined
  let hand: null | { x: number; y: number } = null
  let pulled = 0
  let pulledSideways = 0
  let wonAt = 0
  let rising = false
  /** The ball lies in the net. */
  let inNet = true
  let taps = 0
  let capOffAt = -1
  let capBackAt = -1
  let spinTo = 0
  let capFrom: Vec3 = [0, 0, 0]
  const net = (u: number, v: number): Vec3 => {
    const f = 1 - u * u
    const w = 0.05 + 0.24 * Math.sqrt(Math.max(0, f))
    const load = Math.exp(-((u * u) / 0.08)) * 0.04
    return [
      u * X,
      sway.x * f + v * w,
      TOP - sag.x * f ** 0.9 + v * v * ((v < 0 ? 0.03 : 0.12) * f) - load * (1 - v * v),
    ]
  }
  const ball = (): Vec3 => [0, sway.x, ballHeight.x]
  const onPost: Vec3 = [X + 0.03, 0, TOP - 0.06]
  const capPose = (p: Vec3, tilt: number) => chain(translate(...p), rotateY(tilt))
  return {
    camera: { yaw: -0.3, pitch: 0.3, middle: [0, 0, 0.72], width: 1.66, height: 1.75 },
    down(x, y) {
      hand = { x, y }
      host.hit('net', 0.7)
    },
    move(x, y) {
      if (!hand) return
      const d = stage.drag(x - hand.x, y - hand.y)
      pulled = clamp(-d[2] * 0.9, -0.05, 0.34)
      pulledSideways = clamp(d[0] * 0.5, -0.12, 0.12)
    },
    up() {
      if (!hand) return
      hand = null
      host.hit('net', 1.2 + pulled * 9)
      if (pulled < 0.02 && !wonAt) taps++
      if (pulled > 0.11 || taps > 2) {
        taps = 0
        const p = Math.max(0.5, clamp(pulled / 0.34))
        ballHeight.v = host.calm ? 0.9 : 2 + p * 1.15
        rising = true
        wonAt = host.now()
        spinTo += PI * 2 * (host.calm ? 0 : 1 + Math.round(p))
        host.payoff()
      } else {
        ballHeight.v = 0.75
      }
      pulled = 0
      pulledSideways = 0
    },
    step(dt, now) {
      const h = Math.min(dt, 0.022) / 2
      const still = host.calm ? 30 : 0
      for (let n = 0; n < 2; n++) {
        const floorZ = TOP - REST + r
        const touching = ballHeight.x <= TOP - sag.x + r + 0.004
        if (touching && !inNet) {
          host.hit('ball', -ballHeight.v)
          host.hit('net', -ballHeight.v)
        }
        inNet = touching
        if (hand) {
          springTo(ballHeight, floorZ - pulled, 260, 28, h)
          sag.x = TOP + r - ballHeight.x
          sag.v = -ballHeight.v
        } else {
          ballHeight.v -= 4.6 * h
          if (touching && ballHeight.x < floorZ) {
            ballHeight.v += ((floorZ - ballHeight.x) * 150 - ballHeight.v * (7 + still)) * h
          }
          ballHeight.x += ballHeight.v * h
          if (ballHeight.x < floorZ + 0.002 && touching) {
            sag.x = TOP + r - ballHeight.x
            sag.v = -ballHeight.v
          } else {
            springTo(sag, REST - 0.05, 240, 7 + still, h)
          }
          if (ballHeight.x < TOP - sag.x + r) {
            sag.x = TOP + r - ballHeight.x
          }
        }
        if (
          !hand &&
          touching &&
          Math.abs(ballHeight.v) < 0.05 &&
          Math.abs(ballHeight.x - floorZ + 4.6 / 150) < 0.003
        ) {
          ballHeight.v = 0
          ballHeight.x = floorZ - 4.6 / 150
          sag.x = TOP + r - ballHeight.x
          sag.v = 0
        }
        springTo(sway, pulledSideways, 120, hand ? 14 : 4 + still, h)
        springTo(spin, spinTo, 26, 9.4, h)
      }
      if (rising && ballHeight.v < 0.2) {
        rising = false
        if (capOffAt < 0) {
          capOffAt = now
          capFrom = [0, sway.x, ballHeight.x]
        }
      }
      if (wonAt && !hand && capBackAt < 0 && now - wonAt > STAY) capBackAt = now
      if (capBackAt > 0 && now - capBackAt > 750) {
        capBackAt = -1
        capOffAt = -1
        wonAt = 0
        ballHeight.v -= 0.5
        host.rest()
      }
    },
    draw(now) {
      floor()
      stage.draw(Posts)
      const cols = 18
      const rows = 6
      for (let i = 0; i <= cols; i++) {
        const u = -1 + (i / cols) * 2
        for (let j = 0; j < rows; j++) {
          const a = net(u, -1 + (j / rows) * 2)
          const b = net(u, -1 + ((j + 1) / rows) * 2)
          cords.add(a, b, 0.0042)
          if (i < cols) cords.add(a, net(u + 2 / cols, -1 + (j / rows) * 2), 0.0042)
        }
      }
      for (let i = 0; i < cols; i++) {
        cords.add(net(-1 + (i / cols) * 2, 1), net(-1 + ((i + 1) / cols) * 2, 1), 0.012)
      }
      cords.draw()
      const g = new Shape()
      const n = 26
      const A = Array.from({ length: n + 1 }, (_, i) => net(-1 + (i / n) * 2, -1))
      g.outline = []
      for (const s of [1, -1]) {
        const base = g.positions.length
        A.forEach((p, i) => {
          const f = 1 - (-1 + (i / n) * 2) ** 2
          for (const e of [0.028, -0.05 - 0.03 * f]) {
            g.vertex([p[0], p[1] - s * 0.007, p[2] + e], [0, -s, 0.05], CREAM)
            g.outline!.push(unit([0, -s * 0.05, Math.sign(e)]))
          }
        })
        for (let i = 0; i < n; i++) {
          const a = base + i * 2
          if (s > 0) {
            g.indices.push(a, a + 1, a + 3, a, a + 3, a + 2)
          } else {
            g.indices.push(a, a + 3, a + 1, a, a + 2, a + 3)
          }
        }
      }
      tape = g.mesh(tape)
      stage.draw(tape)
      const breath = wonAt ? 0 : Math.sin(host.idle() / 900) * 0.02
      const b = ball()
      const sit = chain(translate(...b), rotateY(-0.55 + breath))
      const pz = net(-0.4, 0)
      stage.draw(Pillow, chain(translate(pz[0], pz[1], pz[2] + 0.075), rotateY(0.62)))
      const roll = chain(sit, rotateX(-spin.x), rotateZ(0.5), rotateX(0.35))
      stage.draw(Ball, roll)
      stage.draw(Seams, roll, { edge: 0 })
      const on = chain(sit, translate(0, 0, 0))
      if (capOffAt < 0) {
        stage.draw(Cap, chain(on, rotateZ(0.15), translate(0, 0, breath * 0.3)))
      } else {
        let t = ease((now - capOffAt) / 900)
        if (capBackAt > 0) t = 1 - ease((now - capBackAt) / 700)
        const from = capBackAt > 0 ? b : capFrom
        const to = onPost
        const p: Vec3 = [
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t,
          from[2] + (to[2] - from[2]) * t + Math.sin(t * PI) * (host.calm ? 0 : 0.28),
        ]
        stage.draw(Cap, capPose(p, -0.42 + 0.34 * t + (host.calm ? 0 : Math.sin(t * PI * 2) * 0.4)))
      }
    },
  }
}
