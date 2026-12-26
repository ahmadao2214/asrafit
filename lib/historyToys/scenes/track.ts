import { NAVY, IRON, STEEL, EMBER, CREAM } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
  unit,
  lengthOf,
  clamp,
  lerp,
  identity,
  translate,
  rotateX,
  chain,
  type Vec3,
} from '../space'
import { Shape } from '../shape'
import { fingerTrack } from '../motion'
import { floorLine } from '../parts'
import { SHELL, alongPath, makeSnail } from '../snail'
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
  const hand = fingerTrack(host)
  const its = makeSnail(stage, host)
  const BALL = SHELL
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
  /** It has come to rest on the ground since it fell. */
  let won = false
  let creep = 0
  const go = (kick: Vec3, s: number) => {
    if (kick[2]) host.hit('pop', kick[2] * 0.7)
    off = true
    climb = null
    snail = add(snail, [0, 0, BALL])
    snailSpeed = kick
    spinSpeed = s
    lyingFor = 0
  }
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
        if (hand.tap) {
          tiltSpeed = 2.6
          host.hit('wood', 1.2)
        }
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
          host.hit('metal', -tiltSpeed, 1.4)
          host.hit('wood', -tiltSpeed)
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
              host.hit('shell', -snailSpeed[2] * 1.3, 1.3)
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
        const share = clamp((now - climbSince) / (host.calm ? 1 : 4600))
        const { at, way } = alongPath(climb, share)
        snail = at
        facing = unit(lerp(facing, way, Math.min(1, dt * 9)))
        if (share >= 1) {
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
        its.slime(
          [
            [-0.46, -0.062, 0.3],
            [-0.46, -0.062, TOP - 0.16],
            [-0.46, -0.062, TOP - 0.02],
            [-0.44, -0.04, TOP + 0.002],
            [snail[0] - 0.12, -0.035, TOP + 0.002],
          ],
          H
        )
      }
      const x = off ? ([1, 0, 0] as Vec3) : facing
      const up: Vec3 =
        Math.abs(x[2]) > 0.3
          ? unit([-x[2], -0.8 * Math.abs(x[2]), Math.max(0, 1 - Math.abs(x[2]))])
          : [0, 0, 1]
      its.draw({ at: snail, facing: x, up, loose: off, spin, out: outOfShell, move: H })
    },
  }
}
