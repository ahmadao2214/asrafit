import { NAVY, INK, IRON, STEEL, EMBER, CREAM, BLUE, ASH } from '../colors'
import {
  PI,
  add,
  mul,
  clamp,
  mix,
  ease,
  identity,
  translate,
  scale,
  rotateX,
  rotateY,
  rotateZ,
  chain,
  type Vec3,
  type Mat4,
} from '../space'
import { Shape, type Color } from '../shape'
import { fingerTrack, spring, springTo, STAY } from '../motion'
import { floorLine, limb, plate, skin } from '../parts'
import { Cords } from '../cords'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

const FUR = ASH
const PINK: Color = [0.86, 0.58, 0.5]
/** The wheel's middle, and how big it is. */
const AXLE: Vec3 = [0, 0.02, 0.5]
const WHEEL = 0.345
/** How fast the wheel goes by itself, and how fast it has to go before the hamster goes round with it, in radians a second. */
const TROT = 2.4
const TOO_FAST = 11.5

/** Mixed: a hamster is champion of the cage. Spin its wheel too fast, and it goes round with it. */
export function martialArtsMixed(stage: Stage, host: ToyHost): Toy {
  // Six sides, one of them the door
  const SIDE = 0.86
  const DECK = 0.075
  const FENCE = 0.62
  const corner = (k: number): [number, number] => {
    const a = -PI / 3 + (k * PI) / 3
    return [Math.cos(a) * SIDE, Math.sin(a) * SIDE]
  }
  const corners = Array.from({ length: 6 }, (_, k) => corner(k))
  const cage = plate(
    new Shape(),
    corners.map(([x, y]) => [x * 1.06, y * 1.06]),
    0,
    DECK,
    CREAM,
    identity(),
    NAVY
  )
  // Corner posts in thick pads, and a padded rail along the top of each side but the door's
  corners.forEach(([x, y], k) => {
    cage
      .tube(
        [
          [x, y, DECK],
          [x, y, DECK + FENCE + 0.03],
        ],
        0.024,
        IRON,
        false,
        12
      )
      .tube(
        [
          [x, y, DECK + 0.05],
          [x, y, DECK + FENCE - 0.03],
        ],
        0.042,
        k === 1 || k === 4 ? EMBER : NAVY,
        false,
        14
      )
      .ball(0.032, IRON, translate(x, y, DECK + FENCE + 0.03))
    if (k === 5) return
    const [x2, y2] = corners[k + 1]
    for (const z of [DECK + FENCE, DECK + 0.03])
      cage.tube(
        [
          [x, y, z],
          [x2, y2, z],
        ],
        z > 0.3 ? 0.028 : 0.014,
        z > 0.3 ? NAVY : IRON,
        false,
        12
      )
  })
  const Cage = cage.mesh()

  /** Wire from [0, 0] to [w, h], in diamonds. */
  const wire = (put: (a: [number, number], b: [number, number]) => void, w: number, h: number) => {
    const gap = 0.1
    for (let c = -Math.ceil(h / gap); c * gap < w; c++) {
      const from = c * gap
      const a = Math.max(0, from)
      const b = Math.min(w, from + h)
      if (b - a < 0.01) continue
      put([a, a - from], [b, b - from])
      put([a, h - (a - from)], [b, h - (b - from)])
    }
  }
  const fence = new Cords(stage)
  for (let k = 0; k < 5; k++) {
    const [a, b] = [corners[k], corners[k + 1]]
    const at = ([u, z]: [number, number]): Vec3 => [
      mix(a[0], b[0], u / SIDE),
      mix(a[1], b[1], u / SIDE),
      DECK + 0.03 + z,
    ]
    wire((p, q) => fence.add(at(p), at(q), 0.0032), SIDE, FENCE - 0.03)
  }
  // The door stands open, on the post to the left
  const door = new Shape()
  const DW = 0.42
  const DH = FENCE - 0.06
  const frame: Vec3[] = [
    [0, 0, 0],
    [DW, 0, 0],
    [DW, 0, DH],
    [0, 0, DH],
  ]
  frame.forEach((p, k) => door.tube([p, frame[(k + 1) % 4]], 0.015, STEEL, false, 10))
  frame.forEach((p) => door.ball(0.0155, STEEL, translate(...p)))
  door.box([DW - 0.02, -0.03, DH / 2], [0.035, 0.014, 0.02], EMBER)
  const Door = door.mesh()
  const doorWire = new Cords(stage)
  wire((p, q) => doorWire.add([p[0], 0, p[1]], [q[0], 0, q[1]], 0.0032), DW, DH)

  // The wheel, seen from its open side: a rim, spokes at the back, and a tread
  const DEEP = 0.13
  const wheel = new Shape()
  const hoop = (y: number, r: number, thick: number, color: Color) =>
    wheel.tube(
      Array.from({ length: 48 }, (_, i): Vec3 => {
        const a = (i / 48) * PI * 2
        return [Math.cos(a) * r, y, Math.sin(a) * r]
      }),
      thick,
      color,
      true,
      10
    )
  hoop(-DEEP, WHEEL, 0.016, STEEL)
  hoop(DEEP, WHEEL, 0.016, STEEL)
  const RUNGS = 26
  for (let k = 0; k < RUNGS; k++) {
    const a = (k / RUNGS) * PI * 2
    const [c, s] = [Math.cos(a) * WHEEL, Math.sin(a) * WHEEL]
    wheel.tube(
      [
        [c, -DEEP, s],
        [c, DEEP, s],
      ],
      0.0105,
      k % 13 ? BLUE : EMBER,
      false,
      8
    )
  }
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * PI
    const [c, s] = [Math.cos(a) * WHEEL, Math.sin(a) * WHEEL]
    wheel.tube(
      [
        [-c, DEEP, -s],
        [c, DEEP, s],
      ],
      0.011,
      STEEL,
      false,
      8
    )
  }
  const Wheel = wheel.mesh()
  const Stand = new Shape()
    .tube([[-0.24, 0.2, DECK], add(AXLE, [0, 0.18, 0])], 0.018, NAVY, false, 10)
    .tube([[0.24, 0.2, DECK], add(AXLE, [0, 0.18, 0])], 0.018, NAVY, false, 10)
    .tube([add(AXLE, [0, 0.21, 0]), add(AXLE, [0, 0.11, 0])], 0.034, EMBER, false, 16)
    .mesh()

  // The champion, facing right, from the middle of its belly
  const body = new Shape()
  limb(
    body,
    [
      [-0.115, 0, 0.006],
      [-0.02, 0, 0.022],
      [0.08, 0, 0.03],
    ],
    [0.098, 0.112, 0.09],
    FUR,
    26
  )
  limb(
    body,
    [
      [0.11, 0, 0.066],
      [0.178, 0, 0.056],
    ],
    [0.088, 0.066],
    FUR,
    24
  )
  for (const s of [-1, 1]) {
    // full cheeks
    body.ball(0.05, CREAM, chain(translate(0.168, s * 0.044, 0.028), scale(1.05, 0.8, 0.86)))
    body.lathe(
      [
        [0.001, -0.008],
        [0.034, -0.008],
        [0.038, 0.004],
        [0.024, 0.006],
        [0.001, -0.001],
      ],
      (i) => (i > 2 ? PINK : FUR),
      chain(
        translate(0.096, s * 0.058, 0.15),
        rotateZ(s * -0.5),
        rotateY(PI / 2 - 0.25),
        rotateX(s * -0.25)
      ),
      18
    )
    body.ball(0.0155, INK, translate(0.193, s * 0.056, 0.082))
  }
  body.ball(0.015, PINK, translate(0.25, 0, 0.066))
  body.ball(0.03, CREAM, translate(-0.212, 0, 0.012))
  body.ball(0.08, CREAM, chain(translate(-0.01, 0, -0.046), scale(1.35, 0.85, 0.62)))
  const Body = body.mesh()
  // the belt: a strap, and a plate big enough for somebody else
  const belt = new Shape()
  skin(
    belt,
    40,
    1,
    (u, v) => {
      const a = u * PI * 2
      return [-0.052 + v * 0.064, Math.cos(a) * 0.116, 0.017 + Math.sin(a) * 0.117]
    },
    INK,
    { loop: true, thin: 0.004 }
  )
  const gold = chain(translate(-0.02, -0.118, 0.024), rotateX(PI / 2))
  belt.lathe(
    [
      [0.001, 0],
      [0.074, 0],
      [0.079, 0.007],
      [0.069, 0.014],
      [0.001, 0.014],
    ],
    EMBER,
    chain(gold, scale(1.15, 0.92, 1)),
    32
  )
  const star = Array.from({ length: 10 }, (_, k): [number, number] => {
    const a = PI / 2 + (k * PI) / 5
    const r = k % 2 ? 0.021 : 0.046
    return [Math.cos(a) * r, Math.sin(a) * r]
  })
  plate(belt, star, 0.013, 0.021, CREAM, gold, CREAM, 0.002)
  const Belt = belt.mesh()
  const Leg = limb(
    new Shape(),
    [
      [0, 0, 0],
      [0.006, 0, -0.045],
      [0.026, 0, -0.066],
    ],
    [0.027, 0.02, 0.016],
    FUR,
    12
  ).mesh()
  const HIPS: Vec3[] = [
    [0.092, -0.052, -0.028],
    [-0.108, -0.056, -0.034],
    [0.1, 0.052, -0.028],
    [-0.1, 0.056, -0.034],
  ]

  const floor = floorLine(stage, 1.05)
  const hand = fingerTrack(host)
  /** How fast the wheel turns, and how far it has. Forward is the way the hamster runs. */
  let speed = host.calm ? 0 : TROT
  let turned = 0
  let gait = 0
  /** How far round the wheel the hamster is from the bottom, and how fast it goes round. */
  let round = 0
  let roundSpeed = 0
  /** From 0, on its feet, to 1, on its back. */
  const flop = spring()
  const bounce = spring()
  const doorway = spring()
  let going: 'run' | 'round' | 'flat' = 'run'
  let since = 0
  let touchedAt = 0
  let held: null | { angle: number; at: number } = null
  let flick = 0

  const from = (x: number, y: number) => {
    const [cx, cy] = stage.toCanvas(AXLE)
    return {
      angle: Math.atan2(y - cy, x - cx),
      far: Math.hypot(x - cx, y - cy) / stage.pointsPerMetre,
    }
  }
  /** The wheel ticks four times a turn, so it is heard to speed up: where it last did. */
  let ticked = 0
  const overdo = () => {
    going = 'round'
    since = host.now()
    roundSpeed = speed
    host.payoff()
  }

  return {
    camera: { yaw: 0.07, pitch: 0.32, middle: [0, 0, 0.4] as Vec3, width: 1.9, height: 1.5 },
    down(x: number, y: number) {
      hand.down(x, y)
      touchedAt = host.now()
      const { angle, far } = from(x, y)
      if (far < WHEEL + 0.16) held = { angle, at: host.now() }
      else {
        doorway.v += host.calm ? 1 : 3
        host.hit('metal', 1.6, 1.4)
      }
      flick = 0
    },
    move(x: number, y: number) {
      hand.move(x, y)
      if (!held) return
      const { angle } = from(x, y)
      const seconds = Math.max(0.008, (host.now() - held.at) / 1000)
      let by = angle - held.angle
      if (by > PI) by -= PI * 2
      if (by < -PI) by += PI * 2
      if (host.now() === held.at) return
      flick = mix(flick, clamp(by / seconds, -26, 26), 0.5)
      held = { angle, at: host.now() }
      // It is a hamster's wheel: pushed either way, the hamster makes it go forward
      if (!hand.tap && going !== 'round') speed = Math.max(speed, Math.abs(flick) * 1.3)
    },
    up() {
      const on = held
      held = null
      touchedAt = host.now()
      if (on && hand.tap) {
        speed += going === 'run' ? 4.4 : 3
        bounce.v += host.calm ? 0 : 0.9
      }
    },
    step(dt: number, now: number) {
      const n = Math.ceil(dt / 0.01)
      const h = dt / n
      const { calm } = host
      if (held) touchedAt = now
      for (let i = 0; i < n; i++) {
        const rest = going === 'run' ? TROT * host.idlePace() : 0
        // A push lasts, so slow taps still add up
        const slows = going !== 'run' ? 0.85 : speed > TROT ? 0.22 : 1.2
        speed += (rest - speed) * (1 - Math.exp(-h * slows))
        turned += speed * h
        if (turned - ticked > PI / 2) {
          ticked = turned
          host.hit('plastic', speed * 0.22, 0.6)
        }
        if (going === 'run') {
          gait += speed * h * 2.6
          if (speed > TOO_FAST) overdo()
          // It drops back when the wheel gets away from it
          const lags = -clamp((speed - TROT) / (TOO_FAST - TROT)) * 0.75
          round += (lags - round) * (1 - Math.exp(-h * 5))
        } else if (going === 'round' && !calm) {
          // It holds on and goes round, and falls to the bottom once that is too slow
          const t = (now - since) / 1000
          roundSpeed = t < 1.9 ? Math.max(speed, 6.2) : roundSpeed
          if (t >= 1.9) roundSpeed += Math.sin(round) * 26 * h - roundSpeed * 1.9 * h
          round -= roundSpeed * h
          if (t > 4.2 && Math.abs(Math.sin(round / 2)) < 0.06 && Math.abs(roundSpeed) < 0.5) {
            going = 'flat'
            host.hit('soft', 1.8)
            // The turns it made don't count any more, only how far it still is from the bottom
            round -= Math.round(round / (PI * 2)) * PI * 2
          }
        } else {
          going = 'flat'
          round *= Math.exp(-h * 4)
        }
        const lying = going !== 'run' && (calm || now - since > 2300)
        springTo(flop, lying ? 1 : 0, 120, calm ? 24 : 13, h)
        springTo(bounce, 0, 300, 13, h)
        springTo(doorway, 0, 30, calm ? 11 : 2.4, h)
      }
      if (going === 'flat' && now - since > STAY + 1500 && now - touchedAt > 4000) {
        going = 'run'
        speed = calm ? 0 : 0.6
        since = 0
        host.rest()
      }
    },
    draw(now: number) {
      floor()
      stage.draw(Cage)
      fence.draw(identity(), 0.4)
      stage.draw(Stand)
      const m: Mat4 = chain(translate(...AXLE), rotateY(turned))
      stage.draw(Wheel, m)
      // On its feet it stands on the tread; on its back it lies in it
      const lying = clamp(flop.x, 0, 1.1)
      const step = going === 'run' ? Math.abs(Math.sin(gait)) * 0.012 * clamp(speed / 3) : 0
      const depth = mix(WHEEL - 0.128, WHEEL - 0.178, lying) - step - Math.max(0, bounce.x)
      const hamster = chain(
        translate(...AXLE),
        rotateY(-round),
        translate(0, 0, -depth),
        rotateY(-lying * PI + Math.sin(host.idle() / 500) * 0.03 * lying),
        scale(1.1)
      )
      stage.draw(Body, hamster)
      stage.draw(Belt, hamster)
      HIPS.forEach((hip, k) => {
        const swing =
          going === 'run'
            ? Math.sin(gait + (k === 0 || k === 3 ? 0 : PI)) * 0.75 * clamp(speed / 2.2)
            : going === 'round'
              ? (k % 2 ? 0.9 : -0.9) * (1 - lying) + Math.sin(now / 90 + k * 2) * 0.35 * lying
              : Math.sin(host.idle() / 700 + k * 1.7) * 0.12
        stage.draw(Leg, chain(hamster, translate(...hip), rotateY(swing)))
      })
      const hinge = corners[5]
      const ajar = chain(
        translate(hinge[0] - 0.02, hinge[1] - 0.04, DECK + 0.03),
        rotateZ(-2.75 + doorway.x * 0.2)
      )
      doorWire.draw(ajar, 0.55)
      stage.draw(Door, ajar)
    },
  }
}
