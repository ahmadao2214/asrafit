import { NAVY, INK, EMBER, CREAM, BLUE } from '../colors'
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
  shear,
  multiply,
  chain,
  apply,
  type Vec3,
  type Mat4,
} from '../space'
import { Shape } from '../shape'
import { springTo, type Spring } from '../motion'
import { limb, floorLine } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Ultimate: the dog has the disc and wants to play. Pull it out of its mouth, or tap, and it catches the throw. */
export function ultimate(stage: Stage, host: ToyHost): Toy {
  const body = new Shape()
  const FUR = CREAM
  const LOCK: Vec3 = [0.86, 0.79, 0.68]
  const ear = NAVY
  limb(
    body,
    [
      [0, 0.2, 0.2],
      [0, 0.12, 0.36],
      [0, 0.0, 0.58],
      [0, -0.05, 0.8],
    ],
    [0.21, 0.23, 0.175, 0.13],
    FUR,
    24
  )
  for (const s of [-1, 1]) {
    limb(
      body,
      [
        [s * 0.17, 0.12, 0.17],
        [s * 0.2, -0.04, 0.16],
      ],
      [0.15, 0.13],
      FUR
    )
    limb(
      body,
      [
        [s * 0.23, -0.08, 0.05],
        [s * 0.25, -0.26, 0.045],
      ],
      [0.05, 0.055],
      FUR
    )
    limb(
      body,
      [
        [s * 0.1, -0.06, 0.56],
        [s * 0.095, -0.17, 0.3],
        [s * 0.095, -0.2, 0.06],
      ],
      [0.085, 0.058, 0.052],
      FUR
    )
    limb(
      body,
      [
        [s * 0.095, -0.2, 0.045],
        [s * 0.095, -0.27, 0.042],
      ],
      [0.052, 0.05],
      FUR
    )
  }
  body.tube(
    Array.from({ length: 30 }, (_, i) => {
      const a = (i / 30) * PI * 2
      return [0.147 * Math.cos(a), -0.045 + 0.15 * Math.sin(a), 0.735 + 0.03 * Math.sin(a)] as Vec3
    }),
    0.021,
    BLUE,
    true,
    10
  )
  // the head turns about its own middle; the muzzle ends where the disc is held
  const head = new Shape()
  limb(
    head,
    [
      [0, 0.05, 0],
      [0, -0.06, 0.0],
    ],
    [0.185, 0.165],
    FUR,
    24
  )
  limb(
    head,
    [
      [0, -0.12, -0.045],
      [0, -0.29, -0.06],
    ],
    [0.1, 0.078],
    FUR
  )
  // The bite: a lip on each side over the edge of the disc, a tooth under each, and the jaw below
  const jaw = new Shape()
  for (const s of [-1, 1])
    limb(
      head,
      [
        [s * 0.05, -0.2, -0.07],
        [s * 0.062, -0.325, -0.088],
      ],
      [0.06, 0.056],
      FUR
    )
  limb(
    jaw,
    [
      [0, -0.1, -0.15],
      [0, -0.29, -0.215],
    ],
    [0.06, 0.05],
    LOCK
  )
  const teeth = new Shape()
  for (const s of [-1, 1])
    teeth.lathe(
      [
        [0.001, -0.06],
        [0.022, 0],
      ],
      [1, 0.98, 0.94],
      translate(s * 0.05, -0.375, -0.118),
      12
    )
  const nose = new Shape().ball(0.04, INK, chain(translate(0, -0.37, -0.03), scale(1.15, 0.8, 0.8)))
  const flap = (s: number) =>
    limb(
      new Shape(),
      [
        [0, 0, 0],
        [s * 0.075, 0, 0.045],
        [s * 0.15, -0.01, -0.03],
        [s * 0.18, -0.015, -0.14],
      ],
      [0.055, 0.075, 0.08, 0.045],
      ear
    )
  const tail = limb(
    new Shape(),
    [
      [0, 0, 0],
      [0.13, 0.04, 0.02],
      [0.25, 0.03, 0.12],
      [0.3, 0, 0.26],
    ],
    [0.055, 0.05, 0.045, 0.03],
    FUR
  ) // a plain disc: a flat top, a rounded shoulder and a rim, all one colour
  const disc = new Shape().lathe(
    [
      [0.001, -0.012],
      [0.225, -0.012],
      [0.232, -0.055],
      [0.25, -0.053],
      [0.264, -0.02],
      [0.257, 0.004],
      [0.238, 0.018],
      [0.21, 0.024],
      [0.001, 0.026],
    ],
    (i) => (i < 2 ? mul(EMBER, 0.8) : EMBER),
    identity(),
    60
  )
  // a shaggy fringe, so nobody asks where the eyes are
  const fringe = new Shape()
  for (const [x, l, k] of [
    [-0.135, 0.12, 0.03],
    [0.135, 0.12, -0.03],
    [-0.07, 0.17, 0.02],
    [0.07, 0.165, -0.02],
    [0, 0.15, 0.015],
  ]) {
    limb(
      fringe,
      [
        [x * 0.45, -0.05, 0.175],
        [x * 0.85, -0.175, 0.12],
        [x + k * 0.4, -0.235, 0.12 - l * 0.55],
        [x + k, -0.232, 0.12 - l],
      ],
      [0.05, 0.052, 0.044, 0.016],
      LOCK,
      14
    )
  }
  const Body = body.mesh()
  const Head = head.mesh()
  const Nose = nose.mesh()
  const Jaw = jaw.mesh()
  const Teeth = teeth.mesh()
  const Fringe = fringe.mesh()
  const Ear = [-1, 1].map((s) => flap(s).mesh())
  const Tail = tail.mesh()
  const Disc = disc.mesh()
  const floor = floorLine(stage, 0.82)
  const HEADZ = 0.93
  // Held level enough to show its rim, a little lower on one side, with its near edge in the mouth
  const TILT = 0.16
  const ROLL = 0.13
  const BITE: Vec3 = [0.02, -0.27 - 0.2 * Math.cos(TILT), -0.15 - 0.2 * Math.sin(TILT)]
  let hold: null | { x: number; y: number } = null
  /** How far the disc is pulled while the dog still holds on. */
  let tugged: Vec3 = [0, 0, 0]
  let dragged: Vec3 = [0, 0, 0]
  let tugSpeed: Vec3 = [0, 0, 0]
  /** When the dog let go. */
  let looseSince = 0
  /** Where the disc is once the dog has let go. */
  let looseDisc: Vec3 = [0, 0, 0]
  let thrownAt = 0
  let throwFrom: Vec3 = [0, 0, 0]
  let wag = 0
  let joy = 0
  let earFlop: Spring = { x: 0, v: 0 }
  let hop: Spring = { x: 0, v: 0 }
  let wonAt = 0
  /** The dog has the disc in this throw. */
  let caught = false
  let way = 1

  const T1 = 1.75
  const toss = (from: Vec3, now: number) => {
    thrownAt = now
    throwFrom = from
    caught = false
    looseSince = 0
    joy = 1
    way = from[0] >= 0 ? 1 : -1
    host.hit('air', 3.4)
  }
  const flight = (now: number) => clamp((now - thrownAt) / 1000 / T1)
  // it turns to watch, jumps, catches, and comes back round
  const pose = (now: number) => {
    if (!thrownAt || host.calm) return { yaw: 0, z: 0, up: 0 }
    const t = flight(now)
    return {
      yaw: way * PI * (ease(t / 0.17) + ease((t - 0.7) / 0.24)),
      z: 0.36 * Math.sin(clamp((t - 0.42) / 0.3) * PI),
      up: Math.sin(clamp((t - 0.12) / 0.6) * PI) * 0.3,
    }
  }
  const headM = (now: number): Mat4 => {
    const p = pose(now)
    const pulling = looseSince ? 0 : 1
    return chain(
      translate(0, 0, p.z),
      rotateZ(p.yaw),
      translate(tugged[0] * 0.5 * pulling, tugged[1] * 0.35, HEADZ + tugged[2] * 0.4 * pulling),
      rotateZ(tugged[0] * 0.5 * pulling),
      rotateX(
        -p.up - (looseSince ? clamp((looseDisc[2] - 0.8) * 0.9, -0.3, 0.5) : 0) + tugged[2] * 0.5
      ),
      rotateY(Math.sin(host.idle() / 1900) * 0.05)
    )
  }
  const seat = (now: number): Mat4 =>
    chain(headM(now), translate(...BITE), rotateX(TILT), rotateY(ROLL))
  return {
    camera: { yaw: -0.22, pitch: 0.16, middle: [0.03, 0, 0.72] as Vec3, width: 1.5, height: 1.66 },
    down(x: number, y: number) {
      if (thrownAt) return
      hold = { x, y }
      dragged = [0, 0, 0]
      joy = 1
      hop.v += host.calm ? 0 : 0.9
      host.hit('plastic', 0.7, 1.3)
      earFlop.v += 3
    },
    move(x: number, y: number) {
      if (!hold || thrownAt) return
      const m = stage.drag(x - hold.x, y - hold.y)
      dragged = m
      if (looseSince) {
        looseDisc = add(throwFrom, m)
        return
      }
      joy = 1
      if (lengthOf(m) > 0.4) {
        looseSince = host.now()
        const p = apply(seat(looseSince), [0, 0, 0])
        throwFrom = sub(p, m)
        looseDisc = p
        throwFrom[1] -= 0.1
        host.hit('pop', 1.8)
        hop.v += 1.6
      }
    },
    up() {
      const now = host.now()
      if (hold && !thrownAt) {
        if (looseSince) {
          toss(looseDisc, now)
        } else if (lengthOf(dragged) < 0.03) toss(apply(seat(now), [0, 0, 0]), now)
      }
      hold = null
      dragged = [0, 0, 0]
    },
    step(dt: number, now: number) {
      const l = lengthOf(dragged)
      const tug =
        hold && !looseSince && !thrownAt
          ? mul(dragged, (Math.tanh(l * 3) * 0.24) / (l || 1))
          : ([0, 0, 0] as Vec3)
      const shake = hold && l > 0.12 && !looseSince && !host.calm ? Math.sin(now / 45) * 0.012 : 0
      for (let k = 0; k < 3; k++) {
        tugSpeed[k] += ((tug[k] + (k ? 0 : shake) - tugged[k]) * 180 - tugSpeed[k] * 14) * dt
        tugged[k] += tugSpeed[k] * dt
      }
      joy = Math.max(0, joy - dt * (hold || looseSince ? 0 : 0.45))
      wag += dt * (host.calm ? 0 : 5 * host.idlePace() + joy * 21)
      springTo(earFlop, 0, 90, 5, dt)
      springTo(hop, 0, 220, 11, dt)
      if (hop.x < 0) {
        hop.x = 0
        hop.v = Math.abs(hop.v) * 0.2
      }
      if (thrownAt) {
        const t = flight(now)
        if (!caught && (t > 0.57 || host.calm)) {
          caught = true
          host.hit('plastic', 3, 1.3)
          host.payoff()
          wonAt = now
          earFlop.v += 5
        }
        if (t >= 1) {
          thrownAt = 0
          hop.v = 0.5
          host.hit('soft', 1.6)
          earFlop.v += 4
        }
      }
      if (wonAt && now - wonAt > 6500 && !hold) {
        wonAt = 0
        host.rest()
      }
    },
    draw(now: number) {
      floor()
      const p = pose(now)
      const squash = 1 - hop.x * 0.2
      const B = chain(
        translate(0, 0, p.z + hop.x * 0.4),
        rotateZ(p.yaw),
        shear(tugged[0] * 0.4, tugged[1] * 0.3),
        scale(1, 1, squash)
      )
      stage.draw(Body, B)
      stage.draw(
        Tail,
        chain(
          B,
          translate(0.05, 0.34, 0.16),
          rotateZ(Math.sin(wag) * (0.3 + joy * 0.35)),
          rotateX(Math.sin(wag) * 0.1)
        )
      )
      const H = multiply(translate(0, 0, hop.x * 0.4), headM(now))
      stage.draw(Head, H)
      stage.draw(Nose, H)
      stage.draw(Jaw, H)
      stage.draw(Teeth, H, { edge: 0.8 })
      stage.draw(Fringe, H)
      Ear.forEach((e, i) => {
        const s = i ? 1 : -1
        stage.draw(
          e,
          chain(
            H,
            translate(s * 0.115, 0.03, 0.125),
            rotateY(s * (earFlop.x * 0.25 - p.z * 1.6 - hop.x * 2))
          )
        )
      })
      let D = multiply(translate(0, 0, hop.x * 0.4), seat(now))
      if (looseSince)
        D = chain(translate(...looseDisc), rotateZ(dragged[0] * 0.4), rotateX(PI / 2 - 0.4))
      if (thrownAt && !host.calm) {
        const t = flight(now)
        const k = t / 0.57
        if (k < 1) {
          const goal = apply(seat(thrownAt + 0.57 * T1 * 1000), [0, 0, 0])
          const q = lerp(throwFrom, goal, ease(k))
          const side = way * 0.42 * Math.sin(k * PI)
          D = chain(
            translate(q[0] + side, q[1], q[2] + 0.5 * Math.sin(k * PI)),
            rotateY(side * 0.9),
            rotateX(
              (PI / 2) * (1 - Math.sin(clamp(k * 1.15) * PI)) * (k < 0.5 ? 1 : -1) +
                0.55 * Math.sin(k * PI)
            ),
            rotateZ(k * 14)
          )
        }
      }
      stage.draw(Disc, D)
    },
  }
}
