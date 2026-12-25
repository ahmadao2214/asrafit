/**
 * Shows a playable move: its clock, its camera, the fire and floor behind it on the app's `Pen`,
 * and the frames for the figure's renderer. It draws nothing itself and knows no screen, so the
 * finish and the streak use the same one.
 */
import { lerp, rgba, type Pen, type Point } from '../boardInk'
import type { Athlete } from '../exerciseFigure/athlete'
import { narrow } from '../exerciseFigure/chalk/female'
import { CHALK_MUSCLE_REGIONS } from '../exerciseFigure/chalk/muscles'
import { createTailClock } from '../exerciseFigure/chalk/payoffSequence'
import { BONE_FLOATS, adapt } from '../exerciseFigure/chalk/pose'
import { BLOCK_FLOATS, SCENE_HAIR, createChalkRenderer } from '../exerciseFigure/chalk/renderer'
import { JOINT_NAMES } from '../exerciseFigure/motion'
import type { ClipConsts, CreateFigureRenderer } from '../exerciseFigure/types'
import { seeded } from '../finish/shapes'
import type { Scheme } from '../sportTokens'
import { NOWHERE, withCircles, type Bounds } from '../streakPicture/bounds'
import { FLINT, drawAsh, drawFire, drawFlint, drawMarks, type Strike } from '../streakPicture/fire'
import { drawSmoke, strokeInk, type StreakColors } from '../streakPicture/ink'
import { Flint } from '../streakPicture/flint'
import type { Act, Camera } from './act'
import type { Body } from './body'
import { packParts } from './mesh'
import { PAINT_COLOURS } from './paint'
import { add, mul, sat, sub, type Frame, type Vec3 } from './space'

/** The canvas in points, and the part of it the move is composed for. */
export interface StageView {
  width: number
  height: number
  room: { x: number; y: number; width: number; height: number }
  /** The figure's own canvas, as tall as the other. Left out, it is as wide too. */
  figure?: { x: number; width: number }
}

/** What is behind them. */
export type Flame =
  | { kind: 'burning' | 'low' | 'ash' | 'none' }
  /** Not lit yet: a chalk line for each day trained. */
  | { kind: 'marks'; marks: number }

interface Spark {
  p: Vec3
  v: Vec3
  life: number
  age: number
  radius: number
  shade: number
}

/** The figure alone: nothing held and nothing around it that the renderer knows. */
const ALONE = { clip: 'live', fps: 60, prop: null, env: null } as unknown as ClipConsts
/** The very hottest fire, outside to inside. */
const WHITE_HOT: Readonly<Record<Scheme, StreakColors['fire']>> = {
  chalkboard: ['251,93,53', '255,210,179', '255,253,248'],
  whiteboard: ['224,73,31', '255,199,154', '255,250,242'],
}
const STEPS_A_SECOND = 120
const MOST_SPARKS = 90
/** Metres between the short strokes on the floor. */
const FLOOR_MARKS = 0.62
/** Once nothing moves, the fire carries on this long, slows down, and holds still. */
const QUIET = 0.7
const SLOWS_FOR = 0.9
const STILL_AFTER = QUIET + SLOWS_FOR
/** Metres the figure and the props go on past their joints and middles. */
const REACH = 0.16
/** Where the palette keeps the glow: how far it has faded, and which muscles. */
const FADE = 7
const PRIMARY = 8

const warmer = (a: string, b: string, k: number) => {
  const to = b.split(',').map(Number)
  return a
    .split(',')
    .map((v, i) => Math.round(lerp(Number(v), to[i], k)))
    .join(',')
}

/** One athlete's part of the frame. */
interface Player {
  athlete: Athlete
  block: Float32Array
  tail: ReturnType<typeof createTailClock> | null
}

