import { CREAM, EMBER, INK } from '../colors'
import { smoothCurve } from '../curves'
import { fingerTrack, spring, springTo, STAY } from '../motion'
import { floorLine, skin } from '../parts'
import { LACES, runningShoe } from '../runningShoe'
import { outlineByNormals, Shape, type Mesh } from '../shape'
import {
  PI,
  add,
  apply,
  chain,
  clamp,
  ease,
  identity,
  lengthOf,
  lerp,
  mix,
  mul,
  rotateX,
  rotateY,
  rotateZ,
  sub,
  translate,
  type Mat4,
  type Vec3,
} from '../space'
import type { Stage } from '../stage'
import type { Toy, ToyHost } from '../toy'

/** Half the box's length and depth, and its height. */
const BOX = { x: 0.43, y: 0.225, z: 0.25 }
const WALL = 0.012
/** Where each shoe lies on its tissue in the box, and where it stands once it is out. */
const PACKED: Vec3[] = [
  [-0.01, -0.1, 0.13],
  [0.01, 0.1, 0.15],
]
const UNPACKED: Vec3[] = [
  [-0.17, -0.62, 0],
  [0.13, -0.37, 0],
]
/** Which way each points: heel to toe in the box, side by side out of it. */
const PACKED_TURN = [0, PI]
const UNPACKED_TURN = [0.12, 0.12]
/** A shoe is out once it has been lifted this far. */
const OUT = 0.3
/** The laces are tied together, so the second shoe follows the first at this distance. */
const LACE = 0.62
/** How long the shoes take to hop back in, in milliseconds. */
const PACKING = 950

function openBox() {
  const { x, y, z } = BOX
  return new Shape()
    .box([0, 0, WALL], [x, y, WALL], EMBER)
    .box([0, y, z / 2], [x, WALL, z / 2], EMBER)
    .box([0, -y, z / 2], [x, WALL, z / 2], EMBER)
    .box([x, 0, z / 2], [WALL, y, z / 2], EMBER)
    .box([-x, 0, z / 2], [WALL, y, z / 2], EMBER)
}

/** The size sticker on the front of the box. */
function sticker() {
  const front = -BOX.y - WALL - 0.003
  const label = new Shape().box([-0.27, front, 0.1], [0.085, 0.003, 0.055], CREAM)
  for (const [x, half] of [
    [-0.335, 0.008],
    [-0.312, 0.004],
    [-0.295, 0.009],
    [-0.272, 0.004],
    [-0.255, 0.007],
    [-0.234, 0.004],
    [-0.215, 0.009],
  ])
    label.box([x, front - 0.004, 0.1], [half, 0.002, 0.032], INK)
  return label
}

function lid() {
  const x = BOX.x + 0.02
  const y = BOX.y + 0.02
  const deep = 0.04
  return new Shape()
    .box([0, 0, 0], [x, y, WALL], EMBER)
    .box([0, y, -deep], [x, WALL, deep], EMBER)
    .box([0, -y, -deep], [x, WALL, deep], EMBER)
    .box([x, 0, -deep], [WALL, y, deep], EMBER)
    .box([-x, 0, -deep], [WALL, y, deep], EMBER)
}

/** A crumpled sheet of tissue, hinged along its foot: `wide` across, `tall` up, leaning toward -y. */
function tissue(wide: number, tall: number, lean: number, seed: number) {
  const zigzag = (u: number) => Math.abs(((u * 4.5 + seed) % 1) * 2 - 1)
  return skin(
    new Shape(),
    26,
    8,
    (u, v) => {
      const height = v * tall * (0.74 + 0.26 * zigzag(u))
      const crumple =
        0.02 * Math.sin(u * 23 + seed * 5) * Math.sin(v * 5 + u * 9) * v + 0.012 * zigzag(u * 1.7)
      return [(u - 0.5) * wide * (1 + 0.1 * v), -lean * v * v + crumple, height]
    },
    [0.98, 0.95, 0.9],
    { thin: 0.003 }
  )
}

