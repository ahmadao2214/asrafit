import { NAVY, INK, STEEL, EMBER, CREAM, BLUE, SKY } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
  unit,
  lengthOf,
  clamp,
  mix,
  ease,
  lerp,
  identity,
  translate,
  scale,
  rotateX,
  rotateY,
  rotateZ,
  chain,
  apply,
  type Vec3,
} from '../space'
import { Shape, type Mesh } from '../shape'
import { springTo, dice, type Spring } from '../motion'
import { smoothCurve } from '../curves'
import { floorLine } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

class Rope {
  p: Vec3[]
  q: Vec3[]
  on = true
  constructor(
    public home: Vec3[],
    public d: number
  ) {
    this.p = home.map((v) => v.slice() as Vec3)
    this.q = this.p.map((v) => v.slice() as Vec3)
  }
  put() {
    this.p = this.home.map((v) => v.slice() as Vec3)
    this.q = this.p.map((v) => v.slice() as Vec3)
    this.on = true
  }
  step(h: number, pin: (i: number) => Vec3 | null, keep: (p: Vec3) => void) {
    const { p, q } = this
    for (let i = 0; i < p.length; i++) {
      const a = p[i]
      const b = q[i]
      q[i] = a
      p[i] = [
        a[0] + (a[0] - b[0]) * 0.975,
        a[1] + (a[1] - b[1]) * 0.975,
        a[2] + (a[2] - b[2]) * 0.975 - 9.8 * h * h,
      ]
    }
    for (let k = 0; k < 8; k++) {
      for (let i = 0; i < p.length; i++) {
        const g = pin(i)
        if (g) p[i] = g
      }
      for (let i = 1; i < p.length; i++) {
        const e = sub(p[i], p[i - 1])
        const l = lengthOf(e) || 1e-6
        const m = mul(e, ((l - this.d) / l) * 0.5)
        p[i - 1] = add(p[i - 1], m)
        p[i] = sub(p[i], m)
      } /* a little stiffness, so it never folds into a zigzag */
      for (let i = 2; i < p.length; i++) {
        const e = sub(p[i], p[i - 2])
        const l = lengthOf(e) || 1e-6
        if (l < this.d * 1.75) {
          const m = mul(e, ((l - this.d * 1.75) / l) * 0.35)
          p[i - 2] = add(p[i - 2], m)
          p[i] = sub(p[i], m)
        }
      }
      p.forEach(keep)
    }
  }
}
/** Lacrosse: the pocket strains spaghetti. Lift the stick and the pasta drops in the pot, with the ball in it. */
export function lacrosse(stage: Stage, host: ToyHost): Toy {
  const ZR = 0.52
  const D = 0.19
  const HEAD_ = BLUE
  const half: [number, number][] = [
    [0.36, 0],
    [0.34, 0.05],
    [0.2, 0.1],
    [0.02, 0.175],
    [-0.18, 0.225],
    [-0.32, 0.19],
    [-0.39, 0.1],
    [-0.405, 0],
  ]
  const loop = smoothCurve(
    [
      ...half,
      ...half
        .slice(1, -1)
        .reverse()
        .map(([x, y]) => [x, -y] as [number, number]),
      half[0],
    ].map(([x, y]) => [x, y, 0] as Vec3),
    6
  ).slice(0, -1)
  const CX = -0.06
  const rad = (a: number) => {
    let m = 9
    let r = 0.2
    for (const p of loop) {
      const d = Math.abs(((Math.atan2(p[1], p[0] - CX) - a + 9 * PI) % (2 * PI)) - PI)
      if (d < m) {
        m = d
        r = Math.hypot(p[0] - CX, p[1])
      }
    }
    return r
  }
  const sag = (x: number, y: number) => {
    const k = Math.hypot(x - CX, y) / rad(Math.atan2(y, x - CX))
    return { k, z: -D * (1 - k * k) }
  }
  const head = new Shape()
    .tube(
      loop.map((p) => [p[0], p[1], 0.012]),
      0.023,
      HEAD_,
      true,
      12
    )
    .tube(
      loop.map((p) => [mix(CX, p[0], 0.95), p[1] * 0.95, -0.05]),
      0.011,
      HEAD_,
      true,
      8
    )
  for (let i = 2; i < loop.length; i += 5) {
    head.tube(
      [
        [loop[i][0], loop[i][1], 0],
        [mix(CX, loop[i][0], 0.95), loop[i][1] * 0.95, -0.05],
      ],
      0.01,
      HEAD_,
      false,
      8
    )
  }
  head.lathe(
    [
      [0.001, 0],
      [0.034, 0],
      [0.03, 0.1],
      [0.001, 0.1],
    ],
    HEAD_,
    chain(translate(0.34, 0, 0.005), rotateY(PI / 2)),
    18
  )
  const shaft = new Shape().lathe(
    [
      [0.001, 0.08],
      [0.024, 0.08],
      [0.024, 0.16],
      [0.0245, 0.16],
      [0.0245, 0.2],
      [0.024, 0.2],
      [0.024, 0.52],
      [0.027, 0.52],
      [0.027, 0.7],
      [0.034, 0.7],
      [0.034, 0.75],
      [0.001, 0.75],
    ],
    (i) => (i === 3 ? EMBER : i < 7 ? NAVY : INK),
    chain(translate(0.34, 0, 0.005), rotateY(PI / 2)),
    8
  )
  const net = new Shape()
  for (const s of [1, -1]) {
    for (let c = -0.62; c < 0.62; c += 0.075) {
      let run: Vec3[] = []
      const flush = () => {
        if (run.length > 2) net.tube(run, 0.006, STEEL, false, 5)
        run = []
      }
      for (let x = -0.42; x <= 0.4; x += 0.016) {
        const y = s * (x - CX) + c
        const e = sag(x, y)
        if (e.k < 0.97) {
          run.push([x, y, e.z - 0.045])
        } else {
          flush()
        }
      }
      flush()
    }
  }
  // the pasta: loops lying in the pocket, and strands over the side
  const pile = new Shape()
  const rnd = dice(21)
  pile.ball(1, mul(CREAM, 0.86), chain(translate(CX - 0.02, 0, -0.07), scale(0.27, 0.165, 0.13)))
  for (let i = 0; i < 26; i++) {
    const w = 0.35 + rnd() * 0.5
    const a0 = rnd() * 6
    const e = 0.5 + rnd() * 0.45
    const wob = 2 + Math.floor(rnd() * 3)
    const lift = rnd() * 0.035
    const tw = rnd() * PI
    pile.tube(
      Array.from({ length: 30 }, (_, k) => {
        const a = a0 + (k / 29) * PI * (1.3 + rnd() * 0.02)
        const r = w * (1 + 0.16 * Math.sin(a * wob + i))
        const x = Math.cos(a) * r
        const y = Math.sin(a) * r * e
        const X = x * Math.cos(tw) - y * Math.sin(tw)
        const Y = x * Math.sin(tw) + y * Math.cos(tw)
        const q = Math.min(0.96, X * X + Y * Y)
        return [
          CX - 0.02 + X * 0.285,
          Y * 0.175,
          -0.07 + Math.sqrt(1 - q) * 0.135 + 0.008 + lift,
        ] as Vec3
      }),
      0.0125,
      i % 3 ? CREAM : mul(CREAM, 0.92),
      false,
      8
    )
  }
  const bowl: [number, number][] = [
    [0.001, 0.02],
    [0.2, 0.02],
    [0.32, 0.06],
    [0.41, 0.17],
    [0.44, 0.32],
    [0.44, ZR - 0.03],
    [0.001, ZR - 0.03],
  ]
  const pot = new Shape()
    .lathe(
      [
        [0.42, ZR - 0.045],
        [0.462, ZR - 0.045],
        [0.462, ZR - 0.022],
        [0.42, ZR - 0.022],
        [0.42, ZR - 0.045],
      ],
      STEEL,
      identity(),
      60
    )
    .lathe(
      [
        [0.001, 0],
        [0.25, 0],
        [0.27, 0.025],
        [0.001, 0.025],
      ],
      NAVY,
      identity(),
      44
    )
  for (const s of [-1, 1]) {
    pot.tube(
      smoothCurve(
        [
          [-0.09, s * 0.45, ZR - 0.034],
          [-0.07, s * 0.54, ZR - 0.034],
          [0.07, s * 0.54, ZR - 0.034],
          [0.09, s * 0.45, ZR - 0.034],
        ],
        6
      ),
      0.016,
      NAVY
    )
  }
  const Pot = pot.mesh()
  const Glass = new Shape().lathe(bowl, SKY, identity(), 60).mesh()
  const Water = new Shape()
    .lathe(
      [
        [0.392, 0.17],
        [0.001, 0.17],
      ],
      SKY,
      identity(),
      50
    )
    .mesh()
  const Head = head.mesh()
  const Shaft = shaft.mesh()
  const Net = net.mesh()
  const Pile = pile.mesh()
  const Ball = new Shape().ball(0.088, EMBER).mesh()
  const floor = floorLine(stage, 1.0, 0.1)
  const ropes = [14, 20, 26, 31, 50, 55, 61, 66].map((i, k) => {
    const e = loop[i % loop.length]
    const o = unit([e[0] - CX, e[1], 0])
    const n = 5 + ((k * 3) % 4)
    const a: Vec3[] = [
      [mix(CX, e[0], 0.7), e[1] * 0.7, 0.05],
      [mix(CX, e[0], 0.88), e[1] * 0.88, 0.05],
      [e[0] + o[0] * 0.012, e[1] + o[1] * 0.012, 0.045],
    ]
    for (let j = 0; j < n; j++) {
      a.push([e[0] + o[0] * 0.034, e[1] + o[1] * 0.034, 0.01 - j * 0.042])
    }
    return new Rope(
      a.map((p) => add(p, [0, 0, ZR])),
      0.044
    )
  })
  let noodles: Mesh | undefined
  let steam: Mesh | undefined
  let raised: Spring = { x: 0, v: 0 }
  let yaw: Spring = { x: 0, v: 0 }
  let hold: null | { x: number; y: number } = null
  let liftTo = 0
  let yawTo = 0
  let taps = 0
  let dumpedAt = 0
  let backSince = 0
  let ballAt: Vec3 = [0, 0, 0]
  let paid = false
  /** The pasta has been heard landing in the pot, and the ball leaving it. */
  let heard = 0
  const REST: Vec3 = [CX - 0.02, -0.01, 0.145] // where the stick is and how far it has rolled over, then the pasta and the ball
  const pose = (now: number) => {
    let z = raised.x
    let roll = 0
    let load = raised.x
    let fall = 0
    if (dumpedAt) {
      const t = host.calm ? 9 : (now - dumpedAt) / 1000
      z = mix(raised.x, 0.5, ease(t / 0.3)) * (1 - 0.6 * ease((t - 1.35) / 0.35))
      roll = PI * (ease((t - 0.18) / 0.3) - ease((t - 0.75) / 0.3))
      fall = clamp((t - 0.42) / 0.36)
      load = mix(Math.min(z, 0.5), -0.3, fall * fall)
    }
    if (backSince) {
      const t = host.calm ? 1 : (now - backSince) / 1000
      z = 0.2 * (1 - ease(t / 0.3)) - 0.2 * Math.sin(clamp((t - 0.1) / 0.8) * PI)
      fall = 1 - ease((t - 0.35) / 0.55)
      load = mix(z, -0.3, fall)
    }
    return { z, roll, load, fall }
  }
  const dumpPasta = (now: number) => {
    dumpedAt = now
    paid = false
    heard = 0
    host.hit('air', 2)
  }
  return {
    camera: { yaw: -0.36, pitch: 0.6, middle: [0.17, 0, 0.36] as Vec3, width: 1.8, height: 1.6 },
    down(x: number, y: number) {
      hold = { x, y }
      liftTo = 0
      if (dumpedAt || backSince) return
      if (!host.calm) raised.v += 1.1
      host.hit('net', 0.8)
      taps++
    },
    move(x: number, y: number) {
      if (!hold || dumpedAt || backSince) return
      const d = stage.drag(x - hold.x, y - hold.y)
      liftTo = clamp(d[2] * 0.9, 0, 0.5)
      yawTo = clamp(d[0] * 0.5, -0.3, 0.3)
      if (liftTo > 0.3) dumpPasta(host.now())
    },
    up() {
      if (hold && taps > 2 && liftTo < 0.03 && !dumpedAt && !backSince) dumpPasta(host.now())
      hold = null
      liftTo = 0
      yawTo = 0
    },
    step(dt: number, now: number) {
      springTo(raised, hold && !dumpedAt ? liftTo : 0, 170, 11, dt)
      if (raised.x < 0) {
        raised.x = 0
        host.hit('china', -raised.v * 1.5, 1.8)
        raised.v = Math.abs(raised.v) * 0.25
      }
      springTo(yaw, hold && !dumpedAt ? yawTo : 0, 110, 9, dt)
      const o = pose(now)
      const t = dumpedAt ? (host.calm ? 9 : (now - dumpedAt) / 1000) : 0
      if (dumpedAt) {
        if (heard < 1 && t > 0.74) {
          heard = 1
          host.hit('water', 2.6, 1.5)
          host.hit('soft', 3)
        }
        if (heard < 2 && t > 0.95) {
          heard = 2
          host.hit('pop', 2)
        }
        if (!paid && t > 1.7) {
          paid = true
          host.hit('net', 2.6)
          host.hit('leather', 2, 0.8)
          raised.v = -0.5
          host.payoff()
        }
        if (now - dumpedAt > 8500 && !hold) {
          dumpedAt = 0
          backSince = now
          taps = 0
          host.rest()
        }
      }
      if (backSince && (host.calm || now - backSince > 950)) {
        backSince = 0
        ropes.forEach((r) => r.put())
      }
      const S = chain(translate(0, 0, ZR + o.z), rotateZ(yaw.x))
      const loose = o.fall > 0
      const h = Math.min(dt, 0.022) / 2
      if (!(host.calm && !hold && !dumpedAt)) {
        for (let k = 0; k < 2; k++) {
          for (const r of ropes) {
            r.step(
              h,
              (i) => (!loose && i < 4 ? apply(S, sub(r.home[i], [0, 0, ZR])) : null),
              (p) => {
                const w = Math.hypot(p[0], p[1])
                const m = p[2] < 0.3 ? mix(0.24, 0.38, clamp((p[2] - 0.03) / 0.2)) : 0.42
                if (loose && w > m) {
                  p[0] *= m / w
                  p[1] *= m / w
                }
                if (p[2] < 0.05) p[2] = 0.05
              }
            )
          }
        }
      }
      const L: Vec3 = [REST[0], REST[1], ZR + o.load + REST[2]]
      ballAt = L
      if (dumpedAt) {
        const seat: Vec3 = [CX, 0, ZR + o.z - D + 0.088 - 0.01]
        if (host.calm) {
          ballAt = seat
        } else if (t > 0.95) {
          const u = clamp((t - 0.95) / 0.75)
          ballAt = add(lerp([CX, 0, 0.3], seat, u), [0, 0, 3.0 * u * (1 - u)])
          if (u < 0.35) ballAt[1] -= 0.0
        }
      }
      if (backSince) ballAt = lerp([CX, 0, ZR + o.z - D + 0.05], L, 1 - o.fall)
    },
    draw(now: number) {
      const o = pose(now)
      floor()
      stage.draw(Pot)
      const S = chain(translate(0, 0, ZR + o.z), rotateZ(yaw.x), rotateX(o.roll))
      stage.draw(Net, S, { edge: 0 })
      stage.draw(Head, S)
      stage.draw(Shaft, S)
      const f = o.fall
      stage.draw(
        Pile,
        chain(
          translate(0, 0, ZR + o.load),
          rotateZ(yaw.x * (1 - f)),
          translate(CX * f * -1, 0, 0),
          scale(1 - 0.05 * f, 1 + 0.35 * f, 1 - 0.25 * f)
        ),
        { edge: 1 }
      )
      const g = new Shape()
      for (const r of ropes) {
        g.tube(smoothCurve(r.p, 2), 0.0125, CREAM, false, 7)
      }
      noodles = g.mesh(noodles)
      stage.draw(noodles, identity(), { edge: 1 })
      stage.draw(Ball, translate(...ballAt))
      stage.draw(Water, identity(), { flat: SKY, edge: 0, alpha: 0.28 })
      stage.draw(Glass, identity(), { glass: 0.16 })
      const s = new Shape()
      for (const k of [-1, 0, 1]) {
        s.tube(
          Array.from({ length: 16 }, (_, i) => {
            const u = i / 15
            return [
              CX + k * 0.13 + Math.sin(u * 7 + k * 2 - host.idle() / 460) * 0.03 * (0.4 + u),
              0.1,
              ZR + 0.26 + u * (0.2 + (k ? 0 : 0.07)),
            ] as Vec3
          }),
          (i) => 0.009 * Math.sin(((i + 0.6) / 16.2) * PI),
          [1, 1, 1],
          false,
          6
        )
      }
      steam = s.mesh(steam)
      if (!dumpedAt) stage.draw(steam, identity(), { flat: stage.thread, edge: 0, alpha: 0.5 })
    },
  }
}
