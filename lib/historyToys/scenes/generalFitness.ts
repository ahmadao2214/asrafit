import { base64ToBytes } from '../../exerciseFigure/motion'
import { Cloth, type Deck, type Rod } from '../cloth'
import { BLUE, CREAM, EMBER, INK, IRON, NAVY, STEEL } from '../colors'
import { LAUNDRY_AT_REST } from '../laundryAtRest'
import { floorLine } from '../parts'
import { Shape } from '../shape'
import { add, chain, clamp, identity, rotateY, translate, type Vec3 } from '../space'
import type { Stage } from '../stage'
import type { Toy, ToyHost } from '../toy'

/** How far the side rails are from the middle. */
const RAIL = 0.37
/** What the laundry hangs on and falls against. */
const RODS: Rod[] = [
  { from: [-0.12, -RAIL, 0.98], to: [0.62, -RAIL, 1.05], radius: 0.03 },
  { from: [-0.12, RAIL, 0.98], to: [0.62, RAIL, 1.05], radius: 0.03 },
  { from: [0.62, -RAIL, 1.05], to: [0.62, RAIL, 1.05], radius: 0.03 },
  { from: [0.7, -0.27, 1.3], to: [0.7, 0.27, 1.3], radius: 0.075 },
  { from: [0.62, -RAIL, 1.05], to: [0.72, -RAIL, 0.2], radius: 0.04 },
  { from: [0.62, RAIL, 1.05], to: [0.72, RAIL, 0.2], radius: 0.04 },
]
const DECK: Deck = { minX: -0.92, maxX: 0.62, halfWidth: 0.36, height: 0.215 }

/** Belt speed, metres a second, and the time it runs once the laundry is off. */
const BELT_SPEED = 0.9
const RUN_MS = 5200
/** The laundry comes back this long after the start, one piece after another. */
const BACK_MS = 6800
const BETWEEN_PIECES_MS = 420
/** Between two ribs on the belt. */
const RIB_GAP = 0.14
/** A finger this near a piece of laundry takes it, in points. */
const REACH = 46

/** Tests and the baking script settle the same laundry. */
export function makeLaundry() {
  const towel = new Cloth(
    {
      across: 11,
      down: 25,
      cell: 0.034,
      has: () => true,
      color: (_, v) => (Math.abs(v - 0.1) < 0.035 || Math.abs(v - 0.9) < 0.035 ? CREAM : EMBER),
      hangs: (x, y) => [0.16 + x, -RAIL + y * 0.94, 1.056 - Math.abs(y) * 0.3],
      pinned: (_, v) => Math.abs(v - 0.5) < 0.03,
    },
    RODS,
    DECK
  )
  const inShirt = (u: number, v: number) => {
    const body = u > 0.24 && u < 0.76
    const neck = v < 0.09 && Math.abs(u - 0.5) < 0.12
    const sleeves = v < 0.3
    return (body && !neck) || sleeves
  }
  const shirt = new Cloth(
    {
      across: 20,
      down: 21,
      cell: 0.034,
      has: inShirt,
      color: (u, v) => (v < 0.1 && Math.abs(u - 0.5) < 0.2 ? BLUE : CREAM),
      hangs: (x, y) => [0.55 - (y + 0.36) * 0.06, x, 1.44 - (y + 0.357)],
      pinned: (u, v) => v < 0.03 && Math.abs(Math.abs(u - 0.5) - 0.17) < 0.09,
    },
    RODS,
    DECK
  )
  const shorts = new Cloth(
    {
      across: 14,
      down: 15,
      cell: 0.036,
      has: (u, v) => v < 0.55 || Math.abs(u - 0.5) > 0.08,
      color: (_, v) => (v < 0.09 ? INK : BLUE),
      hangs: (x, y) => [0.15 + x, RAIL - 0.05, 1.03 - (y + 0.27)],
      pinned: (_, v) => v < 0.03,
    },
    RODS,
    DECK
  )
  return { towel, shirt, shorts }
}

