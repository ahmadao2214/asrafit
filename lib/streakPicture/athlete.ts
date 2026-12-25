/** The nine sports with no ball: the app's athlete, the ground they are on and the fire behind them. */
import { TAU, clamp, lerp, rgba, smooth, type Pen, type Point } from '../boardInk'
import { seeded } from '../finish/shapes'
import {
  drawAsh,
  drawFire,
  drawFlint,
  drawFloor,
  drawMarks,
  type Burn,
  type Circle,
  type PictureBox,
  type Strike,
} from './fire'
import type { MoveFigure, MoveView, Pose, PoseName, Stand } from './figure'
import { drawSmoke, strokeInk, type StreakColors } from './ink'
import type { StreakLook } from './look'
import { MOVE_FPS, type CycleMove, type Lead, type Move, type StrikeMove } from './moves'
import { STILL, TUCK_END, type Moment } from './play'

/** Metres to points: where the picture's zero is, and points for one metre. */
interface Place {
  x: number
  y: number
  scale: number
}

export interface AthletePicture {
  /** Behind the athlete. */
  back(pen: Pen, moment: Moment): void
  /** In front of them: only the water. */
  front: ((pen: Pen, moment: Moment) => void) | null
  stand(moment: Moment): Stand
  /** Circles that hold the athlete. */
  covers(moment: Moment): readonly Circle[]
}

/** What the toy needs to know as well, all in the picture's points. */
export interface PlayedPicture extends AthletePicture {
  /** The same, with the fire in other colours. */
  back(pen: Pen, moment: Moment, colors?: StreakColors): void
  /** Points for one metre. */
  metre: number
  /** Swimming and running: metres that take them off one side and in again at the other. */
  lap: number
  /** Metres they are from their usual place, on that lap. */
  spot(moment: Moment): number
  body(moment: Moment, name: PoseName): Point
  /** The ground under the athlete. */
  under(moment: Moment): Point
  /** Where the fire gathers while they wind up, and bursts when they let go. */
  leads(moment: Moment): Point[]
}

type Figure = Pick<MoveFigure, 'pose'>

interface Setting {
  move: Move
  figure: Figure
  look: StreakLook
  box: PictureBox
  colors: StreakColors
}

/** Joints, and how far the figure reaches past each, in metres. */
const BODY: readonly (readonly [PoseName, number])[] = [
  ['pelvis', 0.2],
  ['spine_03', 0.2],
  ['head', 0.24],
  ['hand_l', 0.15],
  ['hand_r', 0.15],
  ['foot_l', 0.13],
  ['foot_r', 0.13],
  ['ball_l', 0.12],
  ['ball_r', 0.12],
]

const wrap = (value: number, by: number) => ((value % by) + by) % by

const at = ({ x, y, scale }: Place, [u, v]: Point): Point => [x + u * scale, y - v * scale]

/** The camera that puts the figure's own metres where `place` does, `shift` metres over. */
function viewOf(place: Place, box: PictureBox, shift: Point): MoveView {
  return {
    center: [
      (box.width / 2 - place.x) / place.scale - shift[0],
      (place.y - box.height / 2) / place.scale - shift[1],
    ],
    width: box.width / place.scale,
  }
}

/** What a sport holds reaches further: metres round its hands, plates or bell. */
const GEAR: Partial<Record<string, readonly (readonly [PoseName, number])[]>> = {
  double_leg_lift: [
    ['dummy_top', 0.16],
    ['dummy_foot', 0.12],
  ],
  toe_touch: [
    ['hand_l', 0.26],
    ['hand_r', 0.26],
  ],
  clean_and_jerk: [
    ['plate_l', 0.28],
    ['plate_r', 0.28],
  ],
  kettlebell_swing: [['prop', 0.2]],
}

const coversOf = (move: Move, pose: Pose, place: Place, [dx, dy]: Point) =>
  [...BODY, ...(GEAR[move.clip] ?? [])].map(([name, reach]): Circle => {
    const [x, y] = at(place, [pose[name][0] + dx, pose[name][1] + dy])
    return [x, y, reach * place.scale]
  })

