import { NAVY, INK, STEEL, EMBER } from '../colors'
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
  identity,
  translate,
  rotateX,
  rotateY,
  rotateZ,
  multiply,
  chain,
  between,
  type Vec3,
} from '../space'
import { Shape, type Mesh } from '../shape'
import { floorLine } from '../parts'
import { STAY } from '../motion'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

type Strand = { a: number; b: number; d: number; on: boolean; at: number }
/** Weightlifting: a spider has moved in under the bar. Lift the bar and the web gives way; leave it and she spins a new one. */
export function weightlifting(stage: Stage, host: ToyHost): Toy {
  const HOOK = 1.12
  const X = 0.62
  const rack = new Shape()
  for (const s of [-1, 1]) {
    rack
      .box([s * X, 0.06, 0.72], [0.04, 0.04, 0.7], NAVY)
      .box([s * X, 0.02, 0.03], [0.05, 0.36, 0.03], INK)
      .box([s * X, -0.02, HOOK - 0.045], [0.034, 0.06, 0.016], EMBER)
      .box([s * X, -0.075, HOOK - 0.015], [0.034, 0.012, 0.045], EMBER)
    for (const z of [0.3, 0.45, 0.6, 0.75, 0.9, 1.3]) {
      rack.lathe(
        [
          [0.001, 0.046],
          [0.012, 0.046],
          [0.012, 0.03],
        ],
        INK,
        chain(translate(s * X, 0.06, z), rotateX(PI / 2)),
        14
      )
    }
  }
  rack.box([0, 0.1, 1.38], [X, 0.03, 0.035], NAVY)
  const bar = new Shape()
  const lie = rotateY(PI / 2)
  bar.lathe(
    [
      [0.001, -0.98],
      [0.024, -0.98],
      [0.024, -0.72],
      [0.034, -0.72],
      [0.034, -0.695],
      [0.0145, -0.695],
      [0.0145, 0.695],
      [0.034, 0.695],
      [0.034, 0.72],
      [0.024, 0.72],
      [0.024, 0.98],
      [0.001, 0.98],
    ],
    (i) => (i === 3 || i === 7 ? EMBER : STEEL),
    lie,
    24
  )
  for (const s of [-1, 1]) {
    bar.lathe(
      [
        [0.0152, 0.16],
        [0.0152, 0.5],
      ].map(([r, z]) => [r, z * 1] as [number, number]),
      [0.5, 0.56, 0.66],
      s > 0 ? lie : multiply(rotateZ(PI), lie),
      20
    )
  }
  const Rack = rack.mesh()
  const Bar = bar.mesh()
  const floor = floorLine(stage, 1.05)
  const Body = new Shape()
    .ball(0.046, (d) => (Math.abs(d[2] - 0.25) < 0.2 ? EMBER : INK), identity(), 1.12)
    .mesh()
  const Head = new Shape().ball(0.027, INK).mesh()
  let barHeight = HOOK
  let barSpeed = 0
  let tilt = 0
  let tiltSpeed = 0
  let held: null | { x: number; z0: number; y0: number; goal: number } = null
  let rackedAt = host.now()
  let spinningSince = -9e9
  /** The knot of the web a finger pulls. */
  let plucked = -1
  let pluckedTo: Vec3 = [0, 0, 0]
  let spider: Vec3 = [0.36, -0.05, 0.78]
  let spiderSpeed: Vec3 = [0, 0, 0]
  let thread = 0.34
  let scaredAt = 0

  const barAt = (x: number, dy = -0.014): Vec3 => [x, dy, barHeight + x * tilt - 0.014]
  // the web: spokes from its middle to the bar, the post and one long thread between them
  const Y = -0.012
  const webMiddle: Vec3 = [-0.345, Y, 0.865]
  const rim: [Vec3, 'bar' | 'post' | 'free'][] = [
    [[-0.578, Y, 1.02], 'post'],
    [[-0.52, Y, HOOK], 'bar'],
    [[-0.38, Y, HOOK], 'bar'],
    [[-0.22, Y, HOOK], 'bar'],
    [[-0.03, Y, HOOK], 'bar'],
    [[-0.185, Y, 0.895], 'free'],
    [[-0.32, Y, 0.72], 'free'],
    [[-0.44, Y, 0.6], 'free'],
    [[-0.578, Y, 0.47], 'post'],
    [[-0.578, Y, 0.68], 'post'],
    [[-0.578, Y, 0.86], 'post'],
  ]
  const LV = 6
  const knotsAtRest: Vec3[] = [webMiddle]
  const tiedTo: (string | null)[] = [null]
  const id = (s: number, l: number) => (l === 0 ? 0 : 1 + (s % rim.length) * LV + l - 1)
  rim.forEach(([e, k]) => {
    for (let l = 1; l <= LV; l++) {
      knotsAtRest.push(add(webMiddle, mul(sub(e, webMiddle), l / LV)))
      tiedTo.push(l === LV && k !== 'free' ? k : null)
    }
  })
  knotsAtRest.forEach((h) => {
    h[0] = -0.578 + (h[0] + 0.578) * 1.4
    h[2] = HOOK - (HOOK - h[2]) * 1.4
  })
  const strands: Strand[] = []
  const tie = (a: number, b: number) =>
    strands.push({ a, b, d: lengthOf(sub(knotsAtRest[a], knotsAtRest[b])), on: true, at: 0 })
  tie(id(8, LV), id(7, LV))
  tie(id(7, LV), id(6, LV))
  tie(id(6, LV), id(5, LV))
  tie(id(5, LV), id(4, LV))
  rim.forEach((_, s) => {
    for (let l = LV; l > 0; l--) {
      tie(id(s, l), id(s, l - 1))
    }
  })
  for (let l = LV - 1; l > 0; l--) {
    rim.forEach((_, s) => tie(id(s, l), id(s + 1, l)))
  }
  strands.forEach((s, i) => (s.at = i / strands.length))
  let knots = knotsAtRest.map((p) => p.slice() as Vec3)
  let knotsBefore = knotsAtRest.map((p) => p.slice() as Vec3)
  let web: Mesh | undefined
  /** Every strand is gone, until the spider starts again. */
  let cleared = false
  /** The bar has been lifted right off, so the whole web comes down. */
  let tearing = false
  let legs: Mesh | undefined
  const whole = () => strands.every((s) => s.on)
  const spin = () => (host.now() - spinningSince) / 3200
  const snapAll = (near: Vec3, r: number) => {
    for (const s of strands) {
      if (lengthOf(sub(knots[s.a], near)) < r) s.on = false
    }
  }
  return {
    camera: { yaw: 0.24, pitch: 0.16, middle: [0, 0, 0.76] as Vec3, width: 2.08, height: 1.62 },
    down(x: number, y: number) {
      const s = stage.toCanvas(spider)
      if (Math.hypot(s[0] - x, s[1] - y) < 34) {
        scaredAt = host.now()
        return
      }
      const b = [-0.95, -0.5, 0, 0.5, 0.95].map((q) => stage.toCanvas([q, 0, barHeight]))
      const by = b.reduce((m, q) => (Math.abs(q[0] - x) < Math.abs(m[0] - x) ? q : m))[1]
      let m = 26
      knots.forEach((p, i) => {
        const q = stage.toCanvas(p)
        const d = Math.hypot(q[0] - x, q[1] - y)
        if (d < m && !tiedTo[i] && strands.some((t) => t.on && (t.a === i || t.b === i))) {
          m = d
          plucked = i
        }
      })
      if (Math.abs(y - by) < 30 || plucked < 0) {
        if (Math.abs(y - by) < 90) {
          plucked = -1
          host.hit('metal', 0.8, 1.6)
          const w = stage.onWall(x, y)
          held = { x: clamp(w[0], -0.9, 0.9), z0: barHeight, y0: y, goal: barHeight }
        } else {
          plucked = -1
        }
      } else {
        pluckedTo = knots[plucked].slice() as Vec3
      }
    },
    move(x: number, y: number) {
      if (held) {
        const w = stage.drag(0, y - held.y0)
        held.goal = clamp(held.z0 + w[2], HOOK, 1.62)
      } else if (plucked >= 0) {
        const w = stage.onWall(x, y, Y)
        pluckedTo = [w[0], Y - 0.03, w[2]]
      }
    },
    up() {
      /* a tap makes it jump */ if (held && barHeight - HOOK < 0.03) barSpeed = 1.1
      if (held) rackedAt = host.now()
      held = null
      plucked = -1
    },
    step(dt: number, now: number) {
      const h = Math.min(dt, 0.022)
      if (held) {
        barSpeed += ((held.goal - barHeight) * 190 - barSpeed * 20) * h
        tiltSpeed += (held.x * (held.goal - barHeight) * -40 - tilt * 60 - tiltSpeed * 9) * h
      } else {
        barSpeed -= 9.8 * h * (barHeight > HOOK || barSpeed > 0 ? 1 : 0)
        tiltSpeed += (-tilt * 160 - tiltSpeed * 12) * h
      }
      barHeight += barSpeed * h
      tilt = clamp(tilt + tiltSpeed * h, -0.12, 0.12)
      if (barHeight < HOOK) {
        if (barSpeed < -0.5) {
          host.hit('metal', -barSpeed * 1.2, 2)
          tiltSpeed += barSpeed * 0.35
          if (scaredAt === 0) scaredAt = now
        }
        barHeight = HOOK
        barSpeed = barSpeed < -0.4 ? -barSpeed * 0.28 : 0
        rackedAt = now
      }
      const s2 = h / 2
      const rest =
        !host.idlePace() &&
        whole() &&
        !held &&
        plucked < 0 &&
        barHeight === HOOK &&
        now - rackedAt > 900
      for (let n = 0; n < (rest ? 0 : 2); n++) {
        knots.forEach((p, i) => {
          const k = tiedTo[i]
          const b = knotsBefore[i]
          if (k === 'bar') {
            knotsBefore[i] = p
            knots[i] = barAt(knotsAtRest[i][0], Y)
            return
          }
          if (k === 'post') return
          const wind = host.calm ? 0 : Math.sin(host.idle() / 900 + i) * 0.03
          knotsBefore[i] = p
          knots[i] = [
            p[0] + (p[0] - b[0]) * 0.97,
            p[1] + (p[1] - b[1]) * 0.97 + wind * s2 * s2,
            p[2] + (p[2] - b[2]) * 0.97 - 1.6 * s2 * s2,
          ]
        })
        for (let k = 0; k < 7; k++) {
          if (plucked >= 0) knots[plucked] = pluckedTo.slice() as Vec3
          for (const s of strands) {
            if (!s.on) continue
            const A = knots[s.a]
            const B = knots[s.b]
            const d = sub(B, A)
            const l = lengthOf(d) || 1e-6
            if (l > s.d * 2.1 + 0.02) {
              s.on = false
              host.hit('grass', 0.8, 0.6)
              continue
            }
            if (l < s.d) continue
            const f = ((l - s.d) / l) * 0.5
            const a = tiedTo[s.a] || s.a === plucked ? 0 : tiedTo[s.b] || s.b === plucked ? 1 : 0.5
            const b = tiedTo[s.b] || s.b === plucked ? 0 : 1 - a
            const m = mul(d, f * 2)
            if (a) knots[s.a] = add(A, mul(m, a))
            if (b) knots[s.b] = sub(B, mul(m, b))
          }
        }
      }
      if (barHeight > HOOK + 0.22 && !cleared) tearing = true
      if (tearing) {
        for (const s of strands) {
          if (s.on && Math.random() < 0.1) {
            s.on = false
            host.hit('grass', 0.8, 0.6)
          }
        }
      }
      // A loose strand is gone once it has fallen past the floor
      for (const s of strands) {
        if (knots[s.a][2] < 0 && knots[s.b][2] < 0) s.on = false
      }
      if (!cleared && strands.every((s) => !s.on)) {
        cleared = true
        tearing = false
        host.payoff()
      }
      // left alone, the spider comes back and spins it again
      if (
        !whole() &&
        !held &&
        plucked < 0 &&
        barHeight === HOOK &&
        now - rackedAt > (cleared ? STAY : 1700) &&
        spin() > 1
      ) {
        spinningSince = host.calm ? -9e9 : now
        knots = knotsAtRest.map((p) => p.slice() as Vec3)
        knotsBefore = knotsAtRest.map((p) => p.slice() as Vec3)
        strands.forEach((s) => (s.on = true))
        if (cleared) host.rest()
        cleared = false
      }
      const t = spin()
      let goal: Vec3
      if (t < 1) {
        const s = strands[Math.min(strands.length - 1, Math.floor(ease(t) * strands.length))]
        goal = add(knots[s.b], [0, -0.03, 0])
      } else {
        const up = scaredAt && now - scaredAt < 1500 ? 1 : 0
        if (scaredAt && now - scaredAt > 1500) scaredAt = 0
        thread += ((up ? 0.06 : 0.34) - thread) * Math.min(1, dt * (up ? 9 : 1.6))
        goal = [0.36 + Math.sin(host.idle() / 1100) * 0.02, -0.04, barHeight - thread]
      }
      spiderSpeed = add(
        mul(spiderSpeed, 1 - Math.min(1, dt * 11)),
        mul(sub(goal, spider), dt * (t < 1 ? 130 : 60))
      )
      spider = add(spider, mul(spiderSpeed, h))
    },
    draw(now: number) {
      floor()
      stage.draw(Rack)
      stage.draw(Bar, chain(translate(0, 0, barHeight), rotateY(-Math.atan(tilt))))
      const g = new Shape()
      g.outline = []
      const t = spin()
      const th = (a: Vec3, b: Vec3, r: number) => {
        const d = unit(sub(b, a))
        const x = unit(cross(d, [0, 1, 0.01]))
        const y = cross(d, x)
        const k = g.positions.length
        for (const e of [a, b]) {
          for (let i = 0; i < 4; i++) {
            const o = add(mul(x, Math.cos((i * PI) / 2)), mul(y, Math.sin((i * PI) / 2)))
            g.vertex(add(e, mul(o, r)), o, [1, 1, 1])
            g.outline!.push(o)
          }
        }
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4
          g.indices.push(k + i, k + j, k + 4 + i, k + 4 + i, k + j, k + 4 + j)
        }
      }
      for (const s of strands) {
        if (s.on && (t >= 1 || s.at < ease(t))) th(knots[s.a], knots[s.b], 0.0026)
      }
      if (t >= 1) th(spider, barAt(0.36), 0.0022)
      if (g.positions.length) {
        web = g.mesh(web)
        stage.draw(web, identity(), { flat: stage.thread, edge: 0, alpha: 0.85 })
      }
      const busy = t < 1 || (scaredAt && now - scaredAt < 900) ? 1 : 0
      const L = new Shape()
      L.outline = []
      const at2 = (i: number, s: number): Vec3[] => {
        const f = (i - 1.5) * 0.5
        const w = host.calm
          ? 0
          : Math.sin((busy ? now / 38 : host.idle() / 520) + i * 1.9 + s) * (busy ? 0.012 : 0.004)
        return [
          add(spider, [s * 0.03, 0, 0.012]),
          add(spider, [s * (0.075 + Math.abs(f) * 0.012), -0.018, 0.048 + f * 0.05 + w]),
          add(spider, [s * (0.105 - Math.abs(f) * 0.008), -0.022, -0.018 + f * 0.085 + w]),
        ]
      }
      for (const s of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          L.tube(at2(i, s), 0.0055, INK, false, 6)
        }
      }
      L.outline = null as any
      legs = L.mesh(legs)
      stage.draw(legs, identity(), { edge: 1.1 })
      stage.draw(Body, translate(...spider))
      stage.draw(Head, translate(spider[0], spider[1] - 0.012, spider[2] - 0.055))
    },
  }
}
