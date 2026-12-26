import { INK, EMBER, CREAM } from '../colors'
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
  scale,
  rotateX,
  rotateY,
  rotateZ,
  chain,
  apply,
  type Vec3,
  type Mat4,
} from '../space'
import { Shape, outlineByNormals, type Color, type Mesh } from '../shape'
import { fingerTrack, spring, springTo } from '../motion'
import { floorLine, limb, skin } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** The fold lines and the lapel: the gi's cream, in its own shade. */
const LAPEL: Color = [0.87, 0.8, 0.69]
const G = 7.6
/** Seconds from the last tap until it has hopped off, and until it has bowed. */
const HOP = 0.62
const BOW = 1.15
/** Where it sits: on the folded gi, and on the floor beside it. */
const ON: Vec3 = [0, 0.02, 0.3]
const OFF: Vec3 = [-0.33, -0.06, 0.07]
/** How far the gi slides out from under it. */
const SLIDE = 0.37

/** Each arm twice, for one side: round the gi, from its middle, and at ease, from the octopus. */
const ARMS: { hold: Vec3[]; ease: Vec3[] }[] = [
  {
    hold: [
      [0.09, -0.12, 0.33],
      [0.215, -0.24, 0.325],
      [0.275, -0.31, 0.19],
      [0.24, -0.315, 0.075],
      [0.165, -0.325, 0.07],
    ],
    ease: [
      [0.06, -0.12, 0.02],
      [0.1, -0.24, 0.0],
      [0.11, -0.33, -0.035],
      [0.15, -0.38, -0.04],
      [0.2, -0.38, -0.02],
    ],
  },
  {
    hold: [
      [0.12, -0.06, 0.33],
      [0.31, -0.17, 0.345],
      [0.42, -0.27, 0.24],
      [0.425, -0.29, 0.1],
      [0.36, -0.315, 0.05],
    ],
    ease: [
      [0.12, -0.07, 0.02],
      [0.24, -0.16, 0.01],
      [0.33, -0.21, -0.035],
      [0.39, -0.24, -0.03],
      [0.4, -0.25, 0.03],
    ],
  },
  {
    hold: [
      [0.13, 0.02, 0.33],
      [0.33, 0.0, 0.365],
      [0.49, -0.02, 0.28],
      [0.51, -0.06, 0.13],
      [0.55, -0.1, 0.05],
    ],
    ease: [
      [0.13, 0.01, 0.02],
      [0.27, 0.0, 0.03],
      [0.36, -0.01, -0.03],
      [0.44, -0.02, -0.02],
      [0.45, -0.03, 0.05],
    ],
  },
  {
    hold: [
      [0.08, 0.09, 0.33],
      [0.24, 0.17, 0.36],
      [0.42, 0.2, 0.31],
      [0.48, 0.2, 0.18],
      [0.5, 0.14, 0.08],
    ],
    ease: [
      [0.08, 0.1, 0.02],
      [0.18, 0.2, 0.02],
      [0.27, 0.28, -0.03],
      [0.35, 0.33, -0.02],
      [0.38, 0.33, 0.04],
    ],
  },
]
const THICK = [0.056, 0.053, 0.043, 0.032, 0.019]