/** Running: new shoes, still in their box, laces tied together. Lift one and the other comes too. */
export function running(stage: Stage, host: ToyHost): Toy {
  const boxMesh = openBox().mesh()
  const stickerMesh = sticker().mesh()
  const lidMesh = lid().mesh()
  const shoeMesh = runningShoe().mesh()
  const floor = floorLine(stage, 0.95)
  // Each sheet stands on an edge of the box: where, which way it faces, and how much it flaps
  const sheets = [
    { mesh: tissue(0.74, 0.27, -0.05, 0.3).mesh(), at: [0, 0.2, 0.17], turn: 0, flap: -0.5 },
    { mesh: tissue(0.34, 0.2, 0.05, 0.8).mesh(), at: [-0.4, 0, 0.17], turn: -PI / 2, flap: 0.8 },
    { mesh: tissue(0.34, 0.2, 0.05, 1.4).mesh(), at: [0.4, 0, 0.17], turn: PI / 2, flap: 0.8 },
    { mesh: tissue(0.62, 0.15, 0.14, 2.1).mesh(), at: [0.08, -0.2, 0.2], turn: 0, flap: 1 },
  ]
  const lidStands = chain(translate(0.34, 0.42, 0.24), rotateZ(-0.12), rotateX(-1.32))

  const finger = fingerTrack(host)
  let shoes = PACKED.map((at) => ({ at, speed: [0, 0, 0] as Vec3, out: 0 }))
  const rustle = spring()
  let laces: Mesh | undefined
  let held: number | null = null
  let grabbedAt: Vec3 = [0, 0, 0]
  let goal: Vec3 = [0, 0, 0]
  let hopped = false
  /** When the shoes came out, and when they set off back in. */
  let outSince = 0
  let packingSince = 0

  const comeOut = () => {
    outSince = host.now()
    rustle.v += 7
    host.hit('paper', 3.4)
    shoes.forEach((shoe, i) => {
      if (i !== held) shoe.speed = [0, 0, 2.9 + i * 0.25]
    })
    host.payoff()
  }

  const place = (i: number): Mat4 =>
    chain(
      translate(...shoes[i].at),
      rotateZ(mix(PACKED_TURN[i], UNPACKED_TURN[i], shoes[i].out)),
      // Packed, the heel sits up on the tissue so the shoe looks out of the box
      rotateY(mix(0.16, 0, shoes[i].out))
    )

  /** Two shoes on one lace: past its length, the free one is pulled along. */
  const pullLace = () => {
    if (held === null) return
    const lead = shoes[held]
    const other = shoes[1 - held]
    const apart = sub(lead.at, other.at)
    const length = lengthOf(apart)
    if (length > LACE) other.at = add(other.at, mul(apart, (length - LACE) / length))
  }

  const fall = (i: number, seconds: number) => {
    const shoe = shoes[i]
    const home = outSince ? UNPACKED[i] : PACKED[i]
    shoe.speed[2] -= 7 * seconds
    const settle = Math.min(1, seconds * 5)
    let z = shoe.at[2] + shoe.speed[2] * seconds
    if (z < home[2]) {
      z = home[2]
      // Out of the box, its sole on the floor. In it, only the tissue
      if (outSince) host.hit('ball', -shoe.speed[2] * 1.2, 1.4)
      else host.hit('paper', -shoe.speed[2])
      shoe.speed[2] = shoe.speed[2] < -0.7 ? shoe.speed[2] * -0.28 : 0
    }
    shoe.at = [mix(shoe.at[0], home[0], settle), mix(shoe.at[1], home[1], settle), z]
  }

  const pack = (now: number) => {
    const t = clamp((now - packingSince) / PACKING)
    shoes.forEach((shoe, i) => {
      shoe.at = lerp(UNPACKED[i], PACKED[i], ease(t))
      shoe.at[2] += Math.sin(PI * t) * 0.5
      shoe.out = 1 - ease(t)
    })
    if (t < 1) return
    packingSince = 0
    outSince = 0
    hopped = false
    rustle.v += 4
    shoes = PACKED.map((at) => ({ at, speed: [0, 0, 0], out: 0 }))
    host.rest()
  }

  const drawLaces = () => {
    const [a, b] = [0, 1].map((i) => apply(place(i), LACES))
    const middle = lerp(a, b, 0.5)
    const slack = clamp(LACE - lengthOf(sub(a, b)), 0, 0.3)
    const knot: Vec3 = [
      middle[0],
      middle[1] - slack * 0.3,
      Math.max(0.03, middle[2] + mix(0.03, -slack * 0.5, shoes[0].out)),
    ]
    const cord = new Shape()
    cord.tube(
      smoothCurve([a, lerp(a, knot, 0.6), knot, lerp(b, knot, 0.6), b], 6),
      0.0095,
      CREAM,
      false,
      8
    )
    // The bow
    for (const side of [-1, 1]) {
      const loop: Vec3[] = [
        knot,
        add(knot, [side * 0.06, -0.01, 0.045]),
        add(knot, [side * 0.105, -0.02, 0.012]),
        add(knot, [side * 0.055, -0.02, -0.015]),
        knot,
      ]
      cord.tube(smoothCurve(loop, 5), 0.0095, CREAM, false, 8)
    }
    laces = outlineByNormals(cord).mesh(laces)
    stage.draw(laces, identity(), { edge: 1.3 })
  }

  return {
    camera: { yaw: -0.3, pitch: 0.42, middle: [0.03, -0.06, 0.27], width: 1.36, height: 1.3 },
    down(x, y) {
      finger.down(x, y)
      if (packingSince) return
      const near = [0, 1].map((i) =>
        stage.distanceFrom(add(shoes[i].at, [0, 0, outSince ? 0.12 : 0.22]), x, y)
      )
      const nearest = near[0] <= near[1] ? 0 : 1
      if (near[nearest] > 130) return
      held = nearest
      grabbedAt = shoes[held].at
      goal = grabbedAt
      rustle.v += 1.5
      host.hit('paper', outSince ? 0.5 : 1.4)
    },
    move(x, y) {
      const [dx, dy] = finger.move(x, y)
      if (held === null) return
      const to = add(grabbedAt, stage.drag(dx, dy))
      const floorHere = outSince ? 0 : PACKED[held][2]
      goal = [clamp(to[0], -0.5, 0.5), grabbedAt[1], clamp(to[2], floorHere, 0.8)]
      // Until it clears the box it can only go up
      if (!outSince) goal[0] = mix(PACKED[held][0], goal[0], clamp((goal[2] - floorHere) / OUT))
    },
    up() {
      if (held === null) return
      const shoe = shoes[held]
      held = null
      if (!finger.tap) return
      if (outSince || !hopped) {
        shoe.speed = [0, 0, 1.5]
        rustle.v += 4
        if (!outSince) host.hit('paper', 2.2)
        hopped = true
      } else comeOut()
    },
    step(dt, now) {
      springTo(rustle, 0, 130, 7, dt)
      if (packingSince) return pack(now)
      const seconds = dt / 2
      for (let half = 0; half < 2; half++) {
        for (const i of [0, 1]) {
          if (i === held) shoes[i].at = lerp(shoes[i].at, goal, Math.min(1, seconds * 22))
          else fall(i, seconds)
          shoes[i].out += ((outSince ? 1 : 0) - shoes[i].out) * Math.min(1, seconds * 6)
        }
        pullLace()
      }
      if (held !== null) {
        rustle.v += (goal[2] - shoes[held].at[2]) * dt * 60
        if (!outSince && shoes[held].at[2] - PACKED[held][2] > OUT) comeOut()
        if (outSince) outSince = now
      } else if (outSince && now - outSince > STAY) packingSince = now
    },
    draw() {
      floor()
      stage.draw(lidMesh, lidStands)
      stage.draw(boxMesh)
      stage.draw(stickerMesh, identity(), { edge: 0 })
      for (const { mesh, at, turn, flap } of sheets)
        stage.draw(
          mesh,
          chain(
            translate(at[0], at[1], at[2]),
            rotateZ(turn),
            rotateX(clamp(rustle.x * flap, -0.35, 0.35))
          ),
          { edge: 1.2 }
        )
      stage.draw(shoeMesh, place(1))
      stage.draw(shoeMesh, place(0))
      drawLaces()
    },
  }
}
