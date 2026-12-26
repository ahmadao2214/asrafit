import { NAVY, INK, IRON, STEEL, EMBER, CREAM, BLUE } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
  lengthOf,
  clamp,
  mix,
  identity,
  translate,
  scale,
  rotateY,
  rotateZ,
  chain,
  apply,
  type Vec3,
} from '../space'
import { Shape, outlineByNormals, type Mesh } from '../shape'
import { fingerTrack } from '../motion'
import { bend } from '../curves'
import { floorLine } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Cheerleading: the megaphone is a vase for pom-poms. Tap it and it cheers them into the air. */
export function cheerleading(stage: Stage, host: ToyHost): Toy {
  const MH = 0.78
  const cone = new Shape().lathe(
    [
      [0.001, 0],
      [0.098, 0],
      [0.102, 0.02],
      [0.082, 0.05],
      [0.078, 0.085],
      [0.292, MH - 0.04],
      [0.322, MH - 0.03],
      [0.322, MH],
      [0.292, MH],
      [0.27, MH - 0.06],
      [0.07, 0.12],
      [0.001, 0.12],
    ],
    (i) => (i < 4 ? STEEL : i === 5 || i === 6 || i === 7 ? EMBER : i > 7 ? INK : NAVY),
    identity(),
    44
  )
  const rAt = (z: number) => mix(0.078, 0.292, (z - 0.085) / (MH - 0.125))
  cone.lathe(
    [
      [rAt(0.42) + 0.001, 0.42],
      [rAt(0.42) + 0.006, 0.424],
      [rAt(0.53) + 0.006, 0.526],
      [rAt(0.53) + 0.001, 0.53],
    ],
    CREAM,
    identity(),
    44
  )
  cone.tube(
    [
      [rAt(0.24) - 0.01, 0, 0.24],
      [rAt(0.24) + 0.09, 0, 0.25],
      [rAt(0.5) + 0.085, 0, 0.5],
      [rAt(0.56) - 0.01, 0, 0.56],
    ],
    0.019,
    STEEL,
    false,
    12
  )
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pom = (a: Vec3, c: Vec3) => {
    const g = new Shape()
    const n = 120
    for (let i = 0; i < n; i++) {
      const z = 1 - (2 * (i + 0.5)) / n
      const r = Math.sqrt(1 - z * z)
      const t = i * 2.39996
      const d: Vec3 = [Math.cos(t) * r, Math.sin(t) * r, z]
      const l = 0.19 + rnd() * 0.055
      const q: Vec3 = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]
      const e = add(mul(d, l), add(mul(q, 0.06), [0, 0, -0.035]))
      g.tube(
        [mul(d, 0.03), add(mul(d, l * 0.62), mul(q, 0.02)), e],
        (k) => [0.02, 0.0185, 0.0095][k],
        i % 4 === 0 ? c : a,
        false,
        5
      )
    }
    g.ball(0.1, a)
    return outlineByNormals(g).mesh()
  }
  const Cone = cone.mesh()
  const poms = [pom(EMBER, CREAM), pom(CREAM, EMBER), pom(BLUE, CREAM)]
  const floor = floorLine(stage, 0.95)
  const hand = fingerTrack(host)
  const strip = (c: Vec3) =>
    new Shape().box([0, 0, 0], [0.034, 0.0075, 0.002], c, identity(), 0.0005).mesh()
  const strips = [strip(EMBER), strip(CREAM), strip(STEEL)]
  const HOME: Vec3[] = [
    [0.03, -0.1, 1.4],
    [-0.33, 0.02, 1.13],
    [0.36, 0.06, 1.1],
  ]
  const ROOT: Vec3[] = [
    [0.01, -0.06, 0.6],
    [-0.08, 0, 0.6],
    [0.08, 0.02, 0.6],
  ]
  const p = HOME.map((q) => q.slice() as Vec3)
  /** How fast each pom-pom goes. */
  const speed: Vec3[] = HOME.map(() => [0, 0, 0])
  const turn = [0, 0, 0]
  const vt = [0, 0, 0]
  let held = -1
  let goal: Vec3 = [0, 0, 0]
  let from: Vec3 = [0, 0, 0]
  let yelledAt = 0

  let cheerStep = 0
  let squash = 0
  let squashSpeed = 0
  let confetti: { p: Vec3; v: Vec3; a: number; s: number; c: number; t: number }[] = []
  let stems: Mesh | undefined
  let soundWaves: (Mesh | undefined)[] = []
  let idleSince = 0
  /** The finger is on the megaphone, not a pom-pom. */
  let onVase = false
  const cheer = () => {
    if (yelledAt) return
    yelledAt = host.now()
    cheerStep = 0

    host.payoff()
  }
  return {
    camera: { yaw: 0.24, pitch: 0.15, middle: [0.01, 0, 0.82] as Vec3, width: 1.4, height: 1.95 },
    down(x: number, y: number) {
      hand.down(x, y)
      let m = 66
      p.forEach((q, i) => {
        const s = stage.toCanvas(q)
        const d = Math.hypot(s[0] - x, s[1] - y)
        if (d < m) {
          m = d
          held = i
        }
      })
      if (held >= 0) {
        from = p[held].slice() as Vec3
        goal = from
        host.hit('paper', 1.2)
        return
      }
      const a = stage.toCanvas([0, 0, 0])
      const b = stage.toCanvas([0, 0, MH])
      onVase = Math.abs(x - a[0]) < 85 && y > b[1] - 20 && y < a[1] + 25
      if (onVase) {
        squashSpeed -= 1.4
        host.hit('plastic', 1.4, 2)
      }
    },
    move(x: number, y: number) {
      const [dx, dy] = hand.move(x, y)
      if (held < 0) return
      const g = add(from, stage.drag(dx, dy))
      goal = [clamp(g[0], -0.6, 0.62), from[1], clamp(g[2], 0.75, 1.72)]
    },
    up() {
      const far = held >= 0 ? lengthOf(sub(p[held], HOME[held])) : 0
      if (hand.tap ? held >= 0 || onVase : far > 0.2) cheer()
      held = -1
      onVase = false
      idleSince = host.now()
    },
    step(dt: number, now: number) {
      const h = Math.min(dt, 0.022) / 2
      const t = yelledAt ? (now - yelledAt) / 1000 : 0
      if (yelledAt && host.calm && !cheerStep) {
        cheerStep = 1
        for (const i of [0, 1, 2]) {
          speed[i] = [0, 0, 1]
        }
      }
      if (yelledAt && !host.calm) {
        if (cheerStep === 0) {
          cheerStep = 1
          squashSpeed = 2.4
          for (const i of [0, 1, 2]) {
            speed[i] = add(speed[i], [0, 0, 1.6])
          }
        }
        if (cheerStep === 1 && t > 0.32) {
          cheerStep = 2
          squashSpeed = 4.6
          host.hit('pop', 4, 1.8)
          host.hit('paper', 4)
          host.hit('plastic', 3, 2.2)
          p.forEach((_, i) => {
            speed[i] = [HOME[i][0] * 1.2, 0, 4.2 - i * 0.2]
            vt[i] += (i === 1 ? -1 : 1) * 16
          })
          for (let i = 0; i < 46; i++) {
            const a = Math.random() * PI * 2
            const s = Math.random()
            confetti.push({
              p: [Math.cos(a) * 0.12, Math.sin(a) * 0.12, MH + 0.1],
              v: [Math.cos(a) * s * 1.5, Math.sin(a) * s * 0.8, 2.6 + Math.random() * 2.2],
              a: Math.random() * 6,
              s: 5 + Math.random() * 9,
              c: i % 3,
              t: 0,
            })
          }
        }
      }
      if (cheerStep === 2 && t > 1.05) {
        // Back in the vase
        cheerStep = 3
        host.hit('paper', 2, 1.4)
      }
      if (yelledAt && t > 5.5 && held < 0) {
        yelledAt = 0
        host.rest()
      }
      for (let n = 0; n < 2; n++) {
        squashSpeed += (-squash * 420 - squashSpeed * 11) * h
        squash = clamp(squash + squashSpeed * h, -0.2, 0.2)
        p.forEach((_, i) => {
          const air = yelledAt && cheerStep === 2 && t < 1.05 && !host.calm
          if (held === i) {
            speed[i] = mul(sub(goal, p[i]), 18)
          } else if (air) {
            speed[i] = add(speed[i], mul([-speed[i][0] * 0.6, 0, -11], h))
          } else {
            const sway: Vec3 = host.calm
              ? [0, 0, 0]
              : [
                  Math.sin(host.idle() / 1200 + i * 2) * 0.016,
                  0,
                  Math.sin(host.idle() / 900 + i) * 0.006,
                ]
            speed[i] = add(
              speed[i],
              mul(sub(mul(sub(add(HOME[i], sway), p[i]), 95), mul(speed[i], 6)), h)
            )
          }
          p[i] = add(p[i], mul(speed[i], h))
          p[i][2] = Math.min(p[i][2], i ? 1.42 : 1.54)
          if (held !== i) p[i][0] = clamp(p[i][0], -0.42, 0.44)
          vt[i] += ((air ? 0 : -Math.sin(turn[i]) * 60) - vt[i] * 3.4 + speed[i][0] * 7) * h
          turn[i] += vt[i] * h
        })
      }
      confetti = confetti.filter((b) => {
        b.t += dt
        b.v = [
          b.v[0] * (1 - 1.6 * dt) + Math.sin(b.a) * 0.6 * dt,
          b.v[1] * (1 - 1.6 * dt),
          Math.max(-0.75, b.v[2] - 6 * dt),
        ]
        b.p = add(b.p, mul(b.v, dt))
        b.a += b.s * dt
        return b.p[2] > 0.01
      })
    },
    draw(now: number) {
      floor()
      const K = scale(1 - squash * 0.5, 1 - squash * 0.5, 1 + squash)
      const g = new Shape()
      p.forEach((q, i) =>
        g.tube(
          bend(apply(K, ROOT[i]), add(apply(K, ROOT[i]), [ROOT[i][0] * 1.6, 0, 0.32]), q, 12),
          0.0145,
          IRON,
          false,
          8
        )
      )
      stems = outlineByNormals(g).mesh(stems)
      stage.draw(stems)
      stage.draw(Cone, K)
      for (const i of [2, 1, 0]) {
        const s = lengthOf(speed[i])
        const k = host.calm ? 1 : 1 + clamp(s * 0.035, 0, 0.16)
        stage.draw(poms[i], chain(translate(...p[i]), rotateY(turn[i]), scale(i ? k : k * 1.08)), {
          edge: 1.1,
        })
      }
      for (const b of confetti) {
        stage.draw(strips[b.c], chain(translate(...b.p), rotateZ(b.a * 0.6), rotateY(b.a)), {
          edge: 0.8,
        })
      }
    },
  }
}