/** Where each move ends, from the pose it ends in. `metre` is in points. */
function strikesOf(move: Move, pose: Pose, put: (point: Point) => Point, metre: number): Strike[] {
  const toe = pose.ball_l[0] > pose.ball_r[0] ? pose.ball_l : pose.ball_r
  if (move.kind === 'tuck') return [{ at: put([toe[0] + 0.1, toe[1]]), way: -0.7 }]
  if (move.kind === 'cycle') {
    if (move.water) {
      const hand = pose.hand_l[0] > pose.hand_r[0] ? pose.hand_l : pose.hand_r
      return [{ at: put([hand[0] + 0.12, 0.05]), way: -0.9 }]
    }
    const low = pose.ball_l[1] < pose.ball_r[1] ? pose.ball_l : pose.ball_r
    return [{ at: put([low[0] + 0.08, low[1]]), way: -0.7 }]
  }
  const [px, py] = put(pose.pelvis)
  return move.leads.map((lead) => {
    const [x, y] = put(pose[lead])
    // Behind the shoe, off the block
    if (lead === 'ground') return { at: [x - 0.24 * metre, y - 0.1 * metre], way: -2.2 }
    const gear = GEAR[move.clip]?.find(([name]) => name === lead)?.[1]
    const reach = gear ? 0.65 * gear : lead === 'foot_r' ? 0.16 : 0.08
    const way = Math.atan2(y - py, x - px)
    const far = reach * metre
    return { at: [x + Math.cos(way) * far, y + Math.sin(way) * far], way }
  })
}

/** A small picture's path starts here, in points from the left of its box. */
const SMALL_FROM = 40

/** What every athlete's picture does with its path: marks, fire, or where a fire was. */
function drawBehind(
  pen: Pen,
  { look, box, colors }: Setting,
  path: readonly Point[],
  whole: readonly Point[],
  burn: Burn,
  t: number,
  { onGround = false }: { onGround?: boolean } = {}
): void {
  if (look.fire === 'out') {
    if (box.small) return
    drawAsh(pen, whole, 7, ([x, y], k, i) => [x + k * 3.2, y + k * 3.4 * Math.sin(i * 0.4)], colors)
    const end = whole[whole.length - 1]
    drawSmoke(pen, end, Math.min(80, end[1] - 10), t, colors)
    return
  }
  // Beside the words a long tail would only make everything smaller
  const seen = box.small ? path.filter(([x]) => x > SMALL_FROM) : path
  if (look.fire === 'none') {
    const raised = seen.map(([x, y]): Point => [x, onGround ? y - 7 : y])
    if (raised.length < 3) return
    drawMarks(pen, raised, look.marks, 2.6, 8, colors)
    return
  }
  const cut = (path.length - 1) / Math.max(1, seen.length - 1)
  drawFire(pen, seen, look, { ...burn, cut }, t, box, colors)
}

/** Licks are shorter in a low picture, or they would leave it. */
const roomFor = ({ height }: PictureBox) => clamp(height / 270, 0.55, 1)

// ── One strike ──────────────────────────────────────────────────────────────

/** The sprinter's trail starts this far behind the blocks. */
const RUN_UP = [1.15, 0.92, 0.69, 0.46, 0.23]

