import { NAVY, IRON, STEEL, EMBER, CREAM } from '../colors'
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
  multiply,
  chain,
  type Vec3,
  type Mat4,
} from '../space'
import { Shape, outlineByNormals, type Mesh } from '../shape'
import { fingerTrack } from '../motion'
import { floorLine } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Track: a snail is the only one to clear the hurdle so far. Lift it off, or tip the hurdle, and it climbs back up. */
export function track(stage: Stage, host: ToyHost): Toy {
  const TOP = 1.06
  const HALF = 0.56
  const hur = new Shape()
  for (const s of [-1, 1]) {
    hur
      .box([s * 0.46, 0.28, 0.022], [0.026, 0.32, 0.022], IRON)
      .box([s * 0.46, -0.02, 0.48], [0.022, 0.022, 0.46], STEEL)
      .box([s * 0.46, 0.56, 0.03], [0.034, 0.05, 0.034], EMBER)
  }
  hur
    .box([0, -0.02, 0.62], [0.45, 0.014, 0.014], STEEL)
    .box([0, -0.035, TOP - 0.075], [HALF, 0.022, 0.075], CREAM)
  for (const s of [-1, 1]) {
    hur.box([s * 0.44, -0.0585, TOP - 0.075], [0.075, 0.002, 0.0735], NAVY, identity(), 0.0005)
  }
  hur.box([0, -0.0585, TOP - 0.075], [0.075, 0.002, 0.0735], NAVY, identity(), 0.0005)
  const Hur = hur.mesh()
  const floor = floorLine(stage, 1.2)
  const hand = fingerTrack(host) // a shell is a tube that winds in on itself and gets thinner
  const sh = new Shape()
  const turns = 2.4
  const n = 90
  sh.tube(
    Array.from({ length: n }, (_, i): Vec3 => {
      const t = i / (n - 1)
      const a = -1.0 + t * turns * PI * 2
      const r = 0.103 * Math.exp(-t * 1.75)
      return [Math.cos(a) * r, -0.05 * t, Math.sin(a) * r]
    }),
    (i) => 0.056 * Math.exp(-(i / (n - 1)) * 1.6),
    (i) => (i % 9 > 6 && i < 60 ? CREAM : EMBER),
    false,
    14
  )
  const Shell = sh.mesh()
  const BALL = 0.155
  const home: Vec3 = [-0.05, -0.035, TOP]
  let snail = home.slice() as Vec3
  let snailSpeed: Vec3 = [0, 0, 0]
  let spin = 0
  let spinSpeed = 0
  /** 1 is out, 0 is inside its shell. */
  let outOfShell = 1
  /** It has left the hurdle. */
  let off = false
  let held = false
  let goal: Vec3 = [0, 0, 0]
  let grabbedAt: Vec3 = [0, 0, 0]
  let tilt = 0
  let tiltSpeed = 0
  let pull = 0
  /** The finger is on the hurdle. */
  let onRail = false
  let lyingFor = 0
  let idleSince = 0
  /** The way back up. */
  let climb: Vec3[] | null = null
  let climbSince = 0
  let facing: Vec3 = [1, 0, 0]
  let body: Mesh | undefined
  let trail: Mesh | undefined
  /** It has come to rest on the ground since it fell. */
  let won = false
  let creep = 0
  const go = (kick: Vec3, s: number) => {
    off = true
    climb = null
    snail = add(snail, [0, 0, BALL])
    snailSpeed = kick
    spinSpeed = s
    lyingFor = 0
  }
  const seg = (P: Vec3[]) => P.slice(1).map((b, i) => lengthOf(sub(b, P[i])))
  return {
    camera: { yaw: 0.42, pitch: 0.2, middle: [0.06, 0.1, 0.72] as Vec3, width: 1.66, height: 1.9 },
    down(x: number, y: number) {
      hand.down(x, y)
      const s = stage.toCanvas(add(snail, [0, 0, off ? 0 : 0.12]))
      if (Math.hypot(s[0] - x, s[1] - y) < 62) {
        held = true
        grabbedAt = off ? (snail.slice() as Vec3) : add(snail, [0, 0, BALL])
        goal = grabbedAt
        return
      }
      const a = stage.toCanvas([-HALF, 0, TOP - 0.07])
      const b = stage.toCanvas([HALF, 0, TOP - 0.07])
      if (x > a[0] - 20 && x < b[0] + 20 && y > Math.min(a[1], b[1]) - 40 && !climb) {
        onRail = true
      }
    },
    move(x: number, y: number) {
      const [dx, dy] = hand.move(x, y)
      if (onRail) {
        pull = clamp((Math.abs(dx) + Math.max(0, dy) * 1.2) / 260, 0, 0.5)
        return
      }
      if (!held || hand.tap) return
      if (!off) {
        go([0, 0, 0], 0)
      }
      const g = add(grabbedAt, stage.drag(dx, dy))
      goal = [clamp(g[0], -0.7, 0.85), -0.1, clamp(g[2], BALL, 1.75)]
    },
    up() {
      if (onRail) {
        onRail = false
        if (hand.tap) tiltSpeed = 2.6
        pull = 0
      }
      if (held) {
        held = false
        if (!off) {
          go(host.calm ? [0.3, -0.42, 0.4] : [0.62, -0.42, 2.5], host.calm ? 0 : 13)
        } else if (hand.tap) {
          snailSpeed = [snailSpeed[0], snailSpeed[1], 2.2]
        }
      }
      idleSince = host.now()
    },
    step(dt: number, now: number) {
      const h = Math.min(dt, 0.022)
      if (onRail) {
        tiltSpeed += ((pull - tilt) * 160 - tiltSpeed * 16) * h
      } else {
        tiltSpeed += (-tilt * 90 - tiltSpeed * 1.6) * h
      }
      tilt += tiltSpeed * h
      if (tilt < 0) {
        tilt = 0
        if (tiltSpeed < -0.8) {
          if (!off && !climb && tiltSpeed < -1.3) go([0.4, -0.5, 1.9], 11)
        }
        tiltSpeed = Math.abs(tiltSpeed) > 0.8 ? -tiltSpeed * 0.3 : 0
      }
      outOfShell +=
        ((held || (off && lyingFor < 0.7) ? 0 : 1) - outOfShell) *
        Math.min(1, dt * (held || off ? (lyingFor < 0.7 ? 18 : 4) : 5))
      if (off) {
        if (held) {
          snailSpeed = mul(sub(goal, snail), 13)
          snail = add(snail, mul(snailSpeed, h))
          spinSpeed = snailSpeed[0] * 5
          lyingFor = 0
        } else {
          snailSpeed = add(snailSpeed, [0, 0, -7.5 * h])
          snail = add(snail, mul(snailSpeed, h))
          const deck = Math.abs(snail[0]) < HALF && Math.abs(snail[1] + 0.035) < 0.1
          const low = deck && snail[2] > TOP ? TOP + BALL : BALL
          if (snail[2] < low) {
            snail[2] = low
            if (snailSpeed[2] < -0.7) {
              snailSpeed[2] *= -0.52
            } else {
              snailSpeed[2] = 0
            }
            spinSpeed += (snailSpeed[0] / BALL - spinSpeed) * 0.3
            if (low === BALL) snailSpeed = mul(snailSpeed, 1 - 1.3 * h * 2)
          }
          if (low === BALL && snail[2] < 0.5) {
            const d = snail[1] + 0.32
            snailSpeed[1] -= d * 20 * h
            snailSpeed[1] *= 1 - 5 * h
          }
          if (Math.abs(snail[0] - 0.08) > 0.62)
            snailSpeed[0] = -Math.sign(snail[0]) * Math.abs(snailSpeed[0]) * 0.7
          if (lengthOf(snailSpeed) < 0.22 && snail[2] < low + 0.02) {
            snailSpeed = mul(snailSpeed, 0.9)
            spinSpeed *= 0.86
            if (!won) host.payoff()
            won = true
            lyingFor += dt
          }
        }
        spin += spinSpeed * h
        if (lyingFor > 0) {
          const a = Math.round(spin / (PI * 2)) * PI * 2
          spin += (a - spin) * Math.min(1, dt * 9)
        }
        if (lyingFor > 4.5 && !held) {
          // And off it goes again: over to the post, up, and along the top
          off = false
          won = false
          climb = [
            [snail[0], snail[1], 0],
            [-0.46, -0.32, 0],
            [-0.46, -0.065, 0.04],
            [-0.46, -0.065, TOP - 0.02],
            [-0.44, -0.035, TOP],
            home,
          ]
          climbSince = now
        }
      }
      if (climb) {
        const s = seg(climb)
        const all = s.reduce((a, b) => a + b)
        const d = clamp((now - climbSince) / (host.calm ? 1 : 4600)) * all
        let k = 0
        let q = d
        while (k < s.length - 1 && q > s[k]) q -= s[k++]
        const to = unit(sub(climb[k + 1], climb[k]))
        snail = lerp(climb[k], climb[k + 1], q / s[k])
        facing = unit(lerp(facing, to, Math.min(1, dt * 9)))
        if (d >= all) {
          climb = null
          facing = [1, 0, 0]
          creep = 0
          host.rest()
        }
      } else if (!off) {
        facing = [1, 0, 0]
        if (!host.calm && snail[0] < 0.3) {
          creep += dt * 0.004 * host.idlePace()
          snail = [home[0] + creep, home[1], TOP]
        }
      }
    },
    draw(now: number) {
      floor()
      const H = chain(translate(0, -0.04, 0), rotateX(-tilt), translate(0, 0.04, 0))
      stage.draw(Hur, H)
      if (!off && !climb) {
        const g = outlineByNormals(
          new Shape().tube(
            [
              [-0.46, -0.062, 0.3],
              [-0.46, -0.062, TOP - 0.16],
              [-0.46, -0.062, TOP - 0.02],
              [-0.44, -0.04, TOP + 0.002],
              [snail[0] - 0.12, -0.035, TOP + 0.002],
            ],
            0.011,
            CREAM,
            false,
            6
          )
        )
        trail = g.mesh(trail)
        stage.draw(trail, H, { flat: [0.78, 0.86, 0.95], edge: 0, alpha: 0.8 })
      }
      const x = off ? ([1, 0, 0] as Vec3) : facing
      const up: Vec3 =
        Math.abs(x[2]) > 0.3
          ? unit([-x[2], -0.8 * Math.abs(x[2]), Math.max(0, 1 - Math.abs(x[2]))])
          : [0, 0, 1]
      const y = unit(cross(up, x))
      const z = cross(x, y)
      const base = off ? sub(snail, [0, 0, BALL]) : snail
      const F: Mat4 = [...x, 0, ...y, 0, ...z, 0, ...base, 1]
      const M = off ? F : multiply(H, F)
      const k = ease(outOfShell)
      const wob = off ? 0 : Math.sin(host.idle() / 620) * 0.012
      const spine: Vec3[] = [
        [-0.215, 0, 0.012],
        [-0.15, 0, 0.022],
        [-0.06, 0, 0.034],
        [0.04, 0, 0.038],
        [0.12, 0, 0.042],
        [0.175 + wob, 0, 0.072],
        [0.205 + wob, 0, 0.125],
        [0.225 + wob, 0, 0.17],
        [0.236 + wob, 0, 0.186],
      ]
      const rad = [0.006, 0.02, 0.034, 0.04, 0.041, 0.038, 0.036, 0.034, 0.014]
      const C: Vec3 = [0, 0, 0.11]
      if (k > 0.03) {
        const g = new Shape()
        g.tube(
          spine.map((q) => lerp(C, q, k)),
          (i) => rad[i] * (0.3 + 0.7 * k),
          CREAM,
          false,
          12
        )
        for (const s of [-1, 1]) {
          const a = spine[7]
          const sway = host.calm ? 0 : Math.sin(host.idle() / 480 + s) * 0.012
          const e = add(a, [0.05 + sway, s * 0.045, 0.125 * k])
          g.tube(
            [a, lerp(a, e, 0.5), e].map((q) => lerp(C, q, k)),
            0.0085,
            CREAM,
            false,
            7
          ).ball(0.0165 * k, CREAM, translate(...lerp(C, e, k)))
        }
        body = outlineByNormals(g).mesh(body)
        stage.draw(body, M)
      }
      stage.draw(Shell, chain(M, translate(-0.015, 0, off ? BALL : 0.165), rotateY(spin)))
    },
  }
}
