import { NAVY, IRON, STEEL, EMBER, CREAM, BLUE } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
  unit,
  lengthOf,
  clamp,
  lerp,
  scale,
  identity,
  type Vec3,
} from '../space'
import { Shape, outlineByNormals, type Mesh } from '../shape'
import { fingerTrack, spring, springTo } from '../motion'
import { floorLine, stripedTube } from '../parts'
import { SHELL, alongPath, makeSnail } from '../snail'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/**
 * Track, for a jumper: the same snail, on the high jump's bar. Knock it off, or pull the bar down
 * and let go, and it lands on the mat, then climbs back up.
 */
export function trackJumps(stage: Stage, host: ToyHost): Toy {
  /** The top of the bar, its radius, and how far out the uprights stand. */
  const TOP = 1.06
  const BAR = 0.021
  const POST = 0.6
  /** The mat's height, its front, and the line the snail lands and rolls along. */
  const MAT = 0.24
  const FRONT = 0.16
  const LANE = 0.45
  /** How hard a loose snail falls, and the highest it goes: any further and it leaves the canvas. */
  const G = 7.5
  const CEILING = 1.42
  const rig = new Shape()
  for (const s of [-1, 1]) {
    rig
      .box([s * POST, 0, 0.71], [0.017, 0.017, 0.69], STEEL)
      .box([s * POST, 0, 0.016], [0.045, 0.17, 0.016], IRON)
      // the slide that sets the height, and the ledge the bar lies on
      .box([s * POST, 0, TOP - BAR * 2 - 0.012], [0.032, 0.032, 0.05], EMBER)
      .box([s * (POST - 0.055), 0, TOP - BAR * 2 - 0.008], [0.035, 0.026, 0.008], IRON)
  }
  const Rig = rig.mesh()
  const Mat = new Shape()
    .box([0.1, 0.52, 0.1], [0.56, 0.36, 0.1], NAVY, identity(), 0.012)
    .box([0.1, 0.52, 0.21], [0.57, 0.37, 0.03], BLUE, identity(), 0.014)
    .mesh()
  const floor = floorLine(stage, 1.2)
  const hand = fingerTrack(host)
  const its = makeSnail(stage, host)

  /** How far the middle of the bar is pulled down. */
  const bow = spring()
  const barAt = (x: number) => TOP - bow.x * (1 - (x / POST) ** 2)
  const HOME = -0.05
  /** The bar gives a little under a snail. */
  const WEIGHT = 0.014
  bow.x = WEIGHT
  let bar: Mesh | undefined
  /** The bend it was last made with. */
  let barBow = NaN
  /** The mat gives too, when something lands on it. */
  const dent = spring()

  let snail: Vec3 = [HOME, 0, barAt(HOME)]
  let snailSpeed: Vec3 = [0, 0, 0]
  let spin = 0
  let spinSpeed = 0
  let outOfShell = 1
  /** It has left the bar. */
  let off = false
  let held = false
  /** The finger, and how far the snail was from it when it was picked up. */
  let finger: [number, number] = [0, 0]
  let grip: [number, number] = [0, 0]
  let onBar = false
  let pull = 0
  let lyingFor = 0
  let won = false
  let creep = 0
  /** The way back up, and which way is up on each leg of it. */
  let climb: { path: Vec3[]; ups: Vec3[]; since: number; ms: number } | null = null
  let facing: Vec3 = [1, 0, 0]
  let up: Vec3 = [0, 0, 1]
  /** What those two are turning to, itself eased, so it goes round a corner without a jerk. */
  let toFacing = facing
  let toUp = up

  /** An upward speed, but never more than takes it to the ceiling, however it is thrown or hit. */
  const rise = (speed: number) =>
    Math.min(speed, Math.sqrt(2 * G * Math.max(0, CEILING - snail[2])))
  const turnTo = (way: Vec3, side: Vec3, dt: number) => {
    const k = Math.min(1, dt * 16)
    toFacing = lerp(toFacing, way, k)
    toUp = lerp(toUp, side, k)
    facing = unit(lerp(facing, toFacing, k))
    up = unit(lerp(up, toUp, k))
  }

  const go = (kick: Vec3, turning: number) => {
    if (kick[2]) host.hit('wood', kick[2], 1.4)
    off = true
    climb = null
    snail = add(snail, [0, 0, SHELL])
    snailSpeed = [kick[0], kick[1], rise(kick[2])]
    spinSpeed = turning
    lyingFor = 0
  }
  /** Over the bar and onto the middle of the mat, from wherever it is on its way. */
  const fling = () => {
    const across = (0.06 - snail[0]) * 0.8
    if (host.calm) go([across, 0.7, 0.4], 0)
    else go([across, 0.62, 2.4], 12)
  }
  const climbBack = (now: number) => {
    const path: Vec3[] = [
      [snail[0], snail[1], MAT],
      [-0.34, FRONT + 0.02, MAT],
      [-0.36, FRONT - 0.01, MAT - 0.03],
      [-0.36, FRONT - 0.01, 0.02],
      [-0.4, 0.02, 0],
      [-POST + 0.06, -0.034, 0],
      [-POST + 0.01, -0.034, 0.08],
      [-POST + 0.01, -0.034, TOP - 0.03],
      [-POST + 0.06, -0.01, TOP],
      [HOME, 0, barAt(HOME)],
    ]
    const level: Vec3 = [0, 0, 1]
    const down: Vec3 = [0, -1, 0]
    // Its shell hangs to the inside: outside the post there is no room for it
    const post: Vec3 = unit([0.8, -1, 0])
    const ups = [level, down, down, level, level, level, post, level, level]
    const length = path.slice(1).reduce((sum, b, i) => sum + lengthOf(sub(b, path[i])), 0)
    climb = { path, ups, since: now, ms: host.calm ? 1 : length * 1700 }
  }

  return {
    camera: { yaw: 0.42, pitch: 0.2, middle: [0.06, 0.1, 0.72] as Vec3, width: 1.66, height: 1.9 },
    down(x: number, y: number) {
      hand.down(x, y)
      const middle = add(snail, off ? [0, 0, 0] : mul(up, 0.12))
      const at = stage.toCanvas(middle)
      if (Math.hypot(at[0] - x, at[1] - y) < 62) {
        held = true
        finger = [x, y]
        grip = [at[0] - x, at[1] - y]
        return
      }
      const a = stage.toCanvas([-POST, 0, TOP])
      const b = stage.toCanvas([POST, 0, TOP])
      if (x > a[0] - 20 && x < b[0] + 20 && y > Math.min(a[1], b[1]) - 40 && !climb) onBar = true
    },
    move(x: number, y: number) {
      const [dx, dy] = hand.move(x, y)
      if (onBar) {
        pull = clamp((Math.abs(dx) * 0.6 + Math.max(0, dy) * 1.2) / 620, 0, 0.2)
        return
      }
      if (!held || hand.tap) return
      finger = [x, y]
      if (!off) go([0, 0, 0], 0)
    },
    up() {
      if (onBar) {
        onBar = false
        if (hand.tap) bow.v += 1.9
        host.hit('wood', 1.2 + pull * 12, 1.8)
        pull = 0
      }
      if (held) {
        held = false
        if (!off) fling()
        else if (hand.tap) snailSpeed = [snailSpeed[0], snailSpeed[1], rise(2.2)]
      }
    },
    step(dt: number, now: number) {
      const h = Math.min(dt, 0.022)
      const resting = off || climb ? 0 : WEIGHT
      if (onBar) springTo(bow, resting + pull, 260, 26, h)
      else springTo(bow, resting, 420, 4.5, h)
      // Springing back up past level, it throws off what sits on it
      if (!onBar && !off && !climb && bow.x < 0 && bow.v < -0.9) fling()
      if (Math.abs(bow.x - resting) < 2e-4 && Math.abs(bow.v) < 4e-3 && !onBar) {
        bow.x = resting
        bow.v = 0
      }
      springTo(dent, 0, 300, 14, h)
      if (Math.abs(dent.x) < 1e-4 && Math.abs(dent.v) < 2e-3) dent.x = dent.v = 0
      const shut = held || (off && lyingFor < 0.7)
      outOfShell +=
        ((shut ? 0 : 1) - outOfShell) *
        Math.min(1, dt * (held || off ? (lyingFor < 0.7 ? 18 : 4) : 5))
      if (off) {
        const ground = MAT * (1 - dent.x) + SHELL
        if (held) {
          const goal = stage.onWall(finger[0] + grip[0], finger[1] + grip[1], LANE)
          const to: Vec3 = [clamp(goal[0], -0.36, 0.56), LANE, clamp(goal[2], MAT + SHELL, CEILING)]
          snailSpeed = mul(sub(to, snail), 13)
          snail = add(snail, mul(snailSpeed, h))
          spinSpeed = snailSpeed[0] * 5
          lyingFor = 0
          // Let go of, it can't be thrown out of the picture
          snailSpeed = [snailSpeed[0], snailSpeed[1], rise(snailSpeed[2])]
        } else {
          snailSpeed = add(snailSpeed, [0, (LANE - snail[1]) * 14 * h, -G * h])
          snailSpeed[1] *= 1 - 5 * h
          snail = add(snail, mul(snailSpeed, h))
          // Knocked off the post it starts beside the mat, and lower
          if (snail[0] < -0.36) snailSpeed[0] += (-0.3 - snail[0]) * 20 * h
          if (snail[2] < ground && snailSpeed[2] <= 0) {
            snail[2] = ground
            if (snailSpeed[2] < -0.7) {
              dent.v += -snailSpeed[2] * 0.9
              host.hit('soft', -snailSpeed[2] * 1.2, 1.3)
              snailSpeed[2] = rise(snailSpeed[2] * -0.4)
            } else {
              snailSpeed[2] = 0
            }
            spinSpeed += (snailSpeed[0] / SHELL - spinSpeed) * 0.3
            snailSpeed = mul(snailSpeed, 1 - 3.4 * h)
          }
          if (Math.abs(snail[0] - 0.1) > 0.4 && (snail[0] - 0.1) * snailSpeed[0] > 0)
            snailSpeed[0] *= -0.6
          if (lengthOf(snailSpeed) < 0.22 && snail[2] < ground + 0.02) {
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
          // It starts to roll upright slowly, so it doesn't jerk as it settles
          spin += (a - spin) * Math.min(1, dt * 9 * Math.min(1, lyingFor * 3))
        }
        if (lyingFor > 4.5 && !held) {
          // And off it goes again: down off the mat, over to the post, up, and along the bar
          off = false
          won = false
          up = toUp = [0, 0, 1]
          facing = toFacing = [1, 0, 0]
          climbBack(now)
        }
      }
      if (climb) {
        const share = clamp((now - climb.since) / climb.ms)
        const { at, way, leg } = alongPath(climb.path, share)
        snail = at
        turnTo(way, climb.ups[leg], dt)
        if (share >= 1) {
          climb = null
          creep = 0
          host.rest()
        }
      } else if (!off) {
        turnTo([1, 0, 0], [0, 0, 1], dt)
        if (!host.calm && snail[0] < 0.3) creep += dt * 0.004 * host.idlePace()
        const x = HOME + creep
        snail = [x, 0, barAt(x)]
      }
    },
    draw() {
      floor()
      stage.draw(Mat, scale(1, 1, 1 - dent.x))
      stage.draw(Rig)
      if (!bar || bow.x !== barBow) {
        const n = 20
        const points = Array.from({ length: n + 1 }, (_, i): Vec3 => {
          const x = (i / n - 0.5) * 2 * (POST - 0.025)
          return [x, 0, barAt(x) - BAR]
        })
        // Its ends are closed
        const ends = [points[0], points[n]]
        bar = outlineByNormals(
          stripedTube(
            [ends[0], ...points, ends[1]],
            [0.001, ...points.map(() => BAR), 0.001],
            (i) =>
              i === 3 || i === 4 || i === 10 || i === 11 || i === 17 || i === 18 ? NAVY : CREAM,
            14
          )
        ).mesh(bar)
        barBow = bow.x
      }
      stage.draw(bar)
      if (!off && !climb) {
        const along = Array.from({ length: 8 }, (_, i): Vec3 => {
          const x = -POST + 0.05 + ((snail[0] - 0.12 + POST - 0.05) * i) / 7
          return [x, 0, barAt(x) + 0.002]
        })
        its.slime([
          [-POST, -0.034, 0.3],
          [-POST, -0.034, TOP - 0.1],
          [-POST, -0.034, TOP - 0.02],
          ...along,
        ])
      }
      its.draw({
        at: snail,
        facing: off ? [1, 0, 0] : facing,
        up: off ? [0, 0, 1] : up,
        loose: off,
        spin,
        out: outOfShell,
      })
    },
  }
}