function strikePicture(setting: Setting & { move: StrikeMove }): PlayedPicture {
  const { move, figure, look, box, colors } = setting
  const { width, height } = box
  const grounded = move.leads[0] === 'ground'
  // Out, the athlete waits where the move starts
  const out = look.fire === 'out'
  const held = figure.pose(move.last)
  const first = figure.pose(0)
  const origin = held.pelvis[0]
  const local = ([u, v]: Point): Point => [u - origin, v]

  const pathOf = (lead: Lead, until: number): Point[] => {
    const path: Point[] = []
    if (lead === 'ground') {
      const [u, v] = local(first.ground)
      for (const back of RUN_UP) path.push([u - back, v])
    }
    for (let frame = 0; frame < until; frame++) path.push(local(figure.pose(frame)[lead]))
    path.push(local(figure.pose(until)[lead]))
    return path
  }
  const whole = move.leads.map((lead) => pathOf(lead, move.last))

  const place = ((): Place => {
    const shown = (out ? [held, first] : [held]).flatMap((pose) =>
      (['head', 'hand_l', 'hand_r', 'foot_l', 'foot_r', 'pelvis'] as const).map((name) =>
        local(pose[name])
      )
    )
    for (const path of whole) shown.push(...path.slice(-Math.ceil(path.length * 0.95)))
    const across = shown.map(([u]) => u)
    const right = Math.max(...across)
    const left = Math.max(Math.min(...across) - (out ? 0.15 : 0), right - (out ? 9 : 2.7))
    const top = Math.max(...shown.map(([, v]) => v)) + 0.16
    // A kick ends higher than the joints say
    const above = move.clip === 'roundhouse' ? 82 : 58
    const scale = Math.min(
      (width - 60) / (right - left),
      (height - above) / Math.max(top, 1.7),
      112
    )
    return { x: width / 2 - ((left + right) / 2) * scale, y: height - 28, scale }
  })()

  const strikes = strikesOf(move, held, (p) => at(place, local(p)), place.scale)
  const pairs = move.leads.length > 1 ? 0.8 : 1
  const long = move.dummy === true
  const frameAt = ({ frame, playing }: Moment) => (out && !playing ? 0 : frame)
  const joint = (moment: Moment, name: PoseName) =>
    at(place, local(figure.pose(frameAt(moment))[name]))

  return {
    metre: place.scale,
    lap: 0,
    spot: () => 0,
    body: joint,
    under: (moment) => {
      const feet = (['foot_l', 'foot_r', 'ball_l', 'ball_r'] as const).map(
        (name) => joint(moment, name)[1]
      )
      return [joint(moment, 'pelvis')[0], Math.max(...feet) + 0.02 * place.scale]
    },
    leads: (moment) => move.leads.map((lead) => joint(moment, lead)),
    front: null,
    stand: (moment) => ({
      frame: frameAt(moment),
      view: viewOf(place, box, [-origin, 0]),
      clock: moment.clock,
      distance: 0,
    }),
    covers: (moment) => coversOf(move, figure.pose(frameAt(moment)), place, [-origin, 0]),
    back(pen, moment, hot = colors) {
      const { t, power } = moment
      const frame = frameAt(moment)
      const pose = figure.pose(frame)
      if (!box.small) {
        drawFloor(pen, box, colors)
        if (move.clip === 'block_start') drawBlocks(pen, first, (p) => at(place, local(p)), colors)
      }
      const clear = (['head', 'spine_03'] as const).map((name, i): Circle => {
        const [x, y] = at(place, local(pose[name]))
        return [x, y, 30 + i * 4]
      })
      pen.save()
      if (grounded) {
        pen.beginPath()
        pen.moveTo(0, 0)
        pen.lineTo(width, 0)
        pen.lineTo(width, height - 25)
        pen.lineTo(0, height - 25)
        pen.closePath()
        pen.clip()
      }
      move.leads.forEach((lead, i) => {
        const shift = grounded ? -13 : 0
        const points = pathOf(lead, frame).map((p): Point => {
          const [x, y] = at(place, p)
          return [x + shift, y]
        })
        const low = look.fire === 'low'
        drawBehind(
          pen,
          { ...setting, colors: hot },
          points,
          whole[i].map((p) => at(place, p)),
          {
            width: (low ? 9 : lerp(12, 42, look.size) * (long ? 1.3 : 1)) * pairs * power,
            reach: (low ? 15 : lerp(16, 96, look.size)) * pairs * power * roomFor(box),
            from: [long ? 0.12 : 0.72, 0],
            keepClear: clear,
          },
          t
        )
      })
      pen.restore()
      drawFlint(pen, strikes, moment.struck, look, box, colors)
    },
  }
}