/** Tenths of a millimetre, two bytes a number: settling three cloths takes a phone seconds. */
const readAtRest = (base64: string) => {
  const bytes = base64ToBytes(base64)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return Float32Array.from(
    { length: bytes.byteLength / 2 },
    (_, i) => view.getInt16(i * 2, true) / 10_000
  )
}

function makeTreadmill() {
  const body = new Shape()
    .box([-0.13, 0, 0.12], [0.8, 0.37, 0.055], NAVY)
    .box([0.6, 0, 0.18], [0.16, 0.37, 0.1], IRON)
    .box([-0.16, -0.335, 0.187], [0.74, 0.035, 0.014], STEEL)
    .box([-0.16, 0.335, 0.187], [0.74, 0.035, 0.014], STEEL)
    .box([-0.86, 0, 0.03], [0.05, 0.32, 0.03], IRON)
    .box([0.62, 0, 0.03], [0.06, 0.34, 0.03], IRON)
  for (const y of [-RAIL, RAIL]) {
    const post: Vec3[] = [
      [0.72, y, 0.16],
      [0.62, y, 1.05],
    ]
    const rail: Vec3[] = [
      [0.66, y, 1.06],
      [0.62, y, 1.05],
      [0.55, y, 1.043],
      [-0.04, y, 0.988],
      [-0.12, y, 0.965],
    ]
    const grip: Vec3[] = [
      [0.26, y, 1.016],
      [-0.1, y, 0.98],
    ]
    body.tube(post, 0.032, NAVY).tube(rail, 0.024, STEEL).tube(grip, 0.033, INK)
  }
  const crossbar: Vec3[] = [
    [0.62, -RAIL, 1.05],
    [0.62, RAIL, 1.05],
  ]
  body.tube(crossbar, 0.026, NAVY)
  const console = chain(translate(0.68, 0, 1.28), rotateY(-0.42))
  body.box([0, 0, 0], [0.045, 0.3, 0.15], NAVY, console)
  for (const y of [-0.14, 0.14]) {
    const neck: Vec3[] = [
      [0.63, y, 1.05],
      [0.68, y, 1.2],
    ]
    body.tube(neck, 0.026, NAVY)
  }
  const bars = Array.from({ length: 7 }, (_, i) => {
    const half = 0.018 * (1 + ((i * 5) % 4))
    const middle: Vec3 = [-0.058, 0.18 - i * 0.06, -0.045 + half]
    return new Shape().box(middle, [0.004, 0.02, half], EMBER, console, 0.001).mesh()
  })
  return {
    body: body.mesh(),
    belt: new Shape().box([-0.16, 0, 0.176], [0.74, 0.3, 0.022], INK, identity(), 0.004).mesh(),
    rib: new Shape()
      .box([0, 0, 0.199], [0.012, 0.3, 0.001], [0.2, 0.25, 0.34], identity(), 0.0005)
      .mesh(),
    screen: new Shape().box([-0.05, 0, 0.02], [0.006, 0.24, 0.085], CREAM, console, 0.002).mesh(),
    bars,
  }
}

/**
 * A treadmill that has only been holding laundry. Pull the towel, the shirt and the shorts off
 * and it starts up; later they hang themselves back.
 */
