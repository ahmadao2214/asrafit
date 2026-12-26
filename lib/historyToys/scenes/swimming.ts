import { NAVY, INK, STEEL, EMBER, CREAM, BLUE } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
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
import { ramp } from '../curves'
import { skin } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Swimming: a rubber duck has the lane. Push it under, let go, and it does a somersault. */
export function swimming(stage: Stage, host: ToyHost): Toy {
  const NX = 34
  const NY = 20
  const W = 0.78
  const D = 0.44
  const X = (i: number) => ((i / NX) * 2 - 1) * W
  const Y = (j: number) => ((j / NY) * 2 - 1) * D
  /** Height of the water at each point. */
  let level = new Float32Array((NX + 1) * (NY + 1))
  let levelSpeed = new Float32Array(level.length)
  const at = (i: number, j: number) => j * (NX + 1) + i
  const levelAt = (x: number, y: number) => {
    const i = clamp((x / W + 1) / 2) * NX
    const j = clamp((y / D + 1) / 2) * NY
    const a = Math.min(NX - 1, i | 0)
    const b = Math.min(NY - 1, j | 0)
    const u = i - a
    const w = j - b
    return mix(
      mix(level[at(a, b)], level[at(a + 1, b)], u),
      mix(level[at(a, b + 1)], level[at(a + 1, b + 1)], u),
      w
    )
  }
  const poke = (x: number, y: number, r: number, f: number) => {
    for (let j = 0; j <= NY; j++) {
      for (let i = 0; i <= NX; i++) {
        const d = Math.hypot(X(i) - x, Y(j) - y) / r
        if (d < 1) levelSpeed[at(i, j)] += f * (1 - d * d)
      }
    }
  }
  // the duck: a cream body with its tail up, an Ember bill, and swim goggles
  const g = new Shape()
  const B: Vec3 = CREAM
  skin(
    g,
    24,
    26,
    (u, v) => {
      const t = (1 - Math.cos(v * PI)) / 2
      const a = u * PI * 2
      const x = (t - 0.5) * 0.56
      const r = Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) ** 0.85
      const up = 0.15 * clamp((0.32 - t) / 0.32) ** 1.7
      const h = ramp(
        [
          [0, 0.03],
          [0.25, 0.1],
          [0.65, 0.15],
          [1, 0.12],
        ],
        t
      )
      return [x, Math.cos(a) * r * 0.175, up + Math.sin(a) * r * h + 0.02]
    },
    B,
    { loop: true }
  )
  const HD: Vec3 = [0.155, 0, 0.27]
  g.ball(0.133, B, translate(...HD)).ball(
    1,
    B,
    chain(translate(0.13, 0, 0.14), scale(0.11, 0.105, 0.1))
  )
  for (const s of [-1, 1]) {
    g.ball(
      1,
      B,
      chain(translate(-0.055, s * 0.158, 0.055), rotateY(0.28), scale(0.15, 0.036, 0.078))
    )
  }
  g.ball(
    1,
    EMBER,
    chain(translate(0.3, 0, 0.255), rotateY(-0.16), scale(0.075, 0.066, 0.022))
  ).ball(1, EMBER, chain(translate(0.285, 0, 0.228), rotateY(0.12), scale(0.055, 0.052, 0.018)))
  // goggles: a strap round the head, two lenses, a nose bridge
  const gm = chain(translate(HD[0], 0, HD[2] + 0.028), rotateY(-0.12))
  g.tube(
    Array.from({ length: 30 }, (_, i): Vec3 => {
      const a = (i / 30) * PI * 2
      return apply(gm, [Math.cos(a) * 0.131, Math.sin(a) * 0.131, 0])
    }),
    0.0125,
    INK,
    true,
    8
  )
  for (const s of [-1, 1]) {
    const L = chain(gm, rotateZ(s * 0.62), translate(0.128, 0, 0.002), rotateY(PI / 2))
    g.lathe(
      [
        [0.001, -0.02],
        [0.056, -0.012],
        [0.054, 0.02],
        [0.038, 0.034],
        [0.001, 0.034],
      ],
      (i) => (i === 3 ? BLUE : NAVY),
      L,
      20
    )
  }
  const Duck = g.mesh()
  const disc = new Shape().lathe(
    [
      [0.012, -0.024],
      [0.04, -0.022],
      [0.046, 0],
      [0.04, 0.022],
      [0.012, 0.024],
    ],
    [1, 1, 1],
    rotateY(PI / 2),
    16
  )
  const tint = (c: Vec3) => {
    const q = new Shape()
    q.positions = disc.positions
    q.normals = disc.normals
    q.indices = disc.indices
    q.colors = disc.colors.map(() => c)
    return q.mesh()
  }
  const floats = [tint(EMBER), tint(CREAM), tint(BLUE)]
  const drop = new Shape().ball(0.016, [0.72, 0.84, 0.97]).mesh()
  const hand = fingerTrack(host)
  let duck: Vec3 = [-0.04, 0, 0]
  let duckSpeed: Vec3 = [0, 0, 0]
  let roll = 0
  let rollSpeed = 0
  let held = false
  let goal: Vec3 = [0, 0, 0]
  let grabbedAt: Vec3 = [0, 0, 0]
  let deepest = 0

  let idleSince = 0
  let wonAt = 0
  let drops: { p: Vec3; v: Vec3 }[] = []
  let topMesh: Mesh | undefined
  let sideMesh: Mesh | undefined
  let rimMesh: Mesh | undefined
  let ropeMeshes: (Mesh | undefined)[] = []
  let inWater = true
  let somersault = 0
  let stir = 0
  const burst = (n: number, f: number) => {
    host.hit('water', n > 20 ? 4 : 1.2 + 2 * f)
    if (!host.calm) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * PI * 2
        const s = 0.35 + Math.random() * 0.7
        drops.push({
          p: [duck[0] + Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0.02],
          v: [Math.cos(a) * s, Math.sin(a) * s * 0.7, (1.3 + Math.random() * 1.5) * f],
        })
      }
    }
  }
  return {
    camera: { yaw: 0.36, pitch: 0.36, middle: [0.02, 0, 0.12] as Vec3, width: 1.72, height: 1.7 },
    down(x: number, y: number) {
      hand.down(x, y)
      const s = stage.toCanvas(add(duck, [0.05, 0, 0.12]))
      if (Math.hypot(s[0] - x, s[1] - y) < 88) {
        held = true
        grabbedAt = duck.slice() as Vec3
        goal = grabbedAt
      } else {
        const f = stage.onFloor(x, y)
        if (Math.abs(f[0]) < W && Math.abs(f[1]) < D) {
          poke(f[0], f[1], 0.13, -0.9)
          host.hit('water', 0.9)
        }
      }
    },
    move(x: number, y: number) {
      const [dx, dy] = hand.move(x, y)
      if (!held) return
      const d = stage.drag(dx, dy)
      goal = [
        clamp(grabbedAt[0] + dx / 210, -0.44, 0.42),
        0,
        clamp(grabbedAt[2] + d[2], -0.36, 0.75),
      ]
    },
    up() {
      if (!held) return
      held = false
      idleSince = host.now()
      if (hand.tap) {
        duckSpeed[2] = -2.4
        deepest = 0.24
        host.hit('water', 1.8, 1.3)
      }
    },
    step(dt: number, now: number) {
      const h = Math.min(dt, 0.022) / 2
      for (let n = 0; n < 2; n++) {
        for (let j = 0; j <= NY; j++) {
          for (let i = 0; i <= NX; i++) {
            const c = level[at(i, j)]
            const a = level[at(Math.max(0, i - 1), j)]
            const b = level[at(Math.min(NX, i + 1), j)]
            const e = level[at(i, Math.max(0, j - 1))]
            const f = level[at(i, Math.min(NY, j + 1))]
            levelSpeed[at(i, j)] += ((a + b + e + f - 4 * c) * 760 - c * 14) * h
          }
        }
        for (let i = 0; i < level.length; i++) {
          levelSpeed[i] *= 1 - 2.2 * h
          level[i] = clamp(level[i] + levelSpeed[i] * h, -0.09, 0.09)
        }
        const s = levelAt(duck[0], 0)
        const under = s - duck[2]
        if (held) {
          duckSpeed = mul(sub(goal, duck), 12)
          deepest = Math.max(deepest, under)
        } else {
          if (duck[2] < s + 0.13) {
            duckSpeed[2] += (under * 105 - duckSpeed[2] * (duckSpeed[2] > 0 ? 1.1 : 4.2)) * h
            duckSpeed[0] += (-0.04 - duck[0]) * 1.6 * h
            duckSpeed[0] *= 1 - 1.6 * h
          } else {
            duckSpeed[2] -= 6.5 * h
          }
        }
        const was = duck[2]
        duck = add(duck, mul(duckSpeed, h))
        duck[0] = clamp(duck[0], -0.46, 0.44)
        if (!held && duck[2] < -0.37) {
          duck[2] = -0.37
          duckSpeed[2] = Math.max(0, duckSpeed[2])
        }
        /* only for a moment after a touch, or duck and water keep each other going */
        stir = held ? 1 : stir * (1 - 2.4 * h)
        if (stir > 0.05 && Math.abs(under) < 0.16)
          poke(duck[0], 0, 0.24, duckSpeed[2] * -9 * h * stir)
        if (stir > 0.05 && Math.abs(duckSpeed[0]) > 0.15)
          poke(duck[0] + Math.sign(duckSpeed[0]) * 0.22, 0, 0.13, Math.abs(duckSpeed[0]) * 5 * h)
        if (!held && was < 0.02 && duck[2] >= 0.02 && duckSpeed[2] > 1.1) {
          burst(deepest > 0.18 ? 26 : 8, clamp(duckSpeed[2] / 2.4, 0.4, 1))
          if (deepest > 0.18) {
            wonAt = now
            host.payoff()
            somersault = host.calm ? 0 : 1
            duckSpeed[2] = Math.min(duckSpeed[2], 2.7)
          }
          deepest = 0
        }
        if (!held && was > 0.04 && duck[2] <= 0.04 && duckSpeed[2] < -1) {
          poke(duck[0], 0, 0.26, duckSpeed[2] * 0.7)
          burst(9, 0.6)
          somersault = 0
          roll = roll % (PI * 2)
          if (roll > PI) roll -= PI * 2
        }
      }
      if (somersault) {
        roll += dt * 8.6
      } else {
        const want = held
          ? clamp((goal[0] - duck[0]) * -1.4, -0.4, 0.4)
          : clamp((levelAt(duck[0] - 0.2, 0) - levelAt(duck[0] + 0.2, 0)) * 1.8, -0.35, 0.35)
        rollSpeed += ((want - roll) * 90 - rollSpeed * 9) * dt
        roll += rollSpeed * dt
      }
      if (!held && Math.random() < dt * 1.1 * host.idlePace()) poke(duck[0], 0, 0.2, -0.11)
      drops = drops.filter((d) => {
        d.v = add(d.v, [0, 0, -6.5 * dt])
        d.p = add(d.p, mul(d.v, dt))
        if (d.p[2] < 0 && d.v[2] < 0) {
          if (Math.abs(d.p[0]) < W && Math.abs(d.p[1]) < D) {
            poke(d.p[0], d.p[1], 0.07, -0.25)
            host.hit('water', 0.4, 0.5)
          }
          return false
        }
        return true
      })
      if (wonAt && now - wonAt > 6000 && !held) {
        wonAt = 0
        host.rest()
      }
    },
    draw() {
      const BED = -0.42
      const f = (u: number, w: number): Vec3 => [
        (u * 2 - 1) * W,
        (w * 2 - 1) * D,
        level[at(Math.round(u * NX), Math.round(w * NY))],
      ]
      stage.draw(
        Duck,
        chain(
          translate(...duck),
          translate(0, 0, 0.12),
          rotateY(roll),
          rotateZ(-0.42),
          scale(1.2),
          translate(0, 0, -0.1)
        )
      )
      for (const [k, y] of [-0.33, 0.33].entries()) {
        for (let i = 0; i < 17; i++) {
          const x = -0.72 + i * 0.09
          const c = i < 3 || i > 13 ? 0 : i % 4 < 2 ? 2 : 1
          stage.draw(
            floats[c],
            chain(
              translate(x, y, levelAt(x, y) + 0.012),
              rotateY(-(levelAt(x + 0.05, y) - levelAt(x - 0.05, y)) * 6)
            ),
            { edge: 1.3 }
          )
        }
        ropeMeshes[k] = outlineByNormals(
          new Shape().tube(
            Array.from({ length: 20 }, (_, i): Vec3 => {
              const x = -W + (i / 19) * 2 * W
              return [x, y, levelAt(x, y) + 0.012]
            }),
            0.008,
            STEEL,
            false,
            6
          )
        ).mesh(ropeMeshes[k])
        stage.draw(ropeMeshes[k], identity(), { edge: 0 })
      }
      for (const d of drops) {
        stage.draw(drop, translate(...d.p), { edge: 1 })
      }
      // the water: a block cut out of the pool, seen through
      const s = outlineByNormals(
        skin(
          skin(
            new Shape(),
            NX,
            1,
            (u, w) => {
              const t = f(u, 0)
              return [t[0], t[1], w ? t[2] : BED]
            },
            BLUE
          ),
          NY,
          1,
          (u, w) => {
            const t = f(1, u)
            return [t[0], t[1], w ? t[2] : BED]
          },
          BLUE
        )
      )
      sideMesh = s.mesh(sideMesh)
      topMesh = outlineByNormals(skin(new Shape(), NX, NY, f, [0.42, 0.62, 0.88])).mesh(topMesh)
      stage.draw(sideMesh, identity(), { glass: 0.62, edge: 0 })
      stage.draw(topMesh, identity(), { glass: 0.42, edge: 0 })
      const e = new Shape()
      const row = (n: number, q: (t: number) => Vec3) =>
        e.tube(
          Array.from({ length: n + 1 }, (_, i) => q(i / n)),
          0.0032,
          CREAM,
          false,
          5
        )
      row(NX, (t) => f(t, 0))
      row(NY, (t) => f(1, t))
      row(NX, (t) => f(t, 1))
      row(NY, (t) => f(0, t))
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [1, 1],
      ]) {
        const q = f(a, b)
        row(1, (t) => [q[0], q[1], mix(q[2], BED, t)])
      }
      row(1, (t) => [mix(-W, W, t), -D, BED])
      row(1, (t) => [W, mix(-D, D, t), BED])
      rimMesh = outlineByNormals(e).mesh(rimMesh)
      stage.draw(rimMesh, identity(), { flat: stage.thread, edge: 0 })
    },
  }
}