/** The sprinter's starting blocks, where the feet were. */
function drawBlocks(
  pen: Pen,
  first: Pose,
  put: (point: Point) => Point,
  colors: StreakColors
): void {
  const line = (points: Point[], width: number, seed: number, alpha = 1) =>
    strokeInk(pen, points.map(put), width, seed, colors.words, colors, { alpha, taper: 3 })
  for (const [name, near] of [
    ['ball_r', false],
    ['ball_l', true],
  ] as const) {
    const u = first[name][0] - 0.02
    const alpha = near ? 1 : 0.75
    line(
      [
        [u + 0.03, 0.015],
        [u - 0.17, 0.235],
      ],
      6.5,
      near ? 4 : 9,
      alpha
    )
    line(
      [
        [u - 0.17, 0.235],
        [u - 0.2, 0.015],
      ],
      2.8,
      6,
      alpha * 0.8
    )
  }
  line(
    [
      [Math.min(first.ball_l[0], first.ball_r[0]) - 0.42, 0.03],
      [Math.max(first.ball_l[0], first.ball_r[0]) + 0.22, 0.03],
    ],
    3.6,
    12
  )
}

// ── Swimming and running ────────────────────────────────────────────────────

/** The course's hill, and the lane's rope, come round again after this many metres. */
const LAP = 5.3
const hill = (u: number) => 0.27 * (1 - Math.cos((TAU * u) / LAP))
/** Where on the hill the runner rests. */
const HILL_START = LAP * 0.27

const wave = (x: number, along: number, size: number) =>
  size * (Math.sin(((x + along) * TAU) / 42) + 0.45 * Math.sin(((x + along) * TAU) / 21 + 1.3))