export function generalFitness(stage: Stage, host: ToyHost): Toy {
  const treadmill = makeTreadmill()
  const floor = floorLine(stage, 1.35, -0.1)
  const { towel, shirt, shorts } = makeLaundry()
  const laundry = [towel, shirt, shorts]
  towel.settleAs(readAtRest(LAUNDRY_AT_REST.towel))
  shirt.settleAs(readAtRest(LAUNDRY_AT_REST.shirt))
  shorts.settleAs(readAtRest(LAUNDRY_AT_REST.shorts))

  let held: { cloth: Cloth; from: Vec3; x: number; y: number } | null = null
  /** When the treadmill started, or 0. */
  let startedAt = 0
  /** When the laundry began to come back, or 0. */
  let returnedAt = 0
  let speed = 0
  /** How far the belt is between two ribs. */
  let roll = 0
  const isOff = (cloth: Cloth) => cloth.height < 0.55
  /** What hung or was held at the last step: it is heard once as it comes down. */
  const up = new Set(laundry)

  return {
    camera: { yaw: -0.62, pitch: 0.3, middle: [-0.04, 0, 0.72], width: 2.05, height: 1.95 },

    down(x, y) {
      let nearest = REACH
      for (const cloth of laundry) {
        const { index, distance } = cloth.nearest((p) => stage.distanceFrom(p, x, y))
        if (distance >= nearest) continue
        nearest = distance
        held?.cloth.letGo()
        cloth.hold(index)
        host.hit('cloth', 1)
        held = { cloth, from: cloth.pointAt(index), x, y }
      }
    },

    move(x, y) {
      if (!held) return
      const to = add(held.from, stage.drag(x - held.x, y - held.y))
      // Pulled toward the viewer too, so it clears the rail. The far piece goes the other way.
      const clear = Math.min(0.42, Math.hypot(x - held.x, y - held.y) / 260)
      held.cloth.pullTo([
        clamp(to[0] - clear * 0.25, -1.5, 1.2),
        clamp(to[1] - (held.cloth === shorts ? -clear : clear), -1.2, 1.2),
        clamp(to[2], 0.05, 1.75),
      ])
    },

    up() {
      held?.cloth.letGo()
      held = null
    },

    step(dt, now) {
      for (let half = 0; half < 2; half++)
        for (const cloth of laundry) cloth.step(Math.min(dt, 0.022) / 2, speed)

      for (const cloth of laundry) {
        if (cloth === held?.cloth || !isOff(cloth)) up.add(cloth)
        else if (up.delete(cloth)) host.hit('cloth', 2.6, 1.5)
      }
      const allOff = laundry.every((cloth) => cloth !== held?.cloth && isOff(cloth))
      if (allOff && !startedAt && !returnedAt) {
        startedAt = now
        host.payoff()
      }
      const running = startedAt > 0 && now - startedAt < RUN_MS
      const goal = running && !host.calm ? BELT_SPEED : 0
      speed += (goal - speed) * Math.min(1, dt * (running ? 1.6 : 2.4))
      roll += speed * dt
      if (roll >= RIB_GAP) {
        roll %= RIB_GAP
        host.hit('soft', speed * 0.7, 0.7)
      }

      if (startedAt && now - startedAt > BACK_MS && !held) {
        startedAt = 0
        returnedAt = now
        host.rest()
      }
      if (!returnedAt) return
      const since = now - returnedAt
      laundry.forEach((cloth, i) => {
        const turn = i * BETWEEN_PIECES_MS
        const hungAlready = cloth.age <= (since - turn) / 1000 + 0.05
        if (since > turn && !hungAlready && isOff(cloth)) cloth.hang()
      })
      if (since > 2600) returnedAt = 0
    },

    draw(now) {
      floor()
      stage.draw(treadmill.body)
      stage.draw(treadmill.belt)
      for (let x = 0.56 - roll; x > -0.89; x -= RIB_GAP)
        if (x < 0.57) stage.draw(treadmill.rib, translate(x, 0, 0), { edge: 0 })
      const lit = startedAt > 0 && (host.calm || speed > 0.08)
      stage.draw(treadmill.screen, identity(), {
        flat: lit ? [0.16, 0.1, 0.08] : [0.06, 0.075, 0.11],
        edge: 0,
      })
      treadmill.bars.forEach((bar, i) => {
        const beat = Math.sin((host.calm ? 0 : now / 170) + i * 1.7)
        if (lit && beat > -0.75) stage.draw(bar, identity(), { flat: EMBER, edge: 0 })
      })
      for (const cloth of laundry) stage.draw(cloth.drape())
    },
  }
}
