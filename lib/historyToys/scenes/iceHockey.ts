import { NAVY, INK, STEEL, EMBER, CREAM } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
  cross,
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
  multiply,
  chain,
  type Vec3,
} from '../space'
import { Shape, type Mesh } from '../shape'
import { springTo, dice, type Spring } from '../motion'
import { smoothCurve } from '../curves'
import { floorLine, blade } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

type Shard = { m: Mesh; s: Vec3; p: Vec3; q: Vec3; v: Vec3; r: Vec3; w: Vec3 }
/** Ice hockey: the stick and puck are frozen into a block of ice. Knock on it until it breaks. */
export function iceHockey(stage: Stage, host: ToyHost): Toy {
  const W = 0.47
  const D = 0.27
  const H = 0.6
  const ICE: Vec3 = [0.6, 0.78, 0.98]
  const rnd = dice(33)
  const PUCK: Vec3 = [0.2, -0.09, 0.28]
  const block = new Shape().box([0, 0, H / 2], [W, D, H / 2], ICE, identity(), 0.05)
  const shine = new Shape()
  const F = -D - 0.003
  for (const [x, z, l] of [
    [-0.36, 0.42, 0.13],
    [-0.32, 0.36, 0.17],
    [0.3, 0.1, 0.09],
  ] as [number, number, number][]) {
    shine.tube(
      [
        [x, F, z],
        [x + l * 0.62, F, z + l],
      ],
      0.006,
      [1, 1, 1],
      false,
      6
    )
  }
  for (let i = 0; i < 13; i++) {
    shine.ball(
      0.008 + rnd() * 0.012,
      [1, 1, 1],
      translate((rnd() - 0.5) * 0.78, -D + 0.02, 0.08 + rnd() * 0.45)
    )
  }
  // the kit's box leaves its corners open; a clear block shows them, so close them
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const e = 0.05
        const c: Vec3 = [sx * W, sy * D, H / 2 + sz * (H / 2)]
        const q: Vec3[] = [
          [c[0], c[1] - sy * e, c[2] - sz * e],
          [c[0] - sx * e, c[1], c[2] - sz * e],
          [c[0] - sx * e, c[1] - sy * e, c[2]],
        ]
        const nn = unit([sx, sy, sz])
        const i = (sx * sy * sz > 0 ? q : [q[0], q[2], q[1]]).map((p) => block.vertex(p, nn, ICE))
        block.indices.push(...i)
      }
    }
  }
  // the stick stands frozen in, with its blade along the bottom
  const stick = new Shape()
  const tape = new Shape()
  const LIE = 0.3
  const dirS = unit([Math.sin(LIE), 0, Math.cos(LIE)])
  const L = 1.24
  const heel: Vec3 = [-0.1, 0.02, 0.07]
  const shaftM = (from: number, to: number, w: number, c: Vec3, g: Shape) =>
    g.box(
      [0, 0, (from + to) / 2],
      [0.03 * w, 0.02 * w, (to - from) / 2],
      c,
      chain(translate(...heel), rotateY(LIE)),
      0.006
    )
  shaftM(0, L, 1, CREAM, stick)
  shaftM(L - 0.2, L, 1.12, NAVY, stick)
  shaftM(L, L + 0.03, 1.45, EMBER, stick)
  shaftM(0.66, 0.72, 1.06, EMBER, stick)
  shaftM(0.74, 0.77, 1.06, EMBER, stick)
  const bladeLine = smoothCurve(
    [
      [-0.08, 0.02, 0.08],
      [-0.18, 0.018, 0.08],
      [-0.28, 0.008, 0.08],
      [-0.38, -0.01, 0.08],
    ],
    6
  )
  for (let i = 0; i < bladeLine.length - 1; i++) {
    const a = bladeLine[i]
    const b = bladeLine[i + 1]
    const m = lerp(a, b, 0.5)
    ;(i > 4 && i < 15 ? tape : stick).box(
      [0, 0, 0],
      [lengthOf(sub(b, a)) / 2 + 0.01, 0.015, 0.052],
      i > 4 && i < 15 ? NAVY : CREAM,
      chain(translate(...m), rotateZ(Math.atan2(b[1] - a[1], b[0] - a[0]))),
      0.004
    )
  }
  const PR = 0.13
  const puck = new Shape().lathe(
    [
      [0.001, -0.045],
      [PR - 0.006, -0.045],
      [PR, -0.036],
      [PR, 0.036],
      [PR - 0.006, 0.045],
      [0.001, 0.045],
    ],
    INK,
    identity(),
    40
  )
  const ring = new Shape().tube(
    Array.from(
      { length: 36 },
      (_, i) =>
        [0.085 * Math.cos((i / 36) * PI * 2), 0.085 * Math.sin((i / 36) * PI * 2), 0.0455] as Vec3
    ),
    0.005,
    STEEL,
    true,
    6
  )
  const Block = block.mesh()
  const Shine = shine.mesh()
  const Stick = stick.mesh()
  const Tape = tape.mesh()
  const Puck = puck.mesh()
  const Ring = ring.mesh()
  const floor = floorLine(stage, 1.0, 0.1)
  const Wet = new Shape()
    .lathe(
      [
        [0.62, 0.003],
        [0.001, 0.003],
      ],
      ICE,
      scale(1, 0.62, 1),
      48
    )
    .mesh()
  const chunk = (s: Vec3) => {
    const g = new Shape()
    const P: Vec3[] = [
      [-1, -1, -1],
      [1, -1, -1],
      [1, 1, -1],
      [-1, 1, -1],
      [-1, -1, 1],
      [1, -1, 1],
      [1, 1, 1],
      [-1, 1, 1],
    ].map(
      ([x, y, z]) =>
        [
          x * s[0] * (0.6 + rnd() * 0.45),
          y * s[1] * (0.6 + rnd() * 0.45),
          z * s[2] * (0.6 + rnd() * 0.45),
        ] as Vec3
    )
    for (const f of [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [1, 2, 6, 5],
      [3, 0, 4, 7],
    ]) {
      for (const t of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        const [a, b, c] = t.map((k) => P[f[k]])
        const n = unit(cross(sub(b, a), sub(c, a)))
        const i = [a, b, c].map((p) => g.vertex(p, n, [0.74, 0.86, 0.98]))
        g.indices.push(...i)
      }
    }
    return g
  }
  const shards: Shard[] = []
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 2; j++) {
      for (let k = 0; k < 3; k++) {
        const s: Vec3 = [W / 6.6, D / 3, H / 8.5]
        const q: Vec3 = [
          ((i + 0.5) / 5 - 0.5) * 2 * W,
          ((j + 0.5) / 2 - 0.5) * 2 * D,
          ((k + 0.5) / 3) * H,
        ]
        shards.push({ m: chunk(s).mesh(), s, q, p: q, v: [0, 0, 0], r: [0, 0, 0], w: [0, 0, 0] })
      }
    }
  }
  let hits = 0
  let cracks: { p: Vec3[]; at: number }[] = []
  let crackMesh: Mesh | undefined
  let brokeAt = 0
  let backSince = 0
  let shake: Spring = { x: 0, v: 0 }
  let hold: null | { x: number; y: number; n: number } = null
  let stickFall = 0
  let stickFallSpeed = 0
  let puckAt: Vec3 = PUCK
  let puckSpeed: Vec3 = [0, 0, 0]
  let puckTilt = 0.95

  const DOWN = PI / 2 - LIE
  const smash = (now: number) => {
    brokeAt = now
    hits = 3
    cracks = []
    host.hit('ice', 4, 1.6)
    host.hit('snap', 3.4)
    puckAt = PUCK
    puckSpeed = [-0.2, -0.95, 0.5]
    stickFall = 0
    stickFallSpeed = 0.9
    for (const s of shards) {
      const o = unit([s.q[0], s.q[1] - 0.05, 0.1])
      s.p = s.q
      s.r = [0, 0, 0]
      s.v = [o[0] * (0.2 + rnd() * 0.75), o[1] * (0.3 + rnd() * 0.8), 0.6 + rnd() * 1.4]
      s.w = [(rnd() - 0.5) * 13, (rnd() - 0.5) * 13, 0]
    }
    host.payoff()
    if (host.calm) {
      stickFall = DOWN
      puckAt = [-0.3, -0.42, 0.045]
      puckTilt = 0
      puckSpeed = [0, 0, 0]
      for (const s of shards) {
        s.p = [s.q[0] * 1.6, s.q[1] * 1.8, 0.05]
        s.v = [0, 0, 0]
        s.w = [0, 0, 0]
      }
    }
  }
  // cracks run from where it was hit, and stay on the face of the block
  const hit = (x: number, y: number) => {
    const now = host.now()
    if (brokeAt || backSince) {
      if (brokeAt && stage.distanceFrom(puckAt, x, y) < 50) {
        puckSpeed = [-0.5, -0.1, 0.9]
        host.hit('plastic', 1.2, 1.7)
      }
      return
    }
    hits++
    shake.v += (x < stage.toCanvas([0, 0, 0.3])[0] ? 1 : -1) * 1.5
    if (hits > 2) return smash(now)
    host.hit('ice', 1 + hits)
    const w = stage.onWall(x, y, -D)
    const c: Vec3 = [clamp(w[0], -W + 0.08, W - 0.08), F, clamp(w[2], 0.08, H - 0.08)]
    const n = 5 + hits * 2
    const a0 = rnd() * 6
    for (let i = 0; i < n; i++) {
      const go = (p: Vec3, a: number, k: number) => {
        const q: Vec3[] = [p]
        for (let j = 0; j < k; j++) {
          a += (rnd() - 0.5) * 1.1
          const l = 0.035 + rnd() * 0.06
          const e = q[q.length - 1]
          q.push([
            clamp(e[0] + Math.cos(a) * l, -W + 0.02, W - 0.02),
            F,
            clamp(e[2] + Math.sin(a) * l, 0.02, H - 0.02),
          ])
        }
        cracks.push({ p: q, at: now })
        return q
      }
      const a = a0 + (i / n) * PI * 2
      const q = go(c, a, 3 + Math.floor(rnd() * 3))
      if (i % 2) go(q[2], a + 0.9, 2)
    }
  }
  return {
    camera: { yaw: -0.3, pitch: 0.3, middle: [0.23, 0, 0.6] as Vec3, width: 1.74, height: 1.6 },
    down(x: number, y: number) {
      hold = { x, y, n: 0 }
      hit(x, y)
    },
    move(x: number, y: number) {
      if (!hold || brokeAt) return
      const dx = x - hold.x
      shake.x = clamp(dx * 0.0006, -0.06, 0.06)
      const l = Math.hypot(dx, y - hold.y)
      if (l > 70) {
        hold.x = x
        hold.y = y
        hit(x, y)
      }
    },
    up() {
      hold = null
    },
    step(dt: number, now: number) {
      springTo(shake, 0, 260, 9, dt)
      if (brokeAt && !host.calm) {
        for (const s of shards) {
          s.v[2] -= 9.8 * dt
          s.p = add(s.p, mul(s.v, dt))
          s.r = add(s.r, mul(s.w, dt)) /* on screen, and clear of the puck */
          s.p[0] = clamp(s.p[0], -0.46, 0.95)
          s.p[1] = clamp(s.p[1], -0.5, 0.5)
          const e = Math.hypot(s.p[0] - puckAt[0], s.p[1] - puckAt[1])
          if (s.p[2] < 0.1 && e < 0.25) {
            s.p[0] += ((s.p[0] - puckAt[0]) / (e || 1)) * dt * 1.6
            s.p[1] += ((s.p[1] - puckAt[1]) / (e || 1)) * dt * 1.6
          }
          const f = s.s[2] * 0.6
          if (s.p[2] < f) {
            s.p[2] = f
            if (s.v[2] < -1.2) {
              host.hit('ice', -s.v[2] * 0.7, s.s[2] * 9)
              s.v = [s.v[0] * 0.55, s.v[1] * 0.55, -s.v[2] * 0.28]
              s.w = mul(s.w, 0.5)
            } else {
              s.v = mul(s.v, 1 - Math.min(1, dt * 5))
              s.v[2] = 0
              s.w = mul(s.w, 1 - Math.min(1, dt * 9))
            }
          }
        }
        puckSpeed[2] -= 9.8 * dt
        puckAt = add(puckAt, mul(puckSpeed, dt))
        puckTilt += (0 - puckTilt) * Math.min(1, dt * 7)
        if (puckAt[2] < 0.045) {
          puckAt[2] = 0.045
          if (puckSpeed[2] < -0.8) {
            host.hit('plastic', -puckSpeed[2], 1.8)
            puckSpeed[2] *= -0.3
          } else {
            puckSpeed[2] = 0
          }
          const k = 1 - Math.min(1, dt * 2.6)
          puckSpeed[0] *= k
          puckSpeed[1] *= k
        }
        puckAt[1] = Math.max(puckAt[1], -0.55)
        puckAt[0] = Math.max(puckAt[0], -0.62)
        if (stickFall < DOWN) {
          stickFallSpeed += Math.sin(LIE + stickFall) * 6 * dt
          stickFall += stickFallSpeed * dt
          if (stickFall >= DOWN) {
            stickFall = DOWN
            if (stickFallSpeed > 0.7) {
              host.hit('wood', stickFallSpeed, 1.2)
              stickFallSpeed *= -0.24
              stickFall -= 0.001
            } else {
              stickFallSpeed = 0
            }
          }
        }
      }
      if (brokeAt && now - brokeAt > 7000 && !hold) {
        brokeAt = 0
        backSince = now
        host.rest()
      }
      if (backSince && (host.calm || now - backSince > 1500)) {
        backSince = 0
        hits = 0
        stickFall = 0
        stickFallSpeed = 0
        puckAt = PUCK
        puckTilt = 0.95
      }
    },
    draw(now: number) {
      floor()
      const b = backSince ? clamp((now - backSince) / 1500) : 0
      const melt = brokeAt ? 1 - ease((now - brokeAt - 4200) / 2600) : 0
      if (brokeAt || backSince)
        stage.draw(
          Wet,
          brokeAt
            ? scale(ease((now - brokeAt - 300) / 1800) * 0.95 + 0.001)
            : scale(1 - ease(b) * 0.95),
          { flat: ICE, edge: 0, alpha: 0.22 }
        )
      const S = rotateY(shake.x)
      const f = backSince ? DOWN * (1 - ease(b / 0.55)) : stickFall
      const fl = ease(f / DOWN)
      const m = chain(
        S,
        translate(heel[0], heel[1], heel[2] - 0.042 * fl),
        rotateY(f),
        /* it rolls flat as it goes down */ rotateY(LIE),
        rotateZ((PI / 2) * fl),
        rotateY(-LIE),
        translate(...mul(heel, -1))
      )
      stage.draw(Stick, m, { edge: 1.4 })
      stage.draw(Tape, m, { edge: 1 })
      const e = ease(b / 0.55)
      const pp = backSince
        ? add(lerp(puckAt, PUCK, e), [0, 0, 0.3 * e * (1 - e)])
        : brokeAt
          ? puckAt
          : PUCK
      const pt = backSince ? mix(0, 0.95, e) : brokeAt ? puckTilt : 0.95
      const P = chain(S, translate(...pp), rotateX(pt), rotateY(pt * 0.25))
      stage.draw(Puck, P)
      stage.draw(Ring, P, { edge: 0 })
      if (!brokeAt) {
        const g = backSince ? ease((b - 0.4) / 0.6) : 1
        if (g > 0.01) {
          const Z = multiply(S, scale(1, 1, g))
          if (cracks.length && !backSince) {
            const c = new Shape()
            for (const k of cracks) {
              const n = Math.max(
                2,
                Math.ceil(k.p.length * clamp((now - k.at) / 110 + (host.calm ? 1 : 0)))
              )
              c.tube(
                k.p.slice(0, n),
                (i) => 0.0065 * (1 - i / (k.p.length + 1)),
                [1, 1, 1],
                false,
                5
              )
            }
            crackMesh = c.mesh(crackMesh)
            stage.draw(crackMesh, S, { flat: [1, 1, 1], edge: 0 })
          }
          stage.draw(Shine, Z, { flat: [1, 1, 1], edge: 0, alpha: 0.75 })
          stage.draw(Block, Z, { glass: 0.46 })
        }
      } else if (melt > 0.02) {
        for (const s of shards) {
          stage.draw(
            s.m,
            chain(
              translate(s.p[0], s.p[1], s.p[2] * melt),
              rotateX(s.r[0]),
              rotateY(s.r[1]),
              scale(melt)
            ),
            { alpha: 1, edge: 1.2 }
          )
        }
      }
    },
  }
}