function cyclePicture(setting: Setting & { move: CycleMove }): PlayedPicture {
  const { move, figure, look, box, colors } = setting
  const { width, height, small } = box
  const { water } = move
  const place: Place = water
    ? {
        scale: Math.min((width - 26) / 2.75, (height - 90) / 1.3, 118),
        x: width * 0.585,
        y: height - Math.max(56, height * 0.36),
      }
    : { scale: Math.min((height - 46) / 2.35, 112), x: width * 0.6, y: height - 34 }
  const { scale } = place
  const ink = (pen: Pen, points: Point[], thick: number, seed: number, alpha: number, taper = 4) =>
    strokeInk(pen, points, thick, seed, colors.words, colors, { alpha, taper })

  // Out of sight at one side before they come in at the other, in whole times round
  const before = place.x / scale + 0.9
  const after = (width - place.x) / scale + 0.9
  const lap = Math.ceil((before + after) / move.metres) * move.metres
  const spotOf = ({ ahead = 0 }: Moment) => wrap(ahead + before, lap) - before

  const frameAt = ({ distance }: Moment) =>
    wrap(distance / move.metres, 1) * move.seconds * MOVE_FPS
  /** The ground's height `u` metres from the athlete. */
  const ground = (u: number, distance: number) => (water ? 0 : hill(u + distance + HILL_START))

  /** How far the athlete is moved from where the motion has them. */
  const shiftAt = (moment: Moment): Point => {
    const { pelvis, ball_l, ball_r } = figure.pose(frameAt(moment))
    if (water) return [-pelvis[0], 0]
    // The hill meets whichever foot is down
    const weight = ({ 1: v }: Point) => Math.exp(-v * 24)
    const under = (ball: Point) =>
      ground(spotOf(moment) + ball[0] - pelvis[0], moment.distance - (moment.ahead ?? 0))
    const l = weight(ball_l)
    const r = weight(ball_r)
    return [-pelvis[0], (under(ball_l) * l + under(ball_r) * r) / (l + r)]
  }

  const hills = (pen: Pen, distance: number) => {
    const top = (u: number) => at(place, [0, ground(u, distance)])[1]
    // Pines a way off, at half the speed
    for (let j = -3; j < 6; j++) {
      const u = (j * LAP) / 4 - wrap(distance * 0.5, LAP / 2) + 0.35
      const x = place.x + u * scale
      if (x < -40 || x > width + 40) continue
      const tall = (0.62 + (0.26 * ((wrap(j, 2) * 7) % 3)) / 2) * scale
      const y = top(u) + 2
      ink(
        pen,
        [
          [x, y],
          [x, y - tall * 0.2],
        ],
        2.6,
        j + 20,
        0.34
      )
      for (let k = 0; k < 3; k++) {
        const base = y - tall * (0.16 + k * 0.25)
        const reach = tall * (0.25 - 0.06 * k)
        ink(
          pen,
          [
            [x - reach, base],
            [x, base - tall * 0.34],
            [x + reach, base],
          ],
          2.4,
          j * 3 + k + 30,
          0.34
        )
      }
    }
    const line: Point[] = []
    for (let x = -14; x <= width + 14; x += 9) line.push([x, top((x - place.x) / scale) + 2])
    ink(pen, line, 3, 9, 0.85, 14)
    for (let j = 0; j < 16; j++) {
      const u = wrap((j * LAP) / 16 - distance, LAP) - place.x / scale - 0.2
      const x = place.x + u * scale
      if (x < -10 || x > width + 10) continue
      const y = top(u) + 1
      const tall = 5 + 6 * seeded(j * 9 + 17)()
      for (const lean of [-1, 0, 1]) {
        ink(
          pen,
          [
            [x + lean * 2, y],
            [x + lean * 5, y - tall * (lean ? 0.7 : 1)],
          ],
          1.7,
          j * 3 + lean + 4,
          0.6,
          3
        )
      }
    }
  }

  /** The lane's rope, on the far side. */
  const rope = (pen: Pen, distance: number) => {
    const y = at(place, [0, 0.1])[1]
    const step = (LAP / 12) * scale
    const along = wrap(distance, LAP / 12) * scale
    for (let x = -along - step; x < width + 20; x += step) {
      ink(
        pen,
        [
          [x, y + wave(x, along, 1.2)],
          [x + step * 0.62, y + wave(x + 20, along, 1.2)],
        ],
        4.6,
        5,
        0.34,
        3
      )
    }
  }

  /** The ground they are on. */
  const under = (moment: Moment): Point => {
    const spot = spotOf(moment)
    return at(place, [spot, ground(spot, moment.distance - (moment.ahead ?? 0))])
  }

  const [dx, dy] = shiftAt(STILL)
  const strikes = strikesOf(move, figure.pose(0), ([u, v]) => at(place, [u + dx, v + dy]), scale)

  return {
    metre: scale,
    lap,
    spot: spotOf,
    under,
    body: (moment, name) => {
      const [u, v] = figure.pose(frameAt(moment))[name]
      const [dx, dy] = shiftAt(moment)
      return at(place, [u + dx + spotOf(moment), v + dy])
    },
    leads: (moment) => {
      const [x, y] = under(moment)
      return [[x - (water ? 0.95 : 0.25) * scale, y - 3]]
    },
    stand: (moment) => ({
      frame: frameAt(moment),
      view: viewOf(place, box, shiftAt(moment)),
      clock: moment.clock,
      distance: moment.distance,
    }),
    covers: (moment) => coversOf(move, figure.pose(frameAt(moment)), place, shiftAt(moment)),
    back(pen, moment, hot = colors) {
      const { t, power, speed, struck, ahead = 0 } = moment
      const distance = moment.distance - ahead
      if (!small) {
        if (water) rope(pen, distance)
        else hills(pen, distance)
      }
      const quick = Math.min(2.6, speed)
      const length = lerp(1, 2.5, look.size) * (1 + 0.35 * quick)
      const feet = water ? -0.86 : -0.2
      const pathFrom = (spot: number) =>
        Array.from({ length: 27 }, (_, j): Point => {
          const u = spot + feet - length * (1 - j / 26)
          return at(place, [
            u,
            water ? 0.03 + 0.02 * Math.sin(j * 0.9 + t * 6) : ground(u, distance) + 0.075,
          ])
        })
      // Nothing burns under the water or inside the hill
      pen.save()
      pen.beginPath()
      pen.moveTo(-900, -1200)
      pen.lineTo(width + 900, -1200)
      if (water) {
        pen.lineTo(width + 900, place.y + 4)
        pen.lineTo(-900, place.y + 4)
      } else {
        for (let x = width + 900; x >= -900; x -= 16) {
          pen.lineTo(x, at(place, [0, ground((x - place.x) / scale, distance)])[1] + 1)
        }
      }
      pen.closePath()
      pen.clip()
      const low = look.fire === 'low'
      const strong = power * (1 + 0.16 * quick)
      const spot = spotOf(moment)
      // Coming in at one side, their fire is still going off at the other
      for (const place of ahead ? [spot, spot + lap] : [spot]) {
        if (place + feet - length > after) continue
        const path = pathFrom(place)
        drawBehind(
          pen,
          { ...setting, colors: hot },
          path,
          path,
          {
            width: (low ? 9 : lerp(18, 46, look.size)) * strong,
            reach: (low ? 15 : lerp(24, 96, look.size)) * strong * roomFor(box),
            from: [0.34, 0],
          },
          t,
          { onGround: true }
        )
      }
      pen.restore()
      drawFlint(pen, strikes, struck, look, box, colors)
    },
    front: water
      ? (pen, moment) => {
          const { t, speed } = moment
          const distance = moment.distance - (moment.ahead ?? 0)
          const spot = spotOf(moment)
          // What is under the water shows through it faintly
          pen.fillStyle = rgba(colors.ground, 0.66)
          pen.beginPath()
          pen.moveTo(0, place.y + 1)
          pen.lineTo(width, place.y + 1)
          pen.lineTo(width, height)
          pen.lineTo(0, height)
          pen.closePath()
          pen.fill()
          if (small) {
            const y = at(place, [0, -0.03])[1]
            ink(
              pen,
              Array.from({ length: 26 }, (_, j): Point => {
                const x = place.x + (j * 0.085 - 0.95) * scale
                return [x, y + wave(x, 0, 2.4)]
              }),
              3,
              6,
              0.8,
              14
            )
            return
          }
          if (look.fire === 'burning' || look.fire === 'low') {
            // The fire on the water
            const length = lerp(1, 2.5, look.size) * (look.fire === 'low' ? 0.4 : 0.8)
            for (let j = 0; j < 7; j++) {
              const share = j / 7
              const [x, y] = at(place, [spot - 0.86 - length * share, 0])
              const half = ((1 - share) * 26 + 6) / 2
              const down = y + 9 + (j % 3) * 7
              strokeInk(
                pen,
                [
                  [x - half + Math.sin(t * 5 + j) * 3, down],
                  [x + half, down],
                ],
                2.4,
                j + 3,
                colors.fire[j % 2],
                colors,
                { alpha: 0.55 * (1 - share), taper: 5 }
              )
            }
          }
          const along = distance * scale
          for (let k = 0; place.y + k * 13 < height - 6 && k < 6; k++) {
            const line: Point[] = []
            for (let x = -20; x <= width + 40; x += 7) {
              line.push([x, place.y + k * 13 + wave(x, along + k * 17, 3.2)])
            }
            ink(
              pen,
              line,
              Math.max(1.3, 2.5 - k * 0.35),
              k + 6,
              [0.85, 0.5, 0.3, 0.2, 0.14, 0.1][k],
              k ? 18 : 6
            )
          }
          if (speed <= 0.3) return
          // Splashes off the feet
          const random = seeded(Math.floor(t * 14))
          const [x, y] = at(place, [spot - 0.98, 0.02])
          pen.fillStyle = rgba(colors.words, 0.8)
          for (let j = 0; j < Math.round(3 + 5 * Math.min(2.5, speed)); j++) {
            const angle = Math.PI * (1.05 + 0.55 * random())
            const far = (8 + 26 * random()) * Math.min(1.6, 0.5 + speed * 0.4)
            pen.beginPath()
            pen.arc(
              x + Math.cos(angle) * far,
              y + Math.sin(angle) * far,
              0.9 + 1.5 * random(),
              0,
              TAU
            )
            pen.fill()
          }
        }
      : null,
  }
}

