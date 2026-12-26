import { CREAM, EMBER, INK, NAVY, STEEL, WOOD } from '../colors'
import { spreadDirections } from '../curves'
import { fingerTrack, spring, springTo, STAY } from '../motion'
import { floorLine, limb, mark, skin } from '../parts'
import { movingShape, Shape, type Color, type Mesh } from '../shape'
import {
  PI,
  apply,
  chain,
  clamp,
  ease,
  identity,
  mix,
  mul,
  rotateX,
  rotateY,
  rotateZ,
  translate,
  type Vec3,
} from '../space'
import type { Stage } from '../stage'
import type { Toy, ToyHost } from '../toy'

/** The stick hangs from a peg at its top; its hook holds the roll, this high off the floor. */
const PEG: Vec3 = [0, 0, 1.8]
const ROLL: Vec3 = [-0.185, 0, 0.715]
const HALF_WIDTH = 0.115
const FULL = 0.185
const CORE = 0.075

/** Metres of paper on the roll, and how much hangs down to begin with. */
const PAPER = 3.8
const HANGING = 0.36
/** One sheet, from one tear line to the next. */
const SHEET = 0.19
/** On the floor the paper folds back and forth: this long, this much higher each time. */
const FOLD = 0.24
const FOLD_RISE = 0.022
/** The paper comes this much further than the finger goes. */
const PULL = 1.7

const PAPER_COLOR: Color = [0.97, 0.94, 0.88]
const PAPER_SHADE = mul(PAPER_COLOR, 0.8)

function hockeyStick() {
  const stick = limb(
    new Shape(),
    [
      [0, 0, 1.78],
      [0, 0, 1.4],
      [0, 0, 1.04],
      [0, 0, 0.88],
      [-0.055, 0, 0.765],
      [-0.18, 0, 0.71],
      [-0.31, 0, 0.74],
      [-0.375, 0, 0.83],
    ],
    [0.036, 0.036, 0.038, 0.044, 0.05, 0.052, 0.052, 0.044],
    NAVY,
    20
  )
  const band = (low: number, high: number, color: Color) =>
    stick.lathe(
      [
        [0.0395, low],
        [0.0395, high],
      ],
      color,
      identity(),
      24
    )
  band(1.4, 1.74, INK)
  band(1.355, 1.398, EMBER)
  band(1.25, 1.3, CREAM)
  band(1.175, 1.225, EMBER)
  band(1.1, 1.15, CREAM)
  return stick
}

/** The roll on its side, `radius` thick, with the turns of paper showing on its ends. */
function paperRoll(radius: number) {
  const onSide = rotateY(PI / 2)
  const roll = new Shape().lathe(
    [
      [CORE, -HALF_WIDTH],
      [radius, -HALF_WIDTH],
      [radius, HALF_WIDTH],
      [CORE, HALF_WIDTH],
    ],
    PAPER_COLOR,
    onSide,
    44
  )
  const turns = Math.floor((radius - CORE) / 0.028)
  for (let turn = 0; turn < turns; turn++) {
    const from = CORE + 0.018 + turn * 0.028
    for (const end of [-1, 1]) {
      const arc = Array.from({ length: 22 }, (_, i): Vec3 => {
        const angle = (i / 21) * PI * 1.5 + turn * 2.1
        return [end * HALF_WIDTH, Math.cos(angle) * from, Math.sin(angle) * from]
      })
      roll.tube(arc, 0.0028, PAPER_SHADE, false, 5)
    }
  }
  return roll
}

function cardboardCore() {
  const wide = HALF_WIDTH + 0.006
  return new Shape().lathe(
    [
      [CORE - 0.008, wide],
      [CORE - 0.008, -wide],
      [CORE, -wide],
      [CORE, wide],
      [CORE - 0.008, wide],
    ],
    WOOD,
    rotateY(PI / 2),
    36
  )
}

/**
 * The paper from the roll to its loose end, seen from the side as [y, z]. What doesn't fit
 * between `top` and the floor lies in folds, the oldest at the bottom.
 */