export class Stage {
  /** A burst of fire that dies away. */
  blaze = 0
  /** The fire's clock. */
  clock = 3
  flame: Flame = { kind: 'burning' }
  /** The one spark where a play ends, while there are only marks. */
  readonly flint = new Flint()
  private cam: Camera
  private quake = 0
  private frozen = 0
  private quiet = 0
  private sparks: Spark[] = []
  private readonly random = seeded(11)
  private readonly players: Player[]
  private readonly frame: Float32Array
  private readonly props: Float32Array
  /** Seconds since the hair was last moved on. NaN settles it afresh. */
  private hairTime = NaN

  constructor(
    readonly act: Act,
    readonly bones: number,
    athlete: Athlete,
    private view: StageView,
    /** Something to feel. `strong` is the moment of the move. */
    private readonly onFeel: (strong: boolean) => void = () => {}
  ) {
    act.stage = this
    const other: Athlete = athlete === 'female' ? 'standard' : 'female'
    const athletes = act.partner ? [athlete, other] : [athlete]
    this.frame = new Float32Array(athletes.length * BLOCK_FLOATS + bones * 16)
    this.props = this.frame.subarray(athletes.length * BLOCK_FLOATS)
    this.players = athletes.map((who, k) => {
      const block = this.frame.subarray(k * BLOCK_FLOATS, (k + 1) * BLOCK_FLOATS)
      // The three things an exercise can hold are not there
      for (const at of [12, 28, 44]) {
        for (let i = 0; i < 16; i += 5) block[BONE_FLOATS + at + i] = 1
      }
      block[BONE_FLOATS + SCENE_HAIR] = who === 'female' ? 1 : 0
      return { athlete: who, block, tail: who === 'female' ? createTailClock(true) : null }
    })
    act.reset(act.weeks)
    this.cam = act.camera()
    this.compose()
  }

  get room() {
    return this.view.room
  }

  resize(view: StageView) {
    this.view = view
    this.cam = this.act.camera()
    this.compose()
  }

  // ── What a move does to it ────────────────────────────────────────────────

  /** The picture shakes, by points. */
  shudder(points: number, start = false) {
    this.quake = start ? points : Math.max(this.quake, points)
  }
  /** Time almost stops. */
  freeze(seconds: number) {
    this.frozen = seconds
  }
  feel(strong = false) {
    this.onFeel(strong)
  }
  burst(from: Vec3, count: number, power: number, way: Vec3 = [0, 0, 1]) {
    const { random } = this
    for (let k = 0; k < count; k++) {
      const angle = random() * Math.PI * 2
      const up = random()
      const speed = power * (0.4 + 0.8 * random())
      this.sparks.push({
        p: [...from],
        v: add(mul(way, speed * 0.9), [
          Math.cos(angle) * speed * 0.6,
          Math.sin(angle) * speed * 0.6,
          speed * 0.7 * up,
        ]),
        life: 0.5 + 0.7 * random(),
        age: 0,
        radius: 1.2 + 2.2 * random(),
        shade: k % 3,
      })
    }
    if (this.sparks.length > MOST_SPARKS) this.sparks.splice(0, this.sparks.length - MOST_SPARKS)
  }
  /** Puts a prop where it is, stretched by `size`. Null hides it. */
  place(bone: number, frame: Frame | null, size: Vec3 = [1, 1, 1]) {
    const at = bone * 16
    if (!frame) {
      this.props.fill(0, at, at + 16)
      return
    }
    ;[frame.x, frame.y, frame.z].forEach((axis, c) => {
      for (let i = 0; i < 3; i++) this.props[at + c * 4 + i] = axis[i] * size[c]
      this.props[at + c * 4 + 3] = 0
    })
    this.props.set([...frame.o, 1], at + 12)
    // Everything is drawn near the middle of the depth there is
    this.props[at + 13] -= this.cam.at[1]
  }
  /** A move across the glass, in metres. */
  toWorld(dx: number, dy: number): Vec3 {
    const yaw = (this.cam.yaw * Math.PI) / 180
    const metres = this.cam.width / this.room.width
    return [Math.cos(yaw) * dx * metres, Math.sin(yaw) * dx * metres, -dy * metres]
  }

  // ── Time ──────────────────────────────────────────────────────────────────