// ── The back tuck ───────────────────────────────────────────────────────────

/** Frames in the air, and the last one recorded. After it the athlete stands up again. */
const TUCK_AIR = [18, 41] as const
const TUCK_RECORDED = 45

function tuckPicture(setting: Setting): PlayedPicture {
  const { move, figure, look, box, colors } = setting
  const { width, height } = box
  const scale = Math.min((height - 50) / 2.42, 112)
  const place: Place = { scale, x: width / 2 - 0.2 * scale, y: height - 27 }

  /** Standing up from the landing is the way down, played back. */
  const standing = (frame: number) => frame > TUCK_RECORDED + 0.5
  const recorded = (frame: number) =>
    standing(frame) ? TUCK_END - frame : Math.min(TUCK_RECORDED, frame)
  const across = (frame: number) => (standing(frame) ? 0 : 0.213 * smooth((frame - 19) / 21))
  const feet = (frame: number): Point => {
    const { foot_l, foot_r } = figure.pose(recorded(frame))
    return [(foot_l[0] + foot_r[0]) / 2 + across(frame), (foot_l[1] + foot_r[1]) / 2]
  }
  const pelvis = (frame: number): Point => {
    const [u, v] = figure.pose(recorded(frame)).pelvis
    return [u + across(frame), v]
  }
  /** Where the feet are when the whole athlete is higher and further round. */
  const spun = (frame: number, { up, turn }: { up: number; turn: number }): Point => {
    const [u, v] = feet(frame)
    const [middle, high] = pelvis(frame)
    const cos = Math.cos(turn)
    const sin = Math.sin(turn)
    return [
      middle + (u - middle) * cos - (v - high) * sin,
      high + up + (u - middle) * sin + (v - high) * cos,
    ]
  }
  const [off, on] = TUCK_AIR
  /** The arc the feet draw, a little behind where they really are. */
  const arc = (until: number, lift: number, air?: Moment['air']): Point[] => {
    const path: Point[] = []
    for (let frame = off; frame <= until; frame += 0.35) {
      const [u, v] = air ? spun(frame, air(frame)) : feet(frame)
      const back = 0.42 * Math.sin(Math.PI * clamp((frame - 26) / Math.max(1, until - 26)))
      path.push(at(place, [u - back, v + lift * clamp((frame - off) / 4)]))
    }
    return path
  }
  const whole = arc(on, 0)
  const landing = figure.pose(on)
  const strikes = strikesOf(move, landing, ([u, v]) => at(place, [u + across(on), v]), scale)

  return {
    metre: scale,
    lap: 0,
    spot: () => 0,
    body: ({ frame }, name) => {
      const [u, v] = figure.pose(recorded(frame))[name]
      return at(place, [u + across(frame), v])
    },
    under: ({ frame }) => at(place, [feet(Math.min(off, frame))[0], 0]),
    leads: ({ frame }) => [at(place, [feet(frame < on ? Math.min(off, frame) : on)[0], 0])],
    front: null,
    stand: ({ clock, frame, lift }) => ({
      frame: recorded(frame),
      view: viewOf(place, box, [across(frame), lift]),
      clock,
      distance: 0,
    }),
    covers: ({ frame, lift }) =>
      coversOf(move, figure.pose(recorded(frame)), place, [across(frame), lift]),
    back(pen, { t, power, frame, lift, lit, air, struck }, hot = colors) {
      if (!box.small) drawFloor(pen, box, colors)
      if (!lit) return
      const low = look.fire === 'low'
      const flying = frame > 0 && frame < on
      drawBehind(
        pen,
        { ...setting, colors: hot },
        flying ? arc(frame, lift, air) : air ? arc(on, 0, air) : whole,
        whole,
        {
          width: (low ? 9 : lerp(15, 48, look.size)) * power,
          reach: (low ? 15 : lerp(24, 96, look.size)) * power * roomFor(box),
          from: [0.5, 0],
        },
        t
      )
      drawFlint(pen, strikes, struck, look, box, colors)
    },
  }
}

export function athletePicture(setting: Setting): PlayedPicture {
  const { move } = setting
  if (move.kind === 'strike') return strikePicture({ ...setting, move })
  if (move.kind === 'cycle') return cyclePicture({ ...setting, move })
  return tuckPicture(setting)
}
