import { NAVY, INK, STEEL, EMBER, CREAM, BLUE } from '../colors'
import {
  PI,
  add,
  mul,
  clamp,
  mix,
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
import { Shape, type Mesh } from '../shape'
import { springTo, dice, type Spring } from '../motion'
import { spreadDirections } from '../curves'
import { sheet, mark, blade } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** Golf: a mushroom stands where the tee should be. Press its cap and it springs the ball into the hole. */
export function golf(stage: Stage, host: ToyHost): Toy {
  const G = 0.06
  const HOLE: Vec3 = [0.47, -0.16, G]
  const STEM = 0.36
  const CAPR = 0.29
  const PY = HOLE[1] + 0.115
  const AT: Vec3 = [-0.27, 0.0, G]
  const rnd = dice(9)
  const yaw = -0.12
  const side: Vec3 = [Math.cos(yaw), Math.sin(yaw), 0]
  const green = new Shape().lathe(
    [
      [0.001, 0],
      [0.84, 0],
      [0.87, 0.02],
      [0.87, G - 0.012],
      [0.855, G],
      [0.001, G],
    ],
    (i) => (i < 3 ? INK : NAVY),
    identity(),
    72
  )
  const mown = new Shape().lathe(
    [
      [0.27, 0.002],
      [0.001, 0.002],
    ],
    mul(BLUE, 0.8),
    translate(...HOLE),
    44
  )
  const hole = new Shape().lathe(
    [
      [0.104, 0.004],
      [0.001, 0.004],
    ],
    [0.03, 0.045, 0.08],
    translate(...HOLE),
    32
  )
  const lip = new Shape().tube(
    Array.from({ length: 32 }, (_, i) =>
      add(HOLE, [0.106 * Math.cos((i / 32) * PI * 2), 0.106 * Math.sin((i / 32) * PI * 2), 0.003])
    ),
    0.005,
    STEEL,
    true,
    6
  )
  const grass = new Shape()
  grass.outline = []
  for (let i = 0; i < 220; i++) {
    const a = i * 2.39996
    const q = 0.85 * Math.sqrt((i + 0.5) / 220)
    const p: Vec3 = [Math.cos(a) * q, Math.sin(a) * q, G - 0.01]
    if (Math.hypot(p[0] - HOLE[0], p[1] - HOLE[1]) < 0.29) continue
    blade(
      grass,
      p,
      [(rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.02, 0.055 + rnd() * 0.035],
      [0, 0, 0],
      0.011,
      side,
      i % 3 ? BLUE : mul(BLUE, 0.8),
      2
    )
  }
  const stem = new Shape()
    .lathe(
      [
        [0.001, 0],
        [0.115, 0],
        [0.12, 0.05],
        [0.085, 0.16],
        [0.075, STEM - 0.02],
        [0.11, STEM + 0.05],
        [0.001, STEM + 0.06],
      ],
      CREAM,
      identity(),
      32
    )
    .lathe(
      [
        [0.078, 0.215],
        [0.13, 0.195],
        [0.135, 0.205],
        [0.078, 0.25],
      ],
      mul(CREAM, 0.94),
      identity(),
      32
    )
  const dome: [number, number][] = [
    [0.001, 0.02],
    [0.2, 0],
    [CAPR - 0.02, -0.035],
    [CAPR, -0.02],
    ...Array.from({ length: 13 }, (_, i) => {
      const t = (i / 12) * (PI / 2)
      return [Math.max(0.001, CAPR * Math.cos(t)), 0.21 * Math.sin(t)] as [number, number]
    }),
  ]
  const cap = new Shape().lathe(dome, (i) => (i < 2 ? mul(CREAM, 0.92) : EMBER), identity(), 48)
  const spots = new Shape()
  ;(
    [
      [-1.3, 0.55, 0.2],
      [-2.3, 0.35, 0.16],
      [-0.35, 0.4, 0.17],
      [-1.75, 0.98, 0.13],
      [-0.8, 1.02, 0.12],
      [-2.9, 0.75, 0.15],
      [0.5, 0.8, 0.15],
      [1.6, 0.6, 0.2],
      [2.4, 0.9, 0.12],
      [-1.8, 0.2, 0.1],
      [-0.85, 0.16, 0.09],
    ] as [number, number, number][]
  ).forEach(([a, e, s]) =>
    mark(
      spots,
      [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)],
      1,
      s,
      CREAM,
      18,
      [CAPR * 1.012, CAPR * 1.012, 0.213]
    )
  )
  const BR = 0.105
  const dots = new Shape()
  spreadDirections(130).forEach((d) => mark(dots, d, BR * 1.004, 0.066, [0.74, 0.72, 0.68], 8))
  const tee = new Shape().lathe(
    [
      [0.001, 0],
      [0.012, 0.05],
      [0.014, 0.2],
      [0.042, 0.24],
      [0.042, 0.252],
      [0.001, 0.245],
    ],
    STEEL,
    chain(translate(-0.02, -0.52, G + 0.05), rotateZ(0.35), rotateY(PI / 2 + 0.1)),
    16
  )
  const pin = new Shape()
    .tube(
      [
        [HOLE[0], PY, G - 0.02],
        [HOLE[0], PY, 1.18],
      ],
      0.0115,
      STEEL
    )
    .ball(0.02, STEEL, translate(HOLE[0], PY, 1.19))
  const M_ = {
    Green: green.mesh(),
    Mown: mown.mesh(),
    Hole: hole.mesh(),
    Lip: lip.mesh(),
    Grass: grass.mesh(),
    Stem: stem.mesh(),
    Cap: cap.mesh(),
    Spots: spots.mesh(),
    Ball: new Shape().ball(BR, CREAM).mesh(),
    Dots: dots.mesh(),
    Tee: tee.mesh(),
    Pin: pin.mesh(),
  }
  let flag: Mesh | undefined
  const kids: Mat4[] = [
    chain(translate(-0.6, -0.1, G - 0.01), rotateY(-0.12), scale(0.36)),
    chain(translate(-0.5, -0.34, G - 0.01), rotateY(0.1), scale(0.24)),
  ]
  let squash: Spring = { x: 0, v: 0 }
  let pressed = 0
  let heldY: null | number = null
  /** How high the ball is over the cap. */
  let hop = 0
  let hopSpeed = 0
  let taps = 0
  let shotAt = 0
  let sunkAt = 0
  let backSince = 0
  let flagWave: Spring = { x: 0, v: 0 }
  let ballTurn = 0
  /** How high the ball was when it left. */
  let shotFrom = 0
  const IN = G - 0.035
  const capZ = () => (STEM + 0.03) * (1 - squash.x)
  const top = () => G + capZ() + 0.21 * (1 - squash.x * 0.5) + BR - 0.008
  const launch = (now: number, power: number) => {
    if (shotAt || sunkAt || backSince) return
    if (power > 0.75) {
      shotAt = now
      shotFrom = top()
      host.hit('wood', 4, 0.45)
      host.hit('air', 3)
    } else {
      hopSpeed = 1.1 + power * 1.8
      host.hit('pop', hopSpeed)
    }
  }
  return {
    camera: { yaw, pitch: 0.36, middle: [0, 0, 0.5] as Vec3, width: 1.86, height: 1.62 },
    down(_x: number, y: number) {
      heldY = y
      pressed = 0.16
      host.hit('soft', 0.8)
    },
    move(_x: number, y: number) {
      if (heldY !== null) pressed = clamp(0.16 + (y - heldY) / 200, 0.1, 0.5)
    },
    up() {
      if (heldY === null) return
      const deep = pressed
      heldY = null
      pressed = 0
      if (host.calm) {
        launch(host.now(), 1)
        return
      }
      squash.v = -4 - deep * 10
      if (hop < 0.05) launch(host.now(), deep > 0.26 ? 1 : [0.15, 0.5, 1][Math.min(2, taps++)])
    },
    step(dt: number, now: number) {
      springTo(squash, pressed, heldY === null ? 260 : 340, heldY === null ? 9 : 24, dt)
      squash.x = clamp(squash.x, -0.22, 0.5)
      if (!shotAt && !sunkAt && !backSince) {
        if (hopSpeed || hop > 0) {
          hopSpeed -= 9.8 * dt
          hop += hopSpeed * dt
          ballTurn += dt * 4
          if (hop <= 0) {
            hop = 0
            if (hopSpeed < -0.9) {
              squash.v += -hopSpeed * 1.7
              host.hit('soft', -hopSpeed * 1.4, 0.7)
              hopSpeed *= -0.42
            } else {
              hopSpeed = 0
            }
          }
        }
      }
      if (shotAt) {
        const t = host.calm ? 1 : (now - shotAt) / 900
        ballTurn += dt * 9
        if (t >= 1) {
          shotAt = 0
          sunkAt = now
          taps = 0
          hop = 0
          hopSpeed = 0
          flagWave.v = host.calm ? 0 : 9
          // Into the cup, against its side, and to the bottom
          host.hit('plastic', 3)
          host.after(95, () => host.hit('plastic', 1.6, 1.3))
          host.after(170, () => host.hit('plastic', 0.8, 1.5))
          host.payoff()
        }
      }
      if (sunkAt && now - sunkAt > 6500 && heldY === null) {
        sunkAt = 0
        backSince = now
        host.rest()
      }
      if (backSince && (host.calm || now - backSince > 800)) {
        backSince = 0
        hopSpeed = 0
        hop = 0
        squash.v += 3
      }
      springTo(flagWave, 0, 40, 2.4, dt)
    },
    draw(now: number) {
      stage.draw(M_.Green)
      stage.draw(M_.Mown, identity(), { edge: 0 })
      stage.draw(M_.Lip, identity(), { edge: 0 })
      stage.draw(M_.Hole, identity(), { edge: 0 })
      stage.draw(M_.Grass, identity(), { edge: 0.7 })
      stage.draw(M_.Tee)
      stage.draw(M_.Pin)
      const fg = new Shape()
      const wind = host.idle() / 260
      const a = 0.035 + Math.abs(flagWave.x) * 0.05
      sheet(
        fg,
        14,
        5,
        (u, v) => {
          const k = u * 0.36
          const half = 0.13 * (1 - u * 0.92)
          return [
            HOLE[0] + 0.012 + k * 0.96,
            PY + Math.sin(u * 6 - wind) * a * u * 1.2,
            1.03 + (v - 0.5) * 2 * half + Math.sin(u * 5 - wind) * a * 0.4 * u,
          ]
        },
        EMBER,
        0.004
      )
      flag = fg.mesh(flag)
      stage.draw(flag)
      const shroom = (m: Mat4, s: number) => {
        const w = 1 + s * 0.45
        stage.draw(M_.Stem, chain(m, scale(w, w, 1 - s)))
        const c = chain(
          m,
          translate(0, 0, (STEM + 0.03) * (1 - s)),
          scale(1 + s * 0.3, 1 + s * 0.3, 1 - s * 0.5)
        )
        stage.draw(M_.Cap, c)
        stage.draw(M_.Spots, c, { edge: 0 })
      }
      shroom(translate(...AT), squash.x)
      kids.forEach((k, i) => shroom(k, squash.x * (i ? -0.4 : -0.5)))
      let p: Vec3 = [AT[0], AT[1], top() + hop]
      if (shotAt) {
        const t = clamp((now - shotAt) / 900)
        const u = clamp(t / 0.86)
        p = [
          mix(AT[0], HOLE[0], u),
          mix(AT[1], HOLE[1], u),
          mix(shotFrom, G + BR * 0.3, u) + 2.3 * u * (1 - u),
        ]
        if (u === 1) p[2] = mix(G + BR * 0.3, IN, (t - 0.86) / 0.14)
      }
      if (sunkAt)
        p = [
          HOLE[0],
          HOLE[1],
          IN +
            (host.calm
              ? 0
              : Math.max(0, Math.sin((now - sunkAt) / 60)) *
                0.05 *
                Math.exp(-(now - sunkAt) / 160)),
        ]
      if (backSince) {
        const u = clamp((now - backSince) / 800)
        p = [mix(HOLE[0], AT[0], u), mix(HOLE[1], AT[1], u), mix(IN, top(), u) + 2.2 * u * (1 - u)]
      }
      const b = chain(translate(...p), rotateY(ballTurn), rotateX(0.4))
      stage.draw(M_.Ball, b)
      stage.draw(M_.Dots, b, { edge: 0 })
    },
  }
}