  /** Moves on by `seconds`. False once nothing would look different in the next frame. */
  advance(seconds: number): boolean {
    this.tick(seconds)
    const moving = this.act.busy || this.sparks.length > 0 || this.blaze > 0.05
    this.quiet = moving ? 0 : this.quiet + seconds
    this.clock +=
      seconds * (this.quiet > QUIET ? Math.max(0, 1 - (this.quiet - QUIET) / SLOWS_FOR) : 1)
    this.compose()
    return this.quiet < STILL_AFTER
  }

  /** A finger, or the move itself, starts it again. */
  wake() {
    this.quiet = 0
  }

  /** Runs ahead without showing it, for a picture that holds still. */
  settle(seconds: number) {
    for (let time = 0; time < seconds; time += 1 / 60) this.tick(1 / 60)
    this.sparks = []
    this.quake = this.blaze = 0
    this.quiet = STILL_AFTER
    this.cam = this.act.camera()
    this.hairTime = NaN
    this.compose()
  }

  private tick(seconds: number) {
    // A first frame: speeds can't be worked out from no time
    if (seconds <= 0) return
    this.flint.advance(seconds)
    let dt = seconds
    if (this.frozen > 0) {
      this.frozen -= dt
      dt *= 0.04
    }
    const steps = Math.max(1, Math.ceil(dt * STEPS_A_SECOND - 0.01))
    for (let i = 0; i < steps; i++) this.act.step(dt / steps)
    this.blaze *= Math.exp(-dt * 2.6)
    this.quake *= Math.exp(-dt * 7)
    for (const spark of this.sparks) {
      spark.age += dt
      spark.v[2] -= 3.2 * dt
      spark.v = mul(spark.v, Math.exp(-1.6 * dt))
      spark.p = add(spark.p, mul(spark.v, dt))
    }
    this.sparks = this.sparks.filter(({ age, life }) => age < life)
    this.follow(dt)
    this.hairTime += seconds
  }

  /** The camera keeps up with where they are quickly, and turns and widens slowly. */
  private follow(dt: number) {
    const goal = this.act.camera()
    const quick = 1 - Math.exp(-dt * 7)
    const slow = 1 - Math.exp(-dt * 4.2)
    const { cam } = this
    this.cam = {
      yaw: lerp(cam.yaw, goal.yaw, slow),
      pitch: lerp(cam.pitch, goal.pitch, slow),
      at: [
        lerp(cam.at[0], goal.at[0], quick),
        lerp(cam.at[1], goal.at[1], quick),
        lerp(cam.at[2], goal.at[2], quick),
      ],
      side: lerp(cam.side, goal.side, slow),
      width: lerp(cam.width, goal.width, slow),
    }
  }

  // ── The figure's frame ────────────────────────────────────────────────────

  /** The frame for the renderer. The same array every time. */
  get packed(): Float32Array {
    return this.frame
  }

  private axes() {
    const yaw = (this.cam.yaw * Math.PI) / 180
    const pitch = (this.cam.pitch * Math.PI) / 180
    return { x: Math.cos(yaw), y: Math.sin(yaw), sin: Math.sin(pitch), cos: Math.cos(pitch) }
  }

  /** How far the shaking has put the picture, in points. */
  private get shaken(): Point {
    const { quake, clock } = this
    if (quake <= 0.3) return [0, 0]
    return [quake * Math.sin(clock * 71), quake * 0.7 * Math.cos(clock * 57)]
  }

