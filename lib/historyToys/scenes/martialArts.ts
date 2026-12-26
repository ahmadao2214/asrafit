import { INK, IRON, EMBER, CREAM, BLUE, PINE } from '../colors'
import {
  PI,
  add,
  mul,
  clamp,
  mix,
  ease,
  lerp,
  identity,
  translate,
  rotateX,
  rotateY,
  rotateZ,
  chain,
  type Vec3,
} from '../space'
import { Shape, outlineByNormals, type Mesh } from '../shape'
import { fingerTrack } from '../motion'
import { skin, floorLine, type Paint } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Martial arts: the breaking boards make a tea table. Press the top one until it snaps. */
export function martialArts(stage: Stage, host: ToyHost): Toy {
  const BH = 0.4
  const TK = 0.036
  const GAP = 0.05
  const BL = 0.62
  const TOP = BH + GAP * 3 - (GAP - TK)
  const S = 0.34
  const block = new Shape()
  for (const s of [-1, 1]) {
    const x = s * 0.52
    const D = 0.2
    block
      .box([x, 0, 0.03], [0.18, D, 0.03], IRON, identity(), 0.008)
      .box([x, 0, BH - 0.03], [0.18, D, 0.03], IRON, identity(), 0.008)
    for (const o of [-0.155, 0, 0.155]) {
      block.box([x + o, 0, BH / 2], [0.025, D, BH / 2 - 0.02], IRON, identity(), 0.006)
    }
    block.box([x, 0.02, BH / 2], [0.17, 0.012, BH / 2 - 0.02], INK, identity(), 0.004)
  }
  // half a board: the broken end is a row of splinters
  const half = new Shape()
  const Z = 7
  const tooth = (y: number) => 0.012 + 0.03 * (Math.round(y * Z) % 2) + 0.012 * Math.sin(y * 17)
  for (let k = 0; k < Z; k++) {
    const y0 = k / Z
    const y1 = (k + 1) / Z
    const cut = tooth(y0) - 0.02
    half.box(
      [(cut + BL) / 2, -0.19 + (y0 + y1) * 0.19, TK / 2],
      [(BL - cut) / 2, 0.19 / Z + 0.0002, TK / 2],
      PINE,
      identity(),
      0.0004
    )
  }
  const Block = block.mesh()
  const Half = half.mesh()
  const floor = floorLine(stage, 1.15)
  const hand = fingerTrack(host) // the teapot, wearing the black belt
  const pot = new Shape()
  pot
    .lathe(
      [
        [0.001, 0],
        [0.09, 0],
        [0.1, 0.012],
        [0.145, 0.05],
        [0.172, 0.11],
        [0.168, 0.165],
        [0.13, 0.215],
        [0.08, 0.238],
        [0.001, 0.24],
      ],
      CREAM,
      identity(),
      36
    )
    .lathe(
      [
        [0.001, 0.25],
        [0.075, 0.244],
        [0.085, 0.232],
        [0.001, 0.23],
      ].reverse() as [number, number][],
      CREAM,
      identity(),
      28
    )
    .ball(0.024, EMBER, translate(0, 0, 0.268))
  pot
    .tube(
      [
        [0.14, 0, 0.075],
        [0.21, 0, 0.1],
        [0.245, 0, 0.17],
        [0.285, 0, 0.215],
      ],
      (i) => [0.04, 0.032, 0.024, 0.02][i],
      CREAM,
      false,
      14
    )
    .tube(
      Array.from({ length: 14 }, (_, i): Vec3 => {
        const a = 0.06 + (i / 13) * (PI - 0.12)
        return [Math.cos(a) * 0.132, 0, 0.205 + Math.sin(a) ** 0.8 * 0.175]
      }),
      0.0145,
      INK,
      false,
      10
    )
  pot.lathe(
    [
      [0.17, 0.088],
      [0.183, 0.092],
      [0.183, 0.128],
      [0.17, 0.132],
    ],
    INK,
    identity(),
    36
  )
  const Pot = pot.mesh()
  const Knot = new Shape().box([0, -0.01, 0], [0.034, 0.02, 0.027], INK, rotateY(0.2), 0.008).mesh()
  const Tail = new Shape()
    .box([0, 0, -0.07], [0.021, 0.006, 0.07], INK, identity(), 0.003)
    .box([0, -0.0005, -0.119], [0.0215, 0.0066, 0.007], EMBER, identity(), 0.001)
    .mesh()
  const Cup = new Shape()
    .lathe(
      [
        [0.001, 0],
        [0.036, 0],
        [0.056, 0.03],
        [0.062, 0.078],
        [0.054, 0.078],
        [0.048, 0.05],
        [0.001, 0.05],
      ],
      (i) => (i > 4 ? [0.62, 0.36, 0.2] : BLUE),
      identity(),
      28
    )
    .mesh()
  type Bit = { p: Vec3; v: Vec3; a: number; w: number; home: Vec3; land: Vec3 }
  const bit = (h: Vec3, l: Vec3): Bit => ({
    p: h.slice() as Vec3,
    v: [0, 0, 0],
    a: 0,
    w: 0,
    home: h,
    land: l,
  })
  const things = [
    bit([-0.03, 0.02, TOP], [0, 0, 0.215]),
    bit([-0.4, -0.06, TOP], [-0.61, -0.02, BH]),
    bit([0.41, -0.07, TOP], [0.61, -0.02, BH]),
  ]
  let boardBend = 0
  let bendSpeed = 0
  let held = false
  let pressing = false
  let brokeAt = 0
  let backSince = 0
  let idleSince = 0

  let plank: Mesh
  /** The bend the board was last built with. */
  let drawnBend = -1
  let steam: Mesh | undefined
  let beltSwing = 0
  let beltSpeed = 0
  let splinters: { p: Vec3; v: Vec3; a: number }[] = []
  const Chip = new Shape().box([0, 0, 0], [0.022, 0.007, 0.006], PINE).mesh()
  const snap = () => {
    brokeAt = host.now()
    host.hit('snap', 4)
    bendSpeed = 0
    host.payoff()
    if (host.calm) {
      things.forEach((t) => (t.p = t.land.slice() as Vec3))
      return
    }
    things.forEach((t, i) => {
      const T0 = i ? 0.86 : 1.02
      const g = 7.2
      t.v = [
        (t.land[0] - t.p[0]) / T0,
        (t.land[1] - t.p[1]) / T0,
        (t.land[2] - t.p[2] + (g * T0 * T0) / 2) / T0,
      ]
      t.w = ((i === 1 ? -1 : 1) * PI * 2) / T0
    })
    for (let i = 0; i < 14; i++) {
      splinters.push({
        p: [(Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.36, TOP - 0.05],
        v: [(Math.random() - 0.5) * 1.5, -Math.random() * 0.8, 0.6 + Math.random() * 1.9],
        a: Math.random() * 6,
      })
    }
  }
  return {
    camera: { yaw: 0.3, pitch: 0.27, middle: [0, 0, 0.42] as Vec3, width: 1.72, height: 1.7 },
    down(x: number, y: number) {
      hand.down(x, y)
      if (brokeAt || backSince) {
        if (brokeAt) {
          beltSpeed += 5
          host.hit('cloth', 1.6)
        }
        return
      }
      const a = stage.toCanvas([-0.7, 0, TOP])
      const b = stage.toCanvas([0.7, 0, TOP])
      if (
        x > a[0] - 20 &&
        x < b[0] + 20 &&
        y > Math.min(a[1], b[1]) - 130 &&
        y < Math.max(a[1], b[1]) + 80
      ) {
        held = true
        bendSpeed += 0.5
        host.hit('wood', 0.8, 1.6)
      }
    },
    move(x: number, y: number) {
      const [dx, dy] = hand.move(x, y)
      if (!held || hand.tap) return
      pressing = true
      const was = boardBend
      boardBend = clamp((dy + Math.abs(dx) * 0.25) / 1100, -0.01, 0.1)
      if (Math.floor(boardBend * 60) > Math.floor(was * 60)) host.hit('creak', boardBend * 30)
      if (boardBend > 0.085) {
        held = pressing = false
        snap()
      }
    },
    up() {
      if (held && hand.tap) snap()
      held = pressing = false
      idleSince = host.now()
    },
    step(dt: number, now: number) {
      const h = Math.min(dt, 0.022)
      if (!pressing && !brokeAt) {
        bendSpeed += (-boardBend * 1500 - bendSpeed * 13) * h
        boardBend += bendSpeed * h
      }
      beltSpeed += (-beltSwing * 90 - beltSpeed * 5 - (things[0].v[2] || 0) * 9) * h
      beltSwing = clamp(beltSwing + beltSpeed * h, -1.2, 1.2)
      if (brokeAt) {
        const t = (now - brokeAt) / 1000
        things.forEach((q, i) => {
          if (host.calm) return
          const T0 = i ? 0.86 : 1.02
          if (t < T0) {
            q.v[2] -= 7.2 * h
            q.p = add(q.p, mul(q.v, h))
            q.a += q.w * h
          } else if (q.w) {
            q.w = 0
            q.a = 0
            // The iron pot, or a cup
            if (i) host.hit('china', 2)
            else host.hit('metal', 2.4, 1.5)
            q.v = [0, 0, 0]
            q.p = q.land.slice() as Vec3
          }
        })
        if (t > 7 && now - idleSince > 5000) {
          brokeAt = 0
          backSince = now
        }
      }
      if (backSince) {
        const t = (now - backSince) / 1000
        things.forEach((q, i) => {
          const k = ease((t - 0.35 - i * 0.12) * 1.8)
          q.p = lerp(q.land, q.home, k)
          q.p[2] += Math.sin(PI * k) * (host.calm ? 0 : 0.3)
        })
        if (t > 1.3) {
          backSince = 0
          boardBend = 0
          bendSpeed = 0
          things.forEach((q) => (q.p = q.home.slice() as Vec3))
          host.rest()
        }
      }
      splinters = splinters.filter((c) => {
        c.v[2] -= 6.5 * h
        c.p = add(c.p, mul(c.v, h))
        c.a += 9 * h
        return c.p[2] > -0.05
      })
    },
    draw(now: number) {
      floor()
      stage.draw(Block)
      const t = brokeAt ? (now - brokeAt) / 1000 : 0
      const r = backSince ? 1 - ease((now - backSince) / 520) : 1
      const dip = (x: number) =>
        -Math.max(0, boardBend) * Math.max(0, 1 - (x / S) ** 2) * (boardBend > 0 ? 1 : 0) -
        Math.min(0, boardBend) * Math.max(0, 1 - (x / S) ** 2)
      if (brokeAt || backSince) {
        const fall = Math.atan2(BH, S - 0.0)
        for (let i = 0; i < 3; i++) {
          const k = host.calm ? 1 : backSince ? r : ease((t - (2 - i) * 0.045) * 3.4) ** 1.15
          const a = fall * k
          for (const s of [-1, 1]) {
            const px = S * mix(1, 1, k)
            const lift = i * GAP
            const M = chain(
              translate(s * px, 0, BH),
              s < 0 ? rotateZ(PI) : identity(),
              rotateY(-a),
              translate(mix(-S, -S / Math.cos(fall) + 0.01 + i * 0.012, k), 0, lift)
            )
            stage.draw(Half, M)
          }
        }
      } else {
        if (Math.abs(drawnBend - boardBend) > 1e-5) {
          drawnBend = boardBend
          const g = new Shape()
          const n = 20
          const f = (y: number, z: number, x: number): Vec3 => [x, y, z + dip(x)]
          const x = (v: number) => (v * 2 - 1) * BL
          const c: Paint = (u) =>
            Math.abs(u - 0.3) < 0.03 || Math.abs(u - 0.68) < 0.03 ? [0.76, 0.64, 0.47] : PINE
          skin(g, 14, n, (u, v) => f(0.19 - u * 0.38, TK, -x(v) * -1 * 1), c)
          skin(g, 1, n, (u, v) => f(-0.19, u ? 0 : TK, x(v)), [0.8, 0.68, 0.51])
          skin(g, 1, n, (u, v) => f(0.19, u ? TK : 0, x(v)), PINE)
          skin(g, 1, n, (u, v) => f(-0.19 + u * 0.38, 0, x(v)), PINE)
          for (const s of [-1, 1]) {
            skin(g, 1, 1, (u, v) => f((u - 0.5) * 0.38 * s, v * TK, s * BL), PINE)
          }
          plank = outlineByNormals(g).mesh(plank)
        }
        for (let i = 0; i < 3; i++) {
          stage.draw(plank, translate(0, 0, BH + i * GAP))
        }
      }
      const off = !brokeAt && !backSince
      things.forEach((q, i) => {
        const z = off ? dip(q.p[0]) : 0
        const M = chain(
          translate(q.p[0], q.p[1], q.p[2] + z),
          translate(0, 0, i ? 0.04 : 0.12),
          rotateY(q.a),
          translate(0, 0, i ? -0.04 : -0.12)
        )
        if (i) return stage.draw(Cup, M)
        stage.draw(Pot, M)
        const K = chain(M, rotateZ(0.12), translate(0, -0.186, 0.11))
        for (const s of [-1, 1]) {
          stage.draw(
            Tail,
            chain(
              K,
              translate(s * 0.012, -0.016, -0.004),
              rotateY(s * -0.38 - beltSwing * 0.5),
              rotateX(-0.12 - Math.abs(beltSwing) * 0.5)
            )
          )
        }
        stage.draw(Knot, K)
      })
      for (const c of splinters) {
        stage.draw(Chip, chain(translate(...c.p), rotateY(c.a), rotateZ(c.a * 0.7)), { edge: 1 })
      }
      if (off || (brokeAt && t > 1.3)) {
        const g = new Shape()
        for (const i of [1, 2]) {
          const q = things[i]
          const w = host.idle() / 700
          g.tube(
            Array.from({ length: 12 }, (_, k): Vec3 => {
              const u = k / 11
              return [
                q.p[0] + Math.sin(u * 6 - w + i) * 0.02 * (0.3 + u),
                q.p[1],
                q.p[2] + 0.11 + u * 0.17,
              ]
            }),
            (k) => 0.0065 * Math.sin(PI * clamp((k + 0.5) / 12)),
            CREAM,
            false,
            6
          )
        }
        steam = outlineByNormals(g).mesh(steam)
        stage.draw(steam, identity(), { flat: stage.thread, edge: 0, alpha: 0.55 })
      }
    },
  }
}
