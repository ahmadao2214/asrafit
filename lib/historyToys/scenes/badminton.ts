import { NAVY, IRON, STEEL, EMBER, CREAM } from '../colors'
import {
  PI,
  add,
  sub,
  mul,
  unit,
  lengthOf,
  clamp,
  ease,
  lerp,
  identity,
  translate,
  rotateY,
  chain,
  apply,
  type Vec3,
} from '../space'
import { Shape } from '../shape'
import { spring, springTo, STAY } from '../motion'
import { domeProfile } from '../curves'
import { floorLine } from '../parts'
import { Cords } from '../cords'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Badminton: a table lamp with a shuttlecock for a shade. Pull it off, or tap the lamp, and it is served. */
export function badminton(stage: Stage, host: ToyHost): Toy {
  const N = 16
  const R0 = 0.092
  const R1 = 0.31
  const L = 0.47
  const cone = (t: number, a: number, k = 0): Vec3 => {
    const q = R0 + (R1 - R0) * t + k
    return [Math.cos(a) * q, Math.sin(a) * q, -L * t]
  }
  const feathers = (c: Vec3, inner: Vec3) => {
    const g = new Shape()
    g.outline = []
    for (let i = 0; i < N; i++) {
      const a = (i / N) * PI * 2
      const lift = i % 2 ? 0.008 : 0
      const n = unit([Math.cos(a) * L, Math.sin(a) * L, R1 - R0])
      const sh: [number, number][] = [
        [0.4, 0.012],
        [0.5, 0.042],
        [0.62, 0.058],
        [0.86, 0.066],
        [0.95, 0.056],
        [1, 0.024],
      ]
      const side: Vec3 = [-Math.sin(a), Math.cos(a), 0]
      for (const s of [1, -1]) {
        const base = g.positions.length
        for (const [t, w] of sh) {
          for (const e of [-1, 0, 1]) {
            const p = add(
              add(cone(t, a, lift), mul(side, e * w)),
              mul(n, s * 0.003 + (e ? 0 : 0.008))
            )
            g.vertex(p, unit(add(mul(n, s), mul(side, e * s * 0.5))), s > 0 ? c : inner)
            g.outline!.push(
              unit(
                add(
                  add(mul(side, e || 0.01), [0, 0, t === 1 ? -0.8 : t === 0.4 ? 0.8 : 0]),
                  mul(n, s * 0.05)
                )
              )
            )
          }
        }
        for (let j = 0; j < sh.length - 1; j++) {
          for (let k = 0; k < 2; k++) {
            const q = base + j * 3 + k
            if (s > 0) {
              g.indices.push(q, q + 4, q + 1, q, q + 3, q + 4)
            } else {
              g.indices.push(q, q + 1, q + 4, q, q + 4, q + 3)
            }
          }
        }
      }
    }
    return g
  }
  const GLOW: Vec3 = [1, 0.84, 0.6]
  const stems = new Shape()
  for (let i = 0; i < N; i++) {
    const a = (i / N) * PI * 2
    stems.tube([cone(0, a, -0.01), cone(0.5, a, 0.006), cone(0.9, a, 0.01)], 0.006, CREAM, false, 6)
  }
  for (const t of [0.2, 0.33]) {
    stems.tube(
      Array.from({ length: 36 }, (_, i) => cone(t, (i / 36) * PI * 2, 0.002)),
      0.0075,
      STEEL,
      true,
      6
    )
  }
  const Dark = feathers(CREAM, mul(CREAM, 0.8)).mesh()
  const Lit = feathers(GLOW, [1, 0.92, 0.74]).mesh()
  const Stems = stems.mesh()
  const Cork = new Shape()
    .lathe(
      [
        [0.001, -0.012],
        [0.1, -0.012],
        [0.106, 0.004],
        [0.106, 0.035],
      ],
      EMBER,
      identity(),
      30
    )
    .lathe(
      [
        [0.106, 0.035],
        [0.106, 0.055],
        ...domeProfile(0.106, 0.095, 0.12, PI / 2, 8).map(([a, b]): [number, number] => [
          a,
          b + 0.05,
        ]),
      ],
      CREAM,
      identity(),
      30
    )
    .mesh()
  const TOPZ = 0.99
  const Base = new Shape()
    .lathe(
      [
        [0.001, 0],
        [0.19, 0],
        [0.195, 0.012],
        [0.19, 0.034],
        [0.05, 0.06],
        [0.03, 0.09],
        [0.019, 0.12],
        [0.019, 0.6],
        [0.04, 0.61],
        [0.04, 0.68],
        [0.001, 0.68],
      ],
      (i) => (i < 5 ? NAVY : i < 7 ? STEEL : IRON),
      identity(),
      34
    )
    .mesh()
  const Bulb = new Shape()
    .lathe(
      [
        [0.03, 0.67],
        [0.035, 0.7],
        [0.072, 0.77],
        [0.078, 0.81],
        [0.066, 0.855],
        [0.036, 0.885],
        [0.001, 0.893],
      ],
      CREAM,
      identity(),
      24
    )
    .mesh()
  const Pool = new Shape()
    .lathe(
      [
        [0.42, 0.001],
        [0.001, 0.002],
      ],
      CREAM,
      identity(),
      40
    )
    .mesh()
  const Bead = new Shape().ball(0.02, EMBER).mesh()
  const floor = floorLine(stage, 0.95)
  const chain1 = new Cords(stage)
  const cam = { yaw: -0.28, pitch: 0.2, middle: [0, 0, 0.66] as Vec3, width: 1.4, height: 1.62 }
  /** Where the shade is. */
  let shade: Vec3 = [0, 0, TOPZ]
  let shadeSpeed: Vec3 = [0, 0, 0]
  /** How far the shade leans. */
  let lean = spring()
  let state: 'on' | 'held' | 'air' | 'down' | 'back' = 'on'
  let goal: Vec3 = shade
  let fingerSpeed: Vec3 = [0, 0, 0]
  let lastFinger: Vec3 = shade
  let lit = true
  let wonAt = 0
  let stateSince = 0
  let backFrom: Vec3 = shade
  let backFromLean = 0
  /** How far the finger has gone since it took hold. */
  let dragged = 0
  let taps = 0
  const swing = spring()
  const wobble = spring()
  /** The camera leans after a served shuttle. */
  const follow = spring()
  const LIE = (246.5 * PI) / 180
  const click = () => {
    lit = !lit
    swing.v += 2.4
    host.hit('click', 1.6)
  }
  const serve = (q: Vec3) => {
    state = 'air'
    shadeSpeed = q
    host.hit('pop', 2, 0.8)
    host.hit('air', lengthOf(q))
    wonAt = host.now()
    host.payoff()
  }
  return {
    camera: cam,
    down(x, y) {
      dragged = 0
      const mid = apply(chain(translate(...shade), rotateY(lean.x)), [0, 0, -0.2])
      if (state === 'on' && stage.distanceFrom(mid, x, y) < 92) {
        state = 'held'
        host.hit('paper', 0.5)
        lastFinger = stage.onWall(x, y)
        backFrom = sub(shade, lastFinger)
        goal = shade
        fingerSpeed = [0, 0, 0]
      } else if (state !== 'back') click()
    },
    move(x, y) {
      if (state !== 'held') return
      const w = stage.onWall(x, y)
      fingerSpeed = lerp(fingerSpeed, mul(sub(w, lastFinger), 60), 0.4)
      dragged += lengthOf(sub(w, lastFinger))
      lastFinger = w
      goal = add(w, backFrom)
      goal = [clamp(goal[0], -0.6, 0.6), 0, clamp(goal[2], TOPZ, 1.75)]
    },
    up() {
      if (state !== 'held') return
      if (dragged < 0.04) {
        if (++taps > 2) {
          taps = 0
          return serve(host.calm ? [0.3, 0, 0.6] : [0.45, 0, 3])
        }
        state = 'on'
        wobble.v = 1.6
        return click()
      }
      if (shade[2] > TOPZ + 0.07 || fingerSpeed[2] > 0.8) {
        serve(
          host.calm
            ? [0.3, 0, 0.6]
            : [
                clamp(fingerSpeed[0], -0.6, 0.9) * 0.5 + 0.35,
                0,
                clamp(fingerSpeed[2] * 1.2, 2.2, 4.2),
              ]
        )
      } else {
        state = 'on'
        wobble.v = clamp(fingerSpeed[0], -1, 1) * 2
      }
    },
    step(dt, now) {
      const h = Math.min(dt, 0.022)
      const c = host.calm ? 24 : 3
      springTo(swing, 0, 60, host.calm ? 16 : 2.4, h)
      springTo(wobble, 0, 170, host.calm ? 26 : 6, h)
      springTo(follow, state === 'air' || state === 'down' ? 0.25 : 0, 22, 9.4, h)
      cam.middle = [follow.x, 0, 0.66]
      if (state === 'on') {
        shade = lerp(shade, [0, 0, TOPZ], Math.min(1, h * 22))
        lean.x = wobble.x
      }
      if (state === 'held') {
        shade = lerp(shade, goal, Math.min(1, h * 30))
        springTo(lean, clamp(fingerSpeed[0] * 0.16, -0.5, 0.5), 120, 16, h)
        fingerSpeed = mul(fingerSpeed, 1 - h * 8)
      }
      if (state === 'air') {
        // quick off the racket, slow on the way down, cork first
        const s = lengthOf(shadeSpeed)
        shadeSpeed = [
          shadeSpeed[0] - shadeSpeed[0] * s * 0.75 * h,
          0,
          shadeSpeed[2] - (6.2 + shadeSpeed[2] * s * (shadeSpeed[2] < 0 ? 5 : 0.55)) * h,
        ]
        if (shadeSpeed[2] < 0) shadeSpeed[0] += (0.3 - shadeSpeed[0]) * h * 1.5
        shade = add(shade, mul(shadeSpeed, h))
        if (shade[0] < 0.36) shade[0] += (0.36 - shade[0]) * h * 1.8
        shade[0] = Math.min(shade[0], 0.62)
        const want = shadeSpeed[2] < 0 ? PI : clamp(shadeSpeed[0] * 0.3, -0.3, 0.3)
        springTo(lean, want, 46, host.calm ? 14 : 3.2, h)
        if (shade[2] < 0.155) {
          state = 'down'
          lean.v += 2
          host.hit('wood', -shadeSpeed[2] * 1.5, 0.6)
        }
      }
      if (state === 'down') {
        springTo(lean, LIE, 60, host.calm ? 16 : 7, h)
        const k = clamp((lean.x - PI) / (LIE - PI), 0, 1)
        shade = lerp(shade, [0.3, -0.12, 0.155 - k * 0.045], h * 9)
        if (now - wonAt > STAY) {
          state = 'back'
          stateSince = now
          backFrom = shade.slice() as Vec3
          backFromLean = lean.x
        }
      }
      if (state === 'back') {
        const t = ease((now - stateSince) / 900)
        shade = add(lerp(backFrom, [0, 0, TOPZ], t), [
          0,
          0,
          Math.sin(t * PI) * 0.62 * (host.calm ? 0.6 : 1),
        ])
        lean.x = backFromLean + (PI * 2 - backFromLean) * t
        if (t >= 1) {
          state = 'on'
          lean = spring()
          wobble.v = 1
          wonAt = 0
          lit = true
          host.rest()
        }
      }
    },
    draw() {
      if (lit) stage.draw(Pool, identity(), { flat: EMBER, edge: 0, alpha: 0.2 })
      floor()
      stage.draw(Base)
      stage.draw(Bulb, identity(), lit ? { flat: [1, 0.93, 0.76] } : {})
      const q: Vec3 = [0.13, -0.1, 0.62]
      const e: Vec3 = [0.13 + Math.sin(swing.x) * 0.2, -0.1, 0.62 - Math.cos(swing.x) * 0.24]
      if (state !== 'on') chain1.add([0.03, -0.02, 0.65], q, 0.004)
      chain1.add(q, e, 0.004).draw()
      stage.draw(Bead, translate(...e))
      const m = chain(translate(...shade), rotateY(lean.x))
      const hot = lit && (state === 'on' || state === 'held')
      stage.draw(Stems, m, { edge: 1 })
      stage.draw(hot ? Lit : Dark, m, { edge: 1.3 })
      stage.draw(Cork, m)
    },
  }
}