  private compose() {
    const { act, cam, view, room } = this
    const { x, y, sin, cos } = this.axes()
    const figure = view.figure ?? { x: 0, width: view.width }
    const metres = cam.width / room.width
    const [shakeX, shakeY] = this.shaken
    // The room's middle is not the canvas's: the camera looks that much to the side
    const side =
      cam.side - (room.x + room.width / 2 + shakeX - figure.x - figure.width / 2) * metres
    const up = (room.y + room.height / 2 + shakeY - view.height / 2) * metres
    const camera = [
      [x, y, 0, x * cam.at[0] + side],
      [y * cos, -x * cos, sin, -y * sin * cam.at[0] + cos * cam.at[2] + up],
      [-y * sin, x * sin, cos, 2 / (metres * figure.width)],
    ].flat()
    this.players.forEach(({ athlete, block, tail }, k) => {
      const body = k ? (act.partner?.() ?? act.last) : act.last
      adapt(this.pose(body, athlete), null, 0, block)
      for (let joint = 0; joint < JOINT_NAMES.length; joint++) block[joint * 16 + 13] -= cam.at[1]
      block.set(camera, BONE_FLOATS)
      // The picture has a floor of its own
      block[BONE_FLOATS + 66] = -9
      block[BONE_FLOATS + 67] = 0
      tail?.write(block, this.hairTime, cam.at[1])
    })
    this.hairTime = 0
    act.place()
  }

  private pose(body: Body, athlete: Athlete) {
    const frame = body.frame()
    if (athlete !== 'female') return frame
    // Her shoulders are narrower. It works in place, so on arms of their own
    const joints = { ...frame.joints }
    for (const name of ['upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r']) {
      joints[name] = [...joints[name]]
    }
    narrow(joints)
    return { ...frame, joints }
  }

  /** Builds the renderer: the app's own, with the props and the second athlete in it. */
  readonly createRenderer: CreateFigureRenderer<Float32Array> = (device, options) => {
    const [first, second] = this.players
    const renderer = createChalkRenderer(device, options, ALONE, first.athlete, true, {
      mesh: packParts(this.act.parts()),
      paint: { bones: this.bones, colours: PAINT_COLOURS },
      partner: second?.athlete,
    })
    let base = options.palette
    let lit = -1
    return {
      ...renderer,
      setPalette(palette) {
        base = palette
        lit = -1
      },
      render: (target, packed) => {
        const { amount, muscles } = this.act.glow()
        const now = Math.round(amount * 40) / 40
        if (base && now !== lit) {
          lit = now
          const palette = new Float32Array(base)
          CHALK_MUSCLE_REGIONS.forEach((name, k) => {
            palette[PRIMARY + k] = Number(now > 0.005 && muscles.includes(name))
          })
          palette[FADE] = Math.max(1 - now, 0.002)
          renderer.setPalette(palette)
        }
        renderer.render(target, packed)
      },
    }
  }

  // ── The fire and the floor ────────────────────────────────────────────────

  /** Where a place in the room is on the canvas. */
  private see(p: Vec3): Point {
    const { cam, room } = this
    const { x, y, sin, cos } = this.axes()
    const q = sub(p, cam.at)
    const points = room.width / cam.width
    return [
      room.x + room.width / 2 + (x * q[0] + y * q[1] - cam.side) * points,
      room.y + room.height / 2 - (-y * sin * q[0] + x * sin * q[1] + cos * q[2]) * points,
    ]
  }

  /** The room the athletes and their props take on the canvas, about. */
  bounds(): Bounds {
    const { act, cam, props, bones } = this
    const places: Vec3[] = [act.last, act.partner?.()].flatMap((body) =>
      body ? Object.values(body.joints).map((joint): Vec3 => [joint[0], joint[1], joint[2]]) : []
    )
    for (let at = 0; at < bones * 16; at += 16) {
      if (props[at + 15]) places.push([props[at + 12], props[at + 13] + cam.at[1], props[at + 14]])
    }
    const reach = REACH * (this.room.width / cam.width)
    return withCircles(
      NOWHERE,
      places.map((p) => [...this.see(p), reach])
    )
  }

  /** Behind the athletes. A small picture is only them and the fire. */
  draw(pen: Pen, colors: StreakColors, small = false) {
    const [shakeX, shakeY] = this.shaken
    pen.save()
    pen.translate(shakeX, shakeY)
    if (!small) this.drawFloor(pen, colors)
    this.drawFlame(pen, colors, small)
    const burns = this.flame.kind === 'burning' || this.flame.kind === 'low'
    for (const { p, age, life, radius, shade } of this.sparks) {
      const [x, y] = this.see(p)
      // Without a fire it is chalk dust
      pen.fillStyle = rgba(burns ? colors.fire[shade] : colors.words, (1 - age / life) * 0.95)
      pen.beginPath()
      pen.arc(x, y, radius * (1 - (0.6 * age) / life), 0, Math.PI * 2)
      pen.fill()
    }
    this.drawStrikes(pen, colors, small)
    pen.restore()
  }

