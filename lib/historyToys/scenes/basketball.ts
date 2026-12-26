import { NAVY, INK, EMBER, CREAM, BLUE, WOOD, BARK, ASH } from '../colors'
import {
  PI,
  add,
  mul,
  lengthOf,
  clamp,
  identity,
  translate,
  scale,
  rotateX,
  rotateY,
  rotateZ,
  multiply,
  chain,
  apply,
  between,
  type Vec3,
} from '../space'
import { Shape } from '../shape'
import { spring, springTo, dice, Loose, STAY } from '../motion'
import { domeProfile } from '../curves'
import { Cords } from '../cords'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** How far the net stretches, in metres: any more would leave the canvas. */
const LONGEST_PULL = 0.24

/** Basketball: a nest with three eggs sits in the hoop. Each pull on the net, or tap, hatches one. */
export function basketball(stage: Stage, host: ToyHost): Toy {
  const rand = dice(11)
  const RIM = 0.25
  const back = 0.4
  const board = new Shape().box([0, back, 0.27], [0.5, 0.022, 0.36], NAVY)
  const frame = (w: number, h: number, z: number, t: number) => {
    for (const s of [-1, 1]) {
      board
        .box([s * w, back - 0.026, z], [t, 0.006, h + t], CREAM, identity(), 0.001)
        .box([0, back - 0.026, z + s * h], [w - t, 0.006, t], CREAM, identity(), 0.001)
    }
  }
  frame(0.455, 0.315, 0.27, 0.011)
  frame(0.17, 0.13, 0.2, 0.011)
  const ring: Vec3[] = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * PI * 2
    return [Math.cos(a) * RIM, Math.sin(a) * RIM, 0]
  })
  const rim = new Shape()
    .tube(ring, 0.017, EMBER, true, 12)
    .box([0, 0.31, -0.012], [0.07, 0.07, 0.016], EMBER)
    .box([0, back - 0.035, -0.03], [0.09, 0.014, 0.055], EMBER)
  // a bowl of twigs, wider than the ring it sits in
  const bowl = new Shape().lathe(
    [
      [0.001, -0.13],
      [0.12, -0.125],
      [0.2, -0.07],
      [0.232, 0],
      [0.275, 0.03],
      [0.292, 0.08],
      [0.25, 0.125],
      [0.2, 0.1],
      [0.14, 0.055],
      [0.001, 0.04],
    ],
    BARK,
    identity(),
    30
  )
  const twig = (loose: number) => {
    const a = rand() * 6.3
    const h = rand()
    const z = 0.02 + h * 0.115
    const r = 0.298 - Math.abs(h - 0.45) * 0.09
    const s = 0.35 + rand() * 0.4
    const up = (rand() - 0.5) * 0.09
    const c = [WOOD, BARK, ASH, WOOD][Math.floor(rand() * 4)]
    bowl.tube(
      [-1, -0.5, 0, 0.5, 1].map((t): Vec3 => {
        const b = a + t * s
        const q = r + (t > 0 ? t * t * loose : 0) + Math.sin(t * 5 + a) * 0.006
        return [Math.cos(b) * q, Math.sin(b) * q, z + t * up + (t > 0 ? t * loose * 0.4 : 0)]
      }),
      0.0085 + rand() * 0.004,
      c,
      false,
      6
    )
  }
  for (let i = 0; i < 64; i++) {
    twig(0)
  }
  for (let i = 0; i < 12; i++) {
    twig(0.09 + rand() * 0.06)
  }
  for (let i = 0; i < 12; i++) {
    const a = rand() * 6.3
    bowl.tube(
      [0, 0.5, 1].map((t): Vec3 => [
        Math.cos(a + t * 0.5) * (0.21 - t * 0.09),
        Math.sin(a + t * 0.5) * (0.21 - t * 0.09),
        -0.05 - t * 0.09,
      ]),
      0.008,
      WOOD,
      false,
      6
    )
  }
  const Board = board.mesh()
  const Rim = rim.mesh()
  const Nest = bowl.mesh()
  const stick = new Shape()
    .tube(
      [
        [-0.05, 0, 0],
        [0, 0.008, 0],
        [0.05, 0, 0],
      ],
      0.008,
      WOOD,
      false,
      6
    )
    .mesh()
  const H = PI / 2
  const Egg = new Shape().lathe(domeProfile(0.082, 0.108, -H, H, 18), CREAM, identity(), 24).mesh()
  const Cup = new Shape()
    .lathe(
      [...domeProfile(0.082, 0.108, -H, 0.12, 8), [0.07, 0.01], [0.001, -0.06]],
      CREAM,
      identity(),
      24
    )
    .mesh()
  const cap = new Shape().lathe(
    [[0.068, -0.014], ...domeProfile(0.082, 0.108, 0.02, H, 9)],
    CREAM,
    identity(),
    24
  )
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2
    cap.lathe(
      [
        [0.0005, -0.03],
        [0.02, 0.004],
        [0.001, 0.012],
      ],
      CREAM,
      chain(rotateZ(a), translate(0.079, 0, 0)),
      5
    )
  } // the cracked edge
  const Cap = cap.mesh()
  const Neck = new Shape()
    .lathe(
      [
        [0.058, -0.11],
        [0.05, -0.02],
        [0.045, 0.03],
      ],
      BLUE,
      identity(),
      20
    )
    .ball(0.07, BLUE, translate(0, 0, 0.055), 0.96)
    .mesh()
  const beak = new Shape().lathe(
    [
      [0.001, 0],
      [0.036, 0],
      [0.028, 0.03],
      [0.001, 0.088],
    ],
    EMBER,
    chain(translate(0, 0, 0), rotateX(PI / 2), scale(1, 0.55, 1)),
    14
  )
  const Beak = beak.mesh()
  const Mouth = new Shape().ball(0.027, INK).mesh()
  const eggs = [
    [-0.1, 0.03, 0.115, -0.2],
    [0.1, 0.02, 0.12, 0.16],
    [-0.005, -0.085, 0.125, 0.05],
  ].map(([x, y, z, lean], i) => ({
    p: [x, y, z] as Vec3,
    lean,
    up: spring(),
    out: false,
    at: 0,
    face: [-0.75, 0.15, -0.35][i],
    cry: 0,
  }))
  const cords = new Cords(stage)
  const N = 12
  const rows = 5
  const net = [spring(), spring(), spring()]
  const rimDip = spring()
  const nestHop = spring()
  let hand: null | { x: number; y: number; far: number } = null
  let pull: Vec3 = [0, 0, 0]
  let wonAt = 0
  let shells: Loose[] = []
  const knot = (l: number, k: number): Vec3 => {
    const a = ((k + (l % 2) * 0.5) / N) * PI * 2
    const f = l / rows
    const r = RIM * (1 - 0.42 * Math.sqrt(f)) * (1 - 0.3 * f * clamp(-net[2].x * 3))
    const e = f ** 1.4
    return [
      Math.cos(a) * r + net[0].x * e,
      Math.sin(a) * r + net[1].x * e,
      -0.012 - f * 0.4 + net[2].x * e,
    ]
  }
  const cheep = (i: number, d = 0) => {
    host.after(d, () => {
      eggs[i].cry = host.now()
    })
  }
  const hatch = (i: number, now: number, d = 0) => {
    const e = eggs[i]
    if (e.out) return
    e.out = true
    e.at = now + d
    host.after(d, () => host.hit('shell', 1.8))
    cheep(i, d + 160)
  }
  const toss = (v: number) => {
    nestHop.v = Math.max(nestHop.v, v)
    if (host.calm) return
    for (let i = 0; i < 3 + v * 3; i++) {
      const a = rand() * 6.3
      const b = new Loose([Math.cos(a) * 0.3, Math.sin(a) * 0.3 - 0.02, 0.08], 0.01)
      b.v = [Math.cos(a) * (0.3 + rand() * 0.5), Math.sin(a) * 0.5, 0.7 + rand() * v * 0.7]
      b.w = [rand() * 9, rand() * 9 - 4, 5]
      shells.push(b)
    }
  }
  return {
    camera: { yaw: -0.36, pitch: 0.4, middle: [-0.035, 0.1, 0.12], width: 1.18, height: 1.36 },
    down(x, y) {
      hand = { x, y, far: 0 }
      host.hit('net', 0.8)
    },
    move(x, y) {
      if (!hand) return
      const d = stage.drag(x - hand.x, y - hand.y)
      const l = lengthOf(d)
      const m = l > LONGEST_PULL ? LONGEST_PULL / l : 1
      pull = mul(d, m)
      pull[2] = Math.min(0.06, pull[2])
      hand.far = Math.max(hand.far, -pull[2])
    },
    up() {
      if (!hand) return
      const f = -net[2].x
      const now = host.now()
      hand = null
      pull = [0, 0, 0]
      host.hit('net', 1.2 + f * 9)
      if (f > 0.13) {
        toss(clamp(f * 9, 1, 1.9))
        eggs.forEach((_, i) => hatch(i, now, 120 + i * 170))
      } else {
        toss(0.55)
        net[2].v -= 1.6
        const i = [2, 0, 1].find((k) => !eggs[k].out)
        if (i === undefined) {
          cheep(Math.floor(rand() * 3))
        } else {
          hatch(i, now, 90)
        }
      }
    },
    step(dt, now) {
      const h = Math.min(dt, 0.022) / 2
      const soft = host.calm ? 26 : 7
      for (let n = 0; n < 2; n++) {
        for (let i = 0; i < 3; i++) {
          springTo(net[i], pull[i], 320, hand ? 26 : soft, h)
        }
        springTo(rimDip, hand ? clamp(-pull[2]) * 0.42 : 0, 300, host.calm ? 30 : 8, h)
        nestHop.v -= 7.5 * h
        nestHop.x += nestHop.v * h
        if (nestHop.x < 0) {
          if (nestHop.v < -0.5) {
            host.hit('grit', -nestHop.v * 2)
            rimDip.v += 1.1
            net[2].v -= 0.7
          }
          nestHop.x = 0
          nestHop.v = nestHop.v < -0.4 && !host.calm ? nestHop.v * -0.3 : 0
        }
      }
      shells.forEach((b) => b.step(h * 2, 5, 9, -2))
      shells = shells.filter((b) => b.p[2] > -1.2)
      eggs.forEach((e) =>
        springTo(e.up, e.out && now > e.at ? 1 : 0, 190, host.calm ? 28 : 13, h * 2)
      )
      if (!wonAt && eggs.every((e) => e.out && e.up.x > 0.9)) {
        wonAt = now
        host.payoff()
        eggs.forEach((_, i) => cheep(i, 260 + i * 130))
      }
      if (wonAt && !hand && now - wonAt > STAY) {
        wonAt = 0
        eggs.forEach((e) => (e.out = false))
        host.rest()
      }
      if (wonAt && !host.calm && rand() < dt * 0.9) cheep(Math.floor(rand() * 3))
    },
    draw(now) {
      const tip = chain(translate(0, 0.3, 0), rotateX(rimDip.x), translate(0, -0.3, 0))
      const home = multiply(tip, translate(0, 0, nestHop.x))
      stage.draw(Board)
      stage.draw(Rim, tip)
      for (let l = 0; l < rows; l++) {
        for (let k = 0; k < N; k++) {
          const a = apply(tip, knot(l, k))
          cords
            .add(a, apply(tip, knot(l + 1, k)), 0.0052)
            .add(a, apply(tip, knot(l + 1, l % 2 ? k + 1 : k + N - 1)), 0.0052)
        }
      }
      cords.draw()
      stage.draw(Nest, home)
      shells.forEach((b) => stage.draw(stick, b.at, { edge: 1.2 }))
      eggs.forEach((e, i) => {
        const u = e.up.x
        const m = chain(home, translate(...e.p), rotateY(e.lean))
        if (u < 0.02) return stage.draw(Egg, m)
        stage.draw(Cup, m)
        const up = chain(m, translate(0, 0, -0.03 + u * 0.13), rotateZ(e.face))
        const t = (now - e.cry) / 1000
        const wide = host.calm
          ? 0.32
          : 0.1 + 0.42 * Math.max(0, Math.sin(clamp(t / 0.34) * PI)) + (wonAt ? 0.12 : 0)
        const nod = host.calm ? 0 : Math.sin(host.idle() / 240 + i * 2) * 0.05
        const head = chain(up, rotateX(-0.32 * u + nod))
        stage.draw(Neck, head)
        const b = chain(head, translate(0, -0.05, 0.05), rotateX(-0.12), scale(1.3))
        stage.draw(Mouth, multiply(b, translate(0, 0.004, 0)), { edge: 0 })
        stage.draw(Beak, chain(b, translate(0, 0, 0.004), rotateX(-wide)))
        stage.draw(Beak, chain(b, translate(0, 0, -0.004), rotateX(wide), scale(0.9)))
        stage.draw(
          Cap,
          chain(
            head,
            translate(0.004, 0.014, 0.1 - (1 - u) * 0.1),
            rotateX(-0.2),
            rotateY(0.12),
            scale(1 - 0.3 * u)
          )
        )
      })
    },
  }
}

/** Eighteen panels, three to a side of a cube, each its own color with a dark seam between. */