function paperPath(length: number, top: [number, number]): [number, number][] {
  const near = top[0] - 0.02
  const foldAt = (metres: number): [number, number] => {
    const fold = Math.floor(metres / FOLD)
    const t = metres / FOLD - fold
    const across = fold % 2 ? 1 - t : t
    // Each fold bows up in the middle, so the pile looks soft
    return [near - 0.27 + across * FOLD, 0.008 + (fold + t) * FOLD_RISE + Math.sin(t * PI) * 0.012]
  }
  // How much lies down depends on how high the pile is, so settle on it in a few goes
  let lying = 0
  for (let i = 0; i < 6; i++)
    lying = Math.max(0, length - (top[1] - (lying ? foldAt(lying)[1] : 0)))
  const path: [number, number][] = []
  const points = Math.ceil((lying / FOLD) * 6)
  for (let i = 0; i < points; i++) path.push(foldAt((i / points) * lying))
  const [y, z] = lying ? foldAt(lying) : [near - 0.015, top[1] - length]
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    path.push([mix(y, top[0], lying ? 1 - (1 - t) ** 3 : ease(t)), mix(z, top[1], t)])
  }
  return path
}

/** Field hockey: the stick hangs in the bathroom, holding the toilet paper. Pull until it runs out. */
export function fieldHockey(stage: Stage, host: ToyHost): Toy {
  const stickMesh = hockeyStick().mesh()
  const coreMesh = cardboardCore().mesh()
  const pegMesh = new Shape()
    .lathe(
      [
        [0.001, 0],
        [0.05, 0],
        [0.05, 0.015],
        [0.02, 0.025],
        [0.02, 0.1],
        [0.032, 0.105],
        [0.032, 0.125],
        [0.001, 0.13],
      ],
      STEEL,
      chain(translate(PEG[0], 0.06, PEG[2] + 0.06), rotateX(PI / 2)),
      24
    )
    .mesh()
  const strapMesh = new Shape()
    .tube(
      Array.from({ length: 20 }, (_, i): Vec3 => {
        const angle = (i / 20) * PI * 2
        return [Math.sin(angle) * 0.032, 0, PEG[2] + 0.02 - Math.cos(angle) * 0.062]
      }),
      0.009,
      EMBER,
      true,
      8
    )
    .mesh()
  const ballMesh = new Shape().ball(0.085, CREAM).mesh()
  const dimples = new Shape()
  for (const direction of spreadDirections(90))
    mark(dimples, direction, 0.0855, 0.085, mul(CREAM, 0.72), 8)
  const dimplesMesh = dimples.mesh()
  const floor = floorLine(stage, 0.72)

  const finger = fingerTrack(host)
  /** The stick swings on its peg when the paper is pulled. */
  const swing = spring()
  const ballHop = spring()
  let roll: Mesh | undefined
  let rollRadius = 0
  let paper: Mesh | undefined
  let drawnFor = ''
  let tears: Mesh | undefined

  let pulled = HANGING
  let speed = 0
  let turned = 0
  let held = false
  let lastY = 0
  /** When the paper ran out, how far its end has dropped since, and whether it is winding back on. */
  let outSince = 0
  let dropped = 0
  let winding = false
  /** Metres since the paper last rustled. */
  let sinceRustle = 0

  const radius = () =>
    Math.sqrt(CORE ** 2 + (FULL ** 2 - CORE ** 2) * clamp(1 - (pulled - HANGING) / PAPER))
  const pullOut = (metres: number) => {
    if (outSince || winding) return
    const more = Math.min(metres, PAPER + HANGING - pulled)
    pulled += more
    turned += more / radius()
    sinceRustle += more
    if (sinceRustle > 0.09) {
      sinceRustle = 0
      host.hit('paper', 0.8 + Math.max(speed, more * 60) * 0.35)
    }
    if (pulled < PAPER + HANGING - 0.001) return
    outSince = host.now()
    host.hit('wood', 2.4, 0.7)
    ballHop.v += host.calm ? 0 : 2.2
    host.payoff()
  }

  const buildPaper = () => {
    const z = ROLL[2] - dropped
    const key = `${pulled.toFixed(3)} ${z.toFixed(3)}`
    if (key === drawnFor) return
    drawnFor = key
    const path = paperPath(pulled, [ROLL[1] - radius() - 0.004, z])
    // Where the folds lie a little skew
    const skew = (i: number) =>
      Math.sin(Math.floor(i / 6) * 2.4) * 0.016 * clamp((path.length - 12 - i) / 6)
    const strip = skin(
      movingShape(),
      1,
      path.length - 1,
      (u, v) => {
        const i = Math.round(v * (path.length - 1))
        return [ROLL[0] + (u - 0.5) * 2 * HALF_WIDTH * 0.97 + skew(i), path[i][0], path[i][1]]
      },
      PAPER_COLOR,
      { thin: 0.003 }
    )
    paper = strip.mesh(paper)

    // Tear lines on the part that hangs. They come down with the paper.
    const lines = new Shape()
    const [, foot] = path[path.length - 11]
    for (let down = pulled % SHEET; z - down > foot + 0.02; down += SHEET) {
      const t = (z - down - foot) / (z - foot)
      const [y0, y1] = [path[path.length - 11][0], path[path.length - 1][0]]
      const y = mix(y0, y1, foot > 0.05 && pulled < 0.7 ? ease(t) : 1 - (1 - t) ** 3)
      for (let dash = 0; dash < 7; dash++)
        lines.box(
          [ROLL[0] + ((dash - 3) / 3.4) * HALF_WIDTH, y - 0.006, z - down],
          [0.01, 0.002, 0.003],
          PAPER_SHADE
        )
    }
    tears = lines.mesh(tears)
  }

  return {
    camera: { yaw: -0.48, pitch: 0.2, middle: [-0.06, 0, 0.95], width: 1.25, height: 2.08 },
    down(x, y) {
      finger.down(x, y)
      held = true
      lastY = y
      speed = 0
    },
    move(x, y) {
      finger.move(x, y)
      if (!held) return
      const metres = ((y - lastY) / stage.pointsPerMetre) * PULL
      lastY = y
      if (metres <= 0) return
      pullOut(metres)
      speed = Math.min(9, Math.max(speed, metres * 60))
      swing.v += metres * 0.5
    },
    up() {
      held = false
      if (finger.tap) {
        speed += 2.6
        swing.v += 0.5
      }
    },
    step(dt, now) {
      springTo(swing, 0, 60, 4, dt)
      springTo(ballHop, 0, 160, 6, dt)
      // A flick keeps the roll turning
      if (!held && speed > 0) pullOut(speed * dt)
      speed = Math.max(0, speed - (host.calm ? 5 : 2 + speed * 1.1) * dt)
      if (outSince && !winding) {
        // The end leaves the tube and drops onto the pile
        const since = (now - outSince) / 1000
        const was = dropped
        dropped = Math.min(ROLL[2] - 0.3, 3.2 * since * since)
        if (was < dropped && dropped === ROLL[2] - 0.3) host.hit('cloth', 2.2)
        turned += dt * 9 * Math.max(0, 1 - since)
        if (now - outSince > STAY && !held) winding = true
      }
      if (winding) {
        dropped = Math.max(0, dropped - dt * 2.5)
        if (dropped > 0) return
        const back = Math.min(dt * 4.5, pulled - HANGING)
        pulled -= back
        turned -= back / radius()
        if (pulled - HANGING > 0.001) return
        pulled = HANGING
        winding = false
        outSince = 0
        speed = 0
        host.rest()
      }
    },
    draw() {
      floor()
      const hop = Math.max(0, ballHop.x)
      const ball = translate(0.36, -0.2, 0.085 + hop)
      stage.draw(ballMesh, ball)
      stage.draw(dimplesMesh, ball, { edge: 0 })
      stage.draw(pegMesh)
      const hang = chain(translate(...PEG), rotateY(swing.x * 0.12), translate(-PEG[0], 0, -PEG[2]))
      stage.draw(strapMesh, hang)
      stage.draw(stickMesh, hang)

      const size = radius()
      if (!roll || Math.abs(size - rollRadius) > 0.0015) {
        rollRadius = size
        roll = paperRoll(size).mesh(roll)
      }
      const turning = chain(hang, translate(...ROLL), rotateX(turned))
      stage.draw(coreMesh, turning)
      if (size > CORE + 0.004) stage.draw(roll, turning)
      buildPaper()
      // The paper follows the roll sideways, less the lower it is
      const across = apply(hang, ROLL)[0] - ROLL[0]
      const follow = chain(translate(across, 0, 0), rotateZ(0))
      if (paper) stage.draw(paper, follow, { edge: 1.3 })
      if (tears) stage.draw(tears, follow, { edge: 0 })
    },
  }
}
