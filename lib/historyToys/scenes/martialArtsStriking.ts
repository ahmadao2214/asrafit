import { NAVY, INK, STEEL, EMBER, CREAM, BLUE, SKY } from '../colors'
import {
  PI,
  add,
  mul,
  sub,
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
import { Shape, type Color } from '../shape'
import { dice, fingerTrack, spring, springTo, type Spring } from '../motion'
import { floorLine, skin } from '../parts'
import type { Toy, ToyHost } from '../toy'
import type { Stage } from '../stage'

/** How fast sweets fall. */
const G = 7.2
/** How hard the bag is pulled back: to hang straight, in line with its chain, and facing the front. */
const PULL = 21
const TRAIL_PULL = 130
const TWIST_PULL = 16
/**
 * Pushes a spring, but never further than one push of `most` from the middle would send it: the
 * further out it already is, the less is left to give. So the bag stays on the screen however fast
 * the hits come.
 */
const push = (s: Spring, by: number, stiffness: number, most: number) => {
  const left = Math.sqrt(Math.max(0, most ** 2 - stiffness * s.x ** 2))
  s.v = clamp(s.v + by, -left, left)
}

/** Something that leaves the bag, lies on the floor, and goes back. */
interface Sweet {
  /** Where it lies, and how. */
  land: Vec3
  turn: Mat4
  /** When it left, where from and how fast. 0 while it is in the bag. */
  leftAt: number
  from: Vec3
  v: Vec3
  /** Seconds in the air, and full turns on the way. */
  flight: number
  turns: number
}

/** Striking: the heavy bag has been doing birthdays. Three hits, and it pays out. */
export function martialArtsStriking(stage: Stage, host: ToyHost): Toy {
  const HOOK = 1.78
  const RING = -0.2
  const SHOULDER = -0.4
  const FOOT = -1.32
  const R = 0.19
  const roll = dice(7)

  // The bag, hung from [0, 0, 0]: what every striker hits
  const bag = new Shape()
  bag.lathe(
    [
      [0.001, FOOT + 0.012],
      [R - 0.03, FOOT + 0.012],
      [R - 0.006, FOOT + 0.03],
      [R, FOOT + 0.07],
      [R + 0.004, -1],
      [R + 0.002, SHOULDER - 0.1],
      [R + 0.007, SHOULDER - 0.098],
      [R + 0.007, SHOULDER - 0.052],
      [R, SHOULDER - 0.05],
      [R - 0.012, SHOULDER - 0.015],
      [R - 0.04, SHOULDER],
      [0.001, SHOULDER],
    ],
    (i) => (i > 8 ? INK : i > 4 && i < 9 ? CREAM : NAVY),
    identity(),
    44
  )
  for (let k = 0; k < 4; k++) {
    const a = PI / 4 + (k * PI) / 2
    const out: Vec3 = [Math.cos(a), Math.sin(a), 0]
    bag.tube(
      [
        [0, 0, RING],
        add(mul(out, R - 0.03), [0, 0, SHOULDER + 0.012]),
        add(mul(out, R + 0.012), [0, 0, SHOULDER - 0.05]),
        add(mul(out, R + 0.012), [0, 0, SHOULDER - 0.13]),
      ],
      0.0125,
      INK,
      false,
      8
    )
    bag.ball(0.019, STEEL, translate(...add(mul(out, R + 0.014), [0, 0, SHOULDER - 0.13])))
  }
  // the chain it hangs by, each link turned a quarter from the last
  const link = (z: number, across: boolean, w = 0.02, h = 0.036) =>
    bag.tube(
      Array.from({ length: 18 }, (_, i): Vec3 => {
        const a = (i / 18) * PI * 2
        const x = Math.cos(a) * w
        return [across ? x : 0, across ? 0 : x, z + Math.sin(a) * h]
      }),
      0.0085,
      STEEL,
      true,
      8
    )
  for (let k = 0; k < 4; k++) link(-0.02 - k * 0.049, k % 2 === 0)
  link(RING - 0.01, true, 0.03, 0.03)
  const Bag = bag.mesh()

  // Its birthday clothes: three rows of cut tissue, each over the next
  const tissue = new Shape()
  const row = (top: number, long: number, flare: number, color: Color, slip: number) =>
    skin(
      tissue,
      72,
      5,
      (u, v) => {
        const a = (u + slip) * PI * 2
        const cut = Math.round(u * 72) % 3 === 0 ? 0.32 : 0
        const r = R + 0.012 + flare * v ** 1.5
        return [Math.cos(a) * r, Math.sin(a) * r, top - long * v * (1 - cut * v)]
      },
      color,
      { loop: true, thin: 0.003 }
    )
  row(-1.02, 0.14, 0.035, CREAM, 0.01)
  row(-0.91, 0.145, 0.045, BLUE, 0.024)
  row(-0.8, 0.145, 0.055, CREAM, 0)
  const Tissue = tissue.mesh()

  const hat = new Shape().lathe(
    [
      [0.001, 0.004],
      [0.088, 0],
      [0.09, 0.006],
      [0.062, 0.076],
      [0.034, 0.146],
      [0.001, 0.228],
    ],
    (i) => (i === 3 ? CREAM : EMBER),
    identity(),
    32
  )
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * PI * 2
    hat.ball(
      0.024,
      CREAM,
      translate(Math.cos(a) * 0.012, Math.sin(a) * 0.012, 0.23 + 0.01 * (k % 2))
    )
  }
  const Hat = hat.mesh()

  // the lid in its foot, on a hinge at the back
  const Lid = new Shape()
    .lathe(
      [
        [0.001, -0.014],
        [R - 0.05, -0.014],
        [R - 0.036, -0.004],
        [R - 0.036, 0.01],
        [0.001, 0.01],
      ],
      INK,
      translate(0, -(R - 0.04), 0),
      36
    )
    .mesh()

  const Wrapped = [EMBER, CREAM, SKY].map((color) => {
    const sweet = new Shape().ball(0.036, color, scale(1.22, 1, 1))
    for (const s of [-1, 1])
      sweet.lathe(
        [
          [0.001, 0],
          [0.01, 0],
          [0.034, 0.036],
          [0.026, 0.04],
          [0.001, 0.018],
        ],
        color === CREAM ? EMBER : CREAM,
        chain(translate(s * 0.037, 0, 0), rotateY((s * PI) / 2)),
        10
      )
    return sweet.mesh()
  })

  const Beam = new Shape()
    .box([0, 0, HOOK + 0.052], [0.36, 0.06, 0.036], NAVY, identity(), 0.008)
    .box([0, 0, HOOK + 0.016], [0.07, 0.045, 0.01], STEEL, identity(), 0.004)
    .mesh()
  const floor = floorLine(stage, 1.1)
  const hand = fingerTrack(host)

  // Where the sweets lie: a heap, widest first, then a few that rolled off
  const heap: Vec3[] = []
  const ring = (count: number, r: number, z: number, first: number) => {
    for (let k = 0; k < count; k++) {
      const a = first + ((k + roll() * 0.35) / count) * PI * 2
      heap.push([Math.cos(a) * r * (1 + roll() * 0.12), Math.sin(a) * r * 0.8, z])
    }
  }
  heap.push([-0.52, -0.12, 0.036], [0.55, -0.2, 0.036], [0.44, 0.1, 0.036])
  ring(13, 0.33, 0.036, 0.2)
  ring(9, 0.205, 0.04, 0)
  ring(8, 0.24, 0.092, 0.5)
  ring(5, 0.12, 0.1, 0.3)
  ring(5, 0.12, 0.148, 0.9)
  const LATE = 4
  heap.push([-0.62, 0.06, 0.036], [0.68, -0.02, 0.036], [-0.44, -0.3, 0.036], [0.36, -0.36, 0.036])
  const sweets = heap.map((land, i): Sweet & { mesh: (typeof Wrapped)[number] } => ({
    land,
    turn: chain(rotateZ(roll() * PI * 2), rotateY((roll() - 0.5) * (i > 2 ? 0.9 : 0.1))),
    leftAt: 0,
    from: [0, 0, 0],
    v: [0, 0, 0],
    flight: 0.5,
    turns: Math.round(1 + roll()) * (roll() > 0.5 ? 1 : -1),
    mesh: Wrapped[i % 3],
  }))
  const party: Sweet = {
    land: [0.02, -0.03, 0.172],
    turn: chain(rotateX(0.1), rotateY(-0.16)),
    leftAt: 0,
    from: [0, 0, 0],
    v: [0, 0, 0],
    flight: 1.05,
    turns: 1,
  }

  const swing = spring()
  const twist = spring()
  /** How far the bag trails behind its chain, and how hard it was just hit. */
  const trail = spring()
  const dent = spring()
  const lid = spring()
  const tip = spring()
  let hits = 0
  let burstAt = 0
  let backSince = 0
  let touchedAt = 0
  let held: null | { x: number; from: number; to: number } = null
  let next = 0

  const onChain = (): Mat4 =>
    chain(
      translate(0, 0, HOOK),
      rotateY(-swing.x - Math.sin(host.idle() / 1500) * 0.018),
      rotateZ(twist.x)
    )
  const onBag = (): Mat4 =>
    chain(onChain(), translate(0, 0, RING), rotateY(-trail.x), translate(0, 0, -RING))
  const onHead = (m: Mat4) =>
    chain(m, translate(0.092, -0.1, SHOULDER - 0.004), rotateX(0.2), rotateY(0.3 + tip.x))

  const throwIt = (s: Sweet, from: Vec3, wait = 0) => {
    s.leftAt = host.now() + wait
    s.from = from
    s.v = add(mul(sub(s.land, from), 1 / s.flight), [0, 0, (G * s.flight) / 2])
    host.after(wait + s.flight * 1000, () =>
      s === party ? host.hit('paper', 1.6) : host.hit('plastic', G * s.flight * 0.35, 0.5)
    )
  }
  /** Lets some out. They leave one after another, from wherever the bag has swung to by then. */
  const drop = (count: number, gap: number) => {
    for (let k = 0; k < count && next < sweets.length; k++) {
      const s = sweets[next++]
      const out = () => {
        if (backSince) return
        const mouth = apply(onBag(), [0, 0, FOOT - 0.02])
        s.flight = 0.36 + 0.16 * Math.abs(s.land[0]) + 0.05 * (k % 3)
        throwIt(s, add(mouth, [((k % 5) - 2) * 0.03, ((k % 3) - 1) * 0.04, 0]))
      }
      if (host.calm || !k) out()
      else host.after(k * gap, out)
    }
  }
  const hit = (side: number, force: number) => {
    if (backSince) return
    touchedAt = host.now()
    const strength = host.calm ? 0.25 : force
    host.hit('leather', 4 * strength, 1.5)
    host.hit('metal', 1.1 * strength)
    push(swing, side * 3 * strength, PULL, 2.2)
    push(trail, -side * 4 * strength, TRAIL_PULL, 4)
    push(twist, side * 2.2 * strength, TWIST_PULL, 2.2)
    dent.v = 5 * strength
    tip.v += side * 5 * strength
    if (burstAt) return drop(1, 0)
    hits++
    lid.v += 5 * strength
    if (hits < 3) return drop(hits === 1 ? 1 : 2, 60)
    burstAt = host.now()
    host.hit('paper', 3.5)
    host.payoff()
    throwIt(party, apply(onHead(onBag()), [0, 0, 0]))
    drop(sweets.length - LATE - next, 34)
  }
  /** Which way the bag is from a finger, and whether the finger is on it. */
  const reach = (x: number, y: number) => {
    const top = stage.toCanvas(apply(onBag(), [0, 0, SHOULDER]))
    const foot = stage.toCanvas(apply(onBag(), [0, 0, FOOT]))
    const t = clamp((y - top[1]) / (foot[1] - top[1]))
    const off = x - mix(top[0], foot[0], t)
    // Where it hangs at rest counts too: a second punch doesn't wait for it to swing back
    const from = Math.min(Math.abs(off), Math.abs(x - stage.toCanvas([0, 0, 1])[0]))
    const near = from < R * stage.pointsPerMetre + 44
    return { side: off > 0 ? -1 : 1, on: near && y > top[1] - 40 && y < foot[1] + 40 }
  }
  let grabbed = 1

  /** Where it is now, or null while it is in the bag. */
  const placeOf = (s: Sweet, i: number, into: () => Mat4, now: number): Mat4 | null => {
    if (!s.leftAt || now < s.leftAt) return null
    const t = (now - s.leftAt) / 1000
    if (backSince) {
      const k = ease(((now - backSince) / 1000 - i * 0.014) * 2.3)
      if (k >= 1) return null
      const p = lerp(s.land, apply(into(), [0, 0, 0]), k)
      p[2] += host.calm ? 0 : Math.sin(PI * k) * 0.12
      return chain(translate(...p), s.turn, rotateY(host.calm ? 0 : k * PI * 2 * s.turns))
    }
    if (host.calm) return chain(translate(...s.land), s.turn)
    if (t < s.flight) {
      const p = add(s.from, add(mul(s.v, t), [0, 0, (-G * t * t) / 2]))
      return chain(translate(...p), s.turn, rotateY((1 - t / s.flight) * PI * 2 * s.turns))
    }
    const hop = clamp((t - s.flight) / 0.2)
    return chain(translate(...add(s.land, [0, 0, Math.sin(PI * hop) * 0.035])), s.turn)
  }

  return {
    camera: { yaw: -0.24, pitch: 0.2, middle: [0, 0, 0.9] as Vec3, width: 1.5, height: 1.96 },
    down(x: number, y: number) {
      hand.down(x, y)
      const { side, on } = reach(x, y)
      if (!on) return
      grabbed = side
      held = { x, from: swing.x, to: swing.x }
    },
    move(x: number, y: number) {
      hand.move(x, y)
      if (!held || hand.tap) return
      const far = (x - held.x) / stage.pointsPerMetre / 0.95
      held.to = clamp(held.from + far, -0.46, 0.46)
    },
    up() {
      if (!held) return
      const pulled = held.to
      held = null
      if (hand.tap) return hit(grabbed, 1)
      // Pulled back and let go, it hits the air on the other side just as hard
      if (Math.abs(pulled) > 0.24) hit(-Math.sign(pulled), 0.8)
    },
    step(dt: number, now: number) {
      const n = Math.ceil(dt / 0.009)
      const h = dt / n
      for (let i = 0; i < n; i++) {
        const pulling = held && !hand.tap
        springTo(
          swing,
          pulling ? held!.to : 0,
          pulling ? 260 : PULL,
          pulling ? 26 : host.calm ? 9 : 1.15,
          h
        )
        springTo(trail, clamp(-swing.v * 0.055, -0.3, 0.3), TRAIL_PULL, host.calm ? 22 : 7, h)
        springTo(twist, 0, TWIST_PULL, host.calm ? 8 : 1.6, h)
        springTo(dent, 0, 420, 19, h)
        springTo(tip, 0, 150, host.calm ? 24 : 7, h)
        springTo(
          lid,
          burstAt && !backSince ? 1.75 - swing.x * 0.5 : 0,
          burstAt ? 90 : 160,
          host.calm ? 22 : 7.5,
          h
        )
        if (lid.x < 0) {
          lid.x = 0
          lid.v = Math.abs(lid.v) * 0.3
        }
      }
      if (held) touchedAt = now
      const over = burstAt ? now - burstAt > 7000 : hits > 0
      if (over && !backSince && now - touchedAt > (burstAt ? 5000 : 9000)) backSince = now
      if (backSince && now - backSince > 1250) {
        if (burstAt) host.rest()
        for (const s of sweets) s.leftAt = 0
        backSince = burstAt = hits = next = party.leftAt = 0
        lid.v = host.calm ? 0 : -1
        if (!host.calm) tip.v = 1.4
      }
    },
    draw(now: number) {
      floor()
      stage.draw(Beam)
      const k = dent.x
      const m = chain(onBag(), scale(1 - k * 0.35, 1, 1 + k * 0.08))
      stage.draw(Bag, m)
      stage.draw(Tissue, m)
      const open = chain(m, translate(0, R - 0.04, FOOT), rotateX(-lid.x))
      stage.draw(Lid, open)
      const into = () => chain(m, translate(0, 0, FOOT))
      sweets.forEach((s, i) => {
        const at = placeOf(s, i, into, now)
        if (at) stage.draw(s.mesh, at, { edge: 1.4 })
      })
      const worn = onHead(m)
      stage.draw(Hat, (burstAt && placeOf(party, 40, () => worn, now)) || worn)
    },
  }
}
