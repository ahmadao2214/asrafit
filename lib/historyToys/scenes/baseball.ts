import { INK, EMBER, CREAM } from '../colors'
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
} from '../space'
import { Shape } from '../shape'
import { dice, STAY } from '../motion'
import { roundedRect } from '../curves'
import { plate } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

const TAN: Vec3 = [0.86, 0.7, 0.48]
const WOOD: Vec3 = [0.56, 0.39, 0.26]
const DOUGH: Vec3 = [0.98, 0.9, 0.75]
const BAT: Vec3 = [0.8, 0.58, 0.34]
/** Baseball: the bat is a rolling pin. Roll the dough out flat and it is ready to bake. */
export function baseball(stage: Stage, host: ToyHost): Toy {
  const TOP = 0.045
  const FAT = 0.078
  const Y0 = -0.02
  const Y1 = 0.33
  const NEED = 0.92
  const rnd = dice(9)
  const board = plate(new Shape(), roundedRect(0.66, 0.5, 0.07), 0, TOP, WOOD)
  const dough = plate(
    new Shape(),
    Array.from({ length: 44 }, (_, i): [number, number] => {
      const a = (i / 44) * PI * 2
      const k = 1 + 0.035 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 5)
      return [Math.cos(a) * k, Math.sin(a) * k]
    }),
    0,
    1,
    DOUGH,
    identity(),
    DOUGH,
    0.06
  )
  const bat = new Shape().lathe(
    [
      [0.001, 0],
      [0.04, 0.002],
      [0.066, 0.02],
      [0.076, 0.06],
      [FAT, 0.34],
      [0.068, 0.58],
      [0.045, 0.79],
      [0.031, 0.93],
      [0.031, 0.945],
      [0.031, 1.19],
      [0.035, 1.21],
      [0.052, 1.225],
      [0.052, 1.25],
      [0.001, 1.262],
    ],
    (i) => (i === 8 ? INK : i === 7 ? EMBER : BAT),
    translate(0, 0, -0.5),
    30
  )
  const grain = new Shape()
  for (const [a, z0, z1] of [
    [0.3, -0.42, -0.02],
    [2.4, -0.38, 0.1],
    [4.4, -0.44, -0.1],
  ]) {
    grain.tube(
      Array.from({ length: 8 }, (_, i): Vec3 => {
        const z = mix(z0, z1, i / 7)
        const r = 0.0785 - Math.max(0, z + 0.16) * 0.045
        return [Math.cos(a) * r, Math.sin(a) * r, z]
      }),
      0.0035,
      WOOD,
      false,
      5
    )
  }
  // a cookie iced like a ball: two curved seams with their stitches
  const cookie = new Shape().lathe(
    [
      [0.001, 0],
      [0.112, 0],
      [0.124, 0.012],
      [0.12, 0.028],
      [0.106, 0.035],
      [0.001, 0.037],
    ],
    (i) => (i > 3 ? CREAM : TAN),
    identity(),
    34
  )
  const ice = new Shape()
  for (const q of [-1, 1]) {
    const A = Array.from({ length: 15 }, (_, i): Vec3 => {
      const a = (i / 14 - 0.5) * 1.75
      return [q * (0.132 - Math.cos(a) * 0.088), Math.sin(a) * 0.088, 0.039]
    })
    ice.tube(A, 0.0045, EMBER, false, 6)
    A.forEach((p, i) => {
      if (i % 2)
        ice.tube(
          [add(p, [-0.016 * q, 0.01, 0]), p, add(p, [0.016 * q, 0.01, 0])],
          0.004,
          EMBER,
          false,
          5
        )
    })
  }
  const flour = new Shape()
  for (let i = 0; i < 16; i++) {
    const a = rnd() * PI * 2
    const s = 0.006 + rnd() * 0.009
    flour.ball(
      1,
      CREAM,
      chain(
        translate(Math.cos(a) * (0.5 + rnd() * 0.09), 0.17 + Math.sin(a) * 0.25, TOP),
        scale(s, s, 0.003)
      )
    )
  }
  const Board = board.mesh()
  const Dough = dough.mesh()
  const Bat = bat.mesh()
  const Grain = grain.mesh()
  const Cookie = cookie.mesh()
  const Ice = ice.mesh()
  const Flour = flour.mesh()
  const Puff = new Shape().ball(1, CREAM).mesh()
  const plate1: [number, number, number][] = [
    [-0.42, -0.31, 0.3],
    [-0.06, -0.33, -0.35],
    [0.31, -0.31, 0.6],
  ]
  const fresh: [number, number, number][] = [
    [-0.44, 0.02, -0.5],
    [-0.15, 0.03, 0.9],
    [0.15, 0.03, 0.1],
    [0.44, 0.02, -0.8],
  ]
  let batY = 0.08
  let batSpeed = 0
  let batTurn = 0
  /** Metres rolled so far. */
  let rolled = 0
  let hold: null | { y: number; y0: number; x: number; sx: number; sy: number; far: number } = null
  /** Where a tap sends the bat. */
  let rollTo: number | null = null
  let wonAt = 0

  let backSince = 0
  /** Metres since the last puff of flour. */
  let sinceDust = 0
  /** The bat is down again after its flip. */
  let batDown = false
  let puffs: { p: Vec3; v: Vec3; s: number }[] = []
  const hops = plate1.map(() => ({ x: 0, v: 0 }))
  const flatness = () => clamp(rolled / NEED)
  const thick = () => mix(0.058, 0.026, flatness())
  const dust = (n: number, s: number) => {
    if (!host.calm) {
      for (let i = 0; i < n; i++) {
        puffs.push({
          p: [-0.35 + rnd() * 0.7, batY - 0.05, TOP + 0.04],
          v: [(rnd() - 0.5) * s, (rnd() - 0.6) * s, 0.35 * s + rnd() * s * 0.6],
          s: 0.006 + rnd() * 0.01,
        })
      }
    }
  }
  const roll = (d: number) => {
    batY += d
    batTurn += d / FAT
    rolled += Math.abs(d)
    sinceDust += Math.abs(d)
    if (sinceDust > 0.07) {
      sinceDust = 0
      host.hit('grit', 1 + Math.abs(batSpeed) * 0.5, 1.3)
      if (rnd() < 0.5) dust(1, 0.5)
    }
  }
  const finish = (now: number) => {
    wonAt = now

    hold = null
    rollTo = null
    batSpeed = 0
    dust(16, 1.3)
    batDown = false
    host.hit('grit', 3)
    host.hit('air', 2.6)
    host.payoff()
    if (!host.calm) hops.forEach((h, i) => (h.v = 0.9 + i * 0.12))
  }
  return {
    camera: { yaw: -0.24, pitch: 0.78, middle: [0.06, 0, 0.2] as Vec3, width: 1.66, height: 1.5 },
    down(x: number, sy: number) {
      if (wonAt || backSince) return
      hold = { y: stage.onFloor(x, sy, 0.15)[1], y0: batY, x: 0, sx: x, sy, far: 0 }
      rollTo = null
    },
    move(x: number, sy: number) {
      if (!hold || wonAt) return
      hold.far = Math.max(hold.far, Math.hypot(x - hold.sx, sy - hold.sy))
      rollTo = clamp(hold.y0 + stage.onFloor(x, sy, 0.15)[1] - hold.y, Y0, Y1)
      const e = hold.y0 + stage.onFloor(x, sy, 0.15)[1] - hold.y
      if (e !== rollTo) {
        hold.y0 += rollTo - e
      }
    },
    up() {
      if (hold && hold.far < 9 && !wonAt) {
        rollTo = batY > (Y0 + Y1) / 2 ? Y0 : Y1
      } else if (hold) rollTo = null
      hold = null
    },
    step(dt: number, now: number) {
      if (!wonAt && !backSince) {
        const y1 = batY
        if (rollTo !== null) {
          const d = (rollTo - batY) * Math.min(1, dt * (hold ? 24 : 9))
          roll(d)
          batSpeed = dt > 0 ? (batY - y1) / dt : 0
          if (!hold && Math.abs(rollTo - batY) < 0.012) {
            rollTo = null
            batSpeed = 0
          }
        } else {
          batSpeed *= Math.exp(-5 * dt)
          if (Math.abs(batSpeed) > 0.02) roll(clamp(batY + batSpeed * dt, Y0, Y1) - batY)
        }
        if (rolled >= NEED) finish(now)
      }
      hops.forEach((h) => {
        if (h.x > 0 || h.v > 0) {
          h.v -= 7 * dt
          h.x = Math.max(0, h.x + h.v * dt)
          if (!h.x) {
            host.hit('wood', -h.v, 0.5)
            h.v = 0
          }
        }
      })
      for (const b of puffs) {
        b.v[2] -= 3.2 * dt
        b.p = add(b.p, mul(b.v, dt))
        if (b.p[2] < TOP) b.s -= dt * 0.05
        if (b.p[2] < 0.01) b.v = [0, 0, 0]
      }
      puffs = puffs.filter((b) => b.s > 0.001)
      if (wonAt && !batDown && now - wonAt > (host.calm ? 500 : 920)) {
        batDown = true
        host.hit('wood', host.calm ? 1 : 3, 1.4)
      }
      if (wonAt && !backSince && now - wonAt > STAY) {
        backSince = now
        host.rest()
      }
      if (backSince && now - backSince > 900) {
        backSince = wonAt = rolled = 0
        batY = 0.08
        batSpeed = 0
      }
    },
    draw(now: number) {
      stage.draw(Board)
      stage.draw(Flour, identity(), { edge: 0 })
      const t = wonAt ? (now - wonAt) / 1000 : 0
      const r = backSince ? clamp((now - backSince) / 900) : 0
      const calm = host.calm
      const gone = wonAt ? (backSince ? 1 - ease((r - 0.35) / 0.65) : ease(t * (calm ? 3 : 9))) : 0
      if (gone < 0.98) {
        const k = backSince ? 1 - gone : 1 - gone * 0.4
        const th = backSince ? mix(0.026, 0.058, ease((r - 0.35) / 0.65)) : thick() * (1 - gone)
        const w = backSince ? 0.42 * k : mix(0.42, 0.57, flatness())
        const d = backSince ? 0.24 * k : mix(0.24, 0.27, flatness())
        stage.draw(Dough, chain(translate(0, 0.17, TOP), scale(w, d, Math.max(0.002, th))))
      }
      plate1.forEach(([a, b, c], i) => {
        const m = chain(translate(a, b, TOP + hops[i].x), rotateZ(c))
        stage.draw(Cookie, m)
        stage.draw(Ice, m, { edge: 0 })
      })
      if (wonAt)
        fresh.forEach(([a, b, c], i) => {
          const u = calm ? 1 : clamp((t - i * 0.05) / 0.7)
          const s = backSince ? 1 - ease(r / 0.5) : calm ? ease(t * 4) : clamp(u * 6)
          if (s < 0.03) return
          const x = mix(a * 0.75, a, ease(u)) * (backSince ? s : 1)
          const m = chain(
            translate(
              x,
              mix(0.17, b + 0.15, backSince ? s : ease(u)),
              TOP + 0.004 + (calm ? 0 : (1.5 + i * 0.12) * u * (1 - u))
            ),
            rotateZ(c),
            rotateX(calm ? 0 : ease(u) * PI * 2),
            scale(s)
          )
          stage.draw(Cookie, m)
          stage.draw(Ice, m, { edge: 0 })
        })
      // the bat flip: up, once round, and down at the back of the board
      const f = wonAt ? (calm ? ease(t * 2) : clamp((t - 0.02) / 0.9)) : 0
      const F = backSince ? 1 - ease(r) : f
      const P: Vec3 = [
        mix(0, 0.06, F),
        mix(batY, 0.4, ease(F)),
        TOP +
          FAT +
          (wonAt ? (backSince ? 0.058 * (1 - F) : mix(0.03, 0, F)) : thick()) +
          (calm || backSince ? 0 : 2.5 * f * (1 - f)),
      ]
      const m = chain(
        translate(...P),
        rotateZ(calm || backSince ? 0 : -ease(f) * PI * 2),
        rotateY(PI / 2),
        rotateZ(-batTurn)
      )
      stage.draw(Bat, m)
      stage.draw(Grain, m, { edge: 0 })
      for (const b of puffs) {
        stage.draw(Puff, chain(translate(...b.p), scale(b.s)), { edge: 0.5 })
      }
    },
  }
}