/** Grappling: the octopus has the gi in a hold. Pull all you like. Tap, as on the mat, and it lets go. */
export function martialArtsGrappling(stage: Stage, host: ToyHost): Toy {
  // A folded gi: three folds, the lapel down the top one, and the belt round it all
  const gi = new Shape()
  const fold = (z: number, w: number, d: number, h: number, x = 0) =>
    skin(
      gi,
      40,
      22,
      (u, v) => {
        const a = u * PI * 2
        const b = (v - 0.5) * PI
        const round = (t: number, p: number) => Math.sign(t) * Math.abs(t) ** p
        const c = round(Math.cos(b), 0.35)
        return [
          x + w * c * round(Math.cos(a), 0.28),
          d * c * round(Math.sin(a), 0.32),
          z + h * round(Math.sin(b), 0.8),
        ]
      },
      CREAM,
      { loop: true }
    )
  fold(0.052, 0.43, 0.275, 0.052)
  fold(0.15, 0.42, 0.265, 0.05, 0.008)
  fold(0.246, 0.425, 0.27, 0.05, -0.006)
  for (const s of [-1, 1])
    limb(
      gi,
      [
        [s * 0.09, 0.2, 0.296],
        [s * 0.15, 0, 0.3],
        [s * 0.235, -0.2, 0.292],
        [s * 0.25, -0.272, 0.25],
      ],
      [0.02, 0.02, 0.02, 0.016],
      LAPEL,
      10
    )
  const belt = new Shape()
  skin(
    belt,
    48,
    1,
    (u, v) => {
      const a = u * PI * 2
      const round = (t: number, p: number) => Math.sign(t) * Math.abs(t) ** p
      return [
        (0.5 - v) * 0.1,
        0.285 * round(Math.cos(a), 0.3),
        0.152 + 0.157 * round(Math.sin(a), 0.35),
      ]
    },
    INK,
    { loop: true, thin: 0.007 }
  )
  const Gi = gi.mesh()
  const Belt = belt.mesh()
  const Knot = new Shape()
    .box([0, -0.02, 0], [0.056, 0.032, 0.042], INK, rotateY(0.2), 0.013)
    .mesh()
  const Tail = new Shape()
    .box([0, 0, -0.095], [0.034, 0.008, 0.095], INK, identity(), 0.004)
    .box([0, -0.0005, -0.155], [0.0346, 0.0088, 0.014], EMBER, identity(), 0.001)
    .mesh()

  // The octopus, from where its arms meet
  const head = new Shape()
  const wide = (v: number) => {
    // a neck, a brow, then the big soft bag of its head
    const a = v * PI
    return 0.205 * Math.sin(a) ** 0.62 * (0.8 + 0.24 * v)
  }
  skin(
    head,
    44,
    30,
    (u, v) => {
      const a = u * PI * 2
      const r = Math.max(0.0008, wide(v))
      return [Math.cos(a) * r, Math.sin(a) * r * 0.95 + 0.1 * v * v, -0.035 + 0.45 * v]
    },
    EMBER,
    { loop: true }
  )
  for (const [x, z, r] of [
    [-0.09, 0.335, 0.021],
    [-0.035, 0.375, 0.014],
    [-0.12, 0.29, 0.012],
  ])
    head.ball(r, CREAM, chain(translate(x, -0.105 + (z - 0.29) * 0.62, z), scale(1, 0.35, 1)))
  const Head = head.mesh()
  const Eye = new Shape().ball(0.06, CREAM).mesh()
  const Pupil = new Shape().ball(0.026, INK, scale(1.4, 0.5, 0.78)).mesh()
  /** Half a ball over the eye. It turns back as the eye opens. */
  const Lid = new Shape()
    .lathe(
      Array.from({ length: 9 }, (_, i): [number, number] => {
        const a = (i / 8) * (PI / 2)
        return [Math.max(0.0005, 0.0675 * Math.cos(a)), 0.0675 * Math.sin(a)]
      }),
      EMBER,
      identity(),
      24
    )
    .lathe(
      [
        [0.0005, 0],
        [0.0675, 0],
      ],
      EMBER,
      identity(),
      24
    )
    .mesh()

  const floor = floorLine(stage, 1.05)
  const hand = fingerTrack(host)
  let arms: Mesh | undefined
  /** The numbers the arms were last built from. */
  let built = ''

  const pullX = spring()
  const pullZ = spring()
  /** How far its head trails behind, how hard it squeezes, how squashed it is, how wide its eyes are. */
  const lag = spring()
  const squeeze = spring()
  const squash = spring()
  const eyes = spring(0.8)
  const tails = spring()
  const slide = spring()
  /** From 0, holding on, to 1, let go. One for each pair of arms. */
  const loose = ARMS.map(() => spring())
  let held: null | { x: number; y: number } = null
  let to: [number, number] = [0, 0]
  let taps = 0
  let tappedAt = 0
  let touchedAt = 0
  let looksAt = 0
  let freeAt = 0
  let backSince = 0
  let bowAt = 0
  let landed = false

  const letGo = () => {
    freeAt = host.now()
    landed = false
    bowAt = freeAt + (host.calm ? 0 : HOP * 1000 + 180)
    held = null
    if (!host.calm) squash.v = 4
    // Its suckers come off one pair of arms after another
    ARMS.forEach((_, k) => host.after(k * 70, () => host.hit('pop', 2.6 - k * 0.3, 1 + k * 0.15)))
    host.payoff()
  }
  const tapped = () => {
    tappedAt = host.now()
    if (freeAt) {
      // Good manners: another tap, another bow
      if (landed && host.now() - bowAt > BOW * 1000) bowAt = host.now()
      return
    }
    taps++
    eyes.v += 9
    if (taps > 2) return letGo()
    host.hit('soft', 1.4 + taps * 0.5, 0.8)
    squeeze.v += host.calm ? 1.5 : 5
    squash.v += host.calm ? 0.6 : 2.4
    tails.v += host.calm ? 1 : 4
  }

  /** In the air between its two places: how far along, from 0 to 1. */
  const hopping = (now: number) => {
    const since = backSince || freeAt
    if (!since) return { along: 0, up: 0 }
    const t = clamp((now - since) / 1000 / (host.calm ? 0.35 : HOP))
    return {
      along: backSince ? 1 - t : t,
      up: host.calm ? 0 : ((G * HOP * HOP) / 2) * t * (1 - t),
    }
  }
  const giAt = (): Mat4 =>
    chain(
      translate(pullX.x + slide.x, 0, Math.max(0, pullZ.x)),
      rotateY(-pullX.x * 0.12),
      scale(1 - squeeze.x * 0.06, 1, 1 + squeeze.x * 0.05)
    )
  const octopusAt = (now: number): Mat4 => {
    const { along, up } = hopping(now)
    const place = lerp(apply(giAt(), ON), OFF, ease(along))
    return chain(translate(place[0] - lag.x * 0.3, place[1], place[2] + up), rotateY(-lag.x * 0.5))
  }

  return {
    camera: { yaw: 0.16, pitch: 0.38, middle: [0, 0, 0.34] as Vec3, width: 1.72, height: 1.35 },
    down(x: number, y: number) {
      hand.down(x, y)
      touchedAt = host.now()
      const [cx] = stage.toCanvas([0, 0, 0.3])
      looksAt = clamp((x - cx) / 120, -1, 1)
      held = { x, y }
      to = [0, 0]
      eyes.v += 2
    },
    move(x: number, y: number) {
      hand.move(x, y)
      if (!held || hand.tap || freeAt || backSince) return
      const [dx, , dz] = stage.drag(x - held.x, y - held.y)
      // The further it is pulled the harder it holds on
      const give = (d: number, most: number) => most * Math.tanh(d / most / 1.5)
      const was = Math.hypot(...to)
      to = [give(dx, 0.3), give(Math.max(0, dz), 0.26)]
      const far = Math.hypot(...to)
      if (Math.floor(far * 14) > Math.floor(was * 14)) host.hit('cloth', 0.8 + far * 5)
    },
    up() {
      if (!held) return
      held = null
      touchedAt = host.now()
      if (hand.tap) {
        if (!backSince) tapped()
      } else if (!freeAt && !backSince) {
        squeeze.v += host.calm ? 1 : 3 + Math.hypot(...to) * 12
        host.hit('soft', 1 + Math.hypot(...to) * 6)
      }
      to = [0, 0]
    },
    step(dt: number, now: number) {
      const n = Math.ceil(dt / 0.009)
      const h = dt / n
      const { calm } = host
      if (held) touchedAt = now
      const free = freeAt > 0 && !backSince
      const stretched = Math.hypot(pullX.x, pullZ.x)
      for (let i = 0; i < n; i++) {
        const firm = held && !hand.tap
        springTo(pullX, to[0], firm ? 240 : 150, calm ? 26 : firm ? 20 : 9, h)
        springTo(pullZ, to[1], firm ? 240 : 190, calm ? 28 : firm ? 22 : 15, h)
        if (pullZ.x < 0) {
          pullZ.x = 0
          pullZ.v *= -0.3
        }
        springTo(lag, clamp(pullX.v * 0.12, -0.4, 0.4), 130, calm ? 24 : 9, h)
        springTo(squeeze, stretched * 1.6, 260, calm ? 32 : 13, h)
        springTo(squash, 0, 260, calm ? 32 : 12, h)
        springTo(tails, clamp(-pullX.v * 0.35 - slide.v * 0.3, -0.7, 0.7), 80, calm ? 18 : 5, h)
        springTo(slide, free ? SLIDE : 0, 70, calm ? 17 : 11, h)
        const wake = free ? 1.25 : 0.8 + stretched + (now - tappedAt < 700 && taps ? 0.3 : 0)
        springTo(eyes, Math.min(1.25, wake), 180, 20, h)
        loose.forEach((arm, k) => {
          const letsGo = free && now - freeAt > k * (calm ? 0 : 45)
          springTo(arm, letsGo ? 1 : 0, 170, calm ? 26 : 15, h)
        })
      }
      if (free && !landed && now - freeAt > (calm ? 350 : HOP * 1000)) {
        landed = true
        if (!calm) squash.v += 5
        host.hit('soft', 3, 1.3)
      }
      if (taps && !freeAt && now - touchedAt > 6000) taps = 0
      if (free && now - freeAt > 7000 && now - touchedAt > 5000) {
        backSince = now
        if (!calm) squash.v += 3
      }
      if (backSince && now - backSince > (calm ? 700 : 1100)) {
        backSince = freeAt = taps = 0
        if (!calm) squeeze.v += 4
        host.rest()
      }
    },
    draw(now: number) {
      floor()
      const bundle = giAt()
      stage.draw(Gi, bundle)
      stage.draw(Belt, bundle)
      const tied = chain(bundle, translate(0, -0.29, 0.205))
      for (const s of [-1, 1])
        stage.draw(
          Tail,
          chain(
            tied,
            translate(s * 0.018, -0.03, -0.012),
            rotateY(s * -0.4 - tails.x),
            rotateX(-0.1)
          )
        )
      stage.draw(Knot, tied)

      const body = octopusAt(now)
      const { along, up } = hopping(now)
      const flat = squash.x
      const bow = freeAt && !backSince ? clamp((now - bowAt) / (BOW * 1000)) : 0
      const bowed = ease(bow * 3.2) * (1 - ease((bow - 0.62) * 2.8))
      const breath = Math.sin(host.idle() / 1100) * 0.014
      const m = chain(
        body,
        rotateX(bowed * 0.52),
        rotateY(-lag.x * 0.5),
        scale(1 + flat * 0.4 - breath, 1 + flat * 0.4 - breath, 1 - flat * 0.7 + breath * 1.6)
      )

      // Its arms are built again only when something moved them
      const open = loose.map(({ x }) => x)
      const key = [...body, ...bundle.slice(12, 15), squeeze.x, up, ...open]
        .map((x) => Math.round(x * 2000))
        .join()
      if (key !== built) {
        built = key
        const g = new Shape()
        const fling = up * 0.9
        ARMS.forEach(({ hold, ease: easy }, k) => {
          for (const s of [-1, 1]) {
            const points = hold.map((p, j): Vec3 => {
              const a = apply(bundle, [s * p[0], p[1], p[2] - squeeze.x * 0.01 * j])
              const q = easy[j]
              const out = 1 + fling * 0.25 * j
              const b = apply(body, [s * q[0] * out, q[1] * out, q[2] + fling * 0.16 * j * j * 0.5])
              // It stays joined to the body, whatever the rest of it does
              const base = apply(body, [s * p[0], p[1] - ON[1], p[2] - ON[2] - 0.01])
              if (!j) return lerp(base, b, clamp(open[k]))
              return lerp(a, b, open[k])
            })
            limb(g, points, THICK, EMBER, 9)
          }
        })
        arms = outlineByNormals(g).mesh(arms)
      }
      if (arms) stage.draw(arms)
      stage.draw(Head, m)
      const lids = clamp(eyes.x, 0, 1.3) * (1 - bowed)
      for (const s of [-1, 1]) {
        const eye = chain(m, translate(s * 0.09, -0.15, 0.158))
        stage.draw(Eye, eye)
        stage.draw(
          Pupil,
          chain(eye, translate(looksAt * 0.014 * (along || taps ? 1 : 0.6), -0.052, -0.006)),
          { edge: 0 }
        )
        stage.draw(
          Lid,
          chain(eye, rotateY(s * 0.2 * (1 - open[0])), rotateX(mix(0.95, -0.85, lids)))
        )
      }
    },
  }
}