  private drawFloor(pen: Pen, colors: StreakColors) {
    const { cam, room } = this
    const here = cam.at[1]
    const from = this.see([0, here, 0])
    const ahead = this.see([0, here - 1, 0])
    const slope = this.act.floorTurns ? (ahead[1] - from[1]) / (ahead[0] - from[0]) : 0
    const floor = (x: number) => from[1] + 6 + slope * (x - from[0])
    const line = [
      [14, 1],
      [room.width * 0.33, 0],
      [room.width * 0.68, 2],
      [room.width - 14, 0],
    ].map(([x, off]): Point => [room.x + x, floor(room.x + x) + off])
    strokeInk(pen, line, 2.2, 9, colors.words, colors, { alpha: 0.7, taper: 20 })
    // Short strokes under it go by as they walk
    const first = Math.floor((-here - cam.width) / FLOOR_MARKS)
    for (let k = first; k < first + 14; k++) {
      const [x] = this.see([0, -k * FLOOR_MARKS, 0])
      const across = x - room.x
      if (across <= 16 || across >= room.width - 28) continue
      const edge = Math.min(1, (across - 14) / 40, (room.width - 16 - across) / 40)
      strokeInk(
        pen,
        [
          [x, floor(x) + 7],
          [x + 13, floor(x + 13) + 7.5],
        ],
        1.8,
        (((k * 7) % 23) + 23) % 23,
        colors.words,
        colors,
        { alpha: 0.5 * edge, taper: 5 }
      )
    }
  }

  /** Where the play ends, before there is a fire. */
  private drawStrikes(pen: Pen, colors: StreakColors, small: boolean) {
    const { flame, act, flint, view } = this
    const { age = -1 } = flint
    if (small || flame.kind !== 'marks' || age < 0 || age >= FLINT) return
    const strikes = act.strikes().map(({ at, way }): Strike => {
      const from = this.see(at)
      const [x, y] = this.see(add(at, way))
      return { at: from, way: Math.atan2(y - from[1], x - from[0]) }
    })
    const look = { fire: 'none', size: 0, marks: flame.marks } as const
    drawFlint(pen, strikes, age, look, { ...view, small }, colors)
  }

  private drawFlame(pen: Pen, colors: StreakColors, small: boolean) {
    const { flame, act, clock } = this
    if (flame.kind === 'none') return
    if (flame.kind === 'ash') {
      const path = act.ash()?.map((p) => this.see(p))
      if (!path || small) return
      const sway = ([x, y]: Point, k: number, i: number): Point => [
        x + Math.sin(i * 0.5 + k * 2) * 2,
        y + k * 9,
      ]
      drawAsh(pen, path, 7, sway, colors)
      drawSmoke(pen, path[path.length - 1], 90, clock, colors, 0.5)
      return
    }
    const box = { width: this.view.width, height: this.view.height, small }
    for (const { path, size, width, reach, heat } of act.fires()) {
      const seen = path.map((p) => this.see(p))
      if (flame.kind === 'marks') {
        drawMarks(pen, seen, flame.marks, 2.6, 8, colors)
        continue
      }
      const k = sat((heat - 3) / 4)
      const hot = k * k * (3 - 2 * k)
      const white = WHITE_HOT[colors.scheme]
      const fire = hot
        ? (colors.fire.map((c, i) => warmer(c, white[i], hot)) as [string, string, string])
        : colors.fire
      drawFire(
        pen,
        seen,
        { fire: flame.kind, size, marks: 0 },
        { width, reach, from: [0.12, 0] },
        clock,
        box,
        { ...colors, fire }
      )
    }
  }
}
