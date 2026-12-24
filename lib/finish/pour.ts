/**
 * How the Pour plays: the cooler swings in, tips, and the drink rises over the
 * lower part of the screen with ice in it. A finger sloshes it.
 */
import {
  drawCooler,
  drawCrest,
  drawCrown,
  drawDrips,
  drawIce,
  drawMouth,
  drawSpray,
  drawStream,
  drawWave,
  type Fall,
} from './pourArt'
import {
  EasedRoom,
  Finger,
  finishScale,
  type FinishEvents,
  type FinishPlay,
  type FinishRoom,
  type Layer,
} from './play'
import { FINISH_COLORS, between, easeInOut, easeOut, mix, oval } from './shapes'
import { Water } from './water'

/** Seconds before the cooler comes in, with time to see the screen open. */
const WAIT = 0.3
// From here on, seconds since the cooler came in
/** The stream reaches the bottom. */
const LANDS_AT = 0.8
/** The drink is there to touch. */
const SLOSHES_FROM = 1
/** The drink has stopped rising and the cooler is empty. */
const FULL_AT = 3
/** The picture may come to rest. */
const RESTS_AFTER = 5.5
/** The moment Reduce Motion shows. */
const STILL_AFTER = 7

/** Where the drink ends up and where the cooler hangs, down the room. */
const LEVEL_AT = 0.703
const COOLER_AT = 0.293
/** The words can show once the drink is this far above them, in the drawing's units. */
const CLEARS_WORDS = 24
/** The cooler lies this far over once it has tipped. */
const TIPPED = -2.2

/** The ice: where across the screen, its size, how it sits in the drink, and its turn. */
const ICE = [
  [0.05, 52, -4, 0.3],
  [0.17, 34, 16, -0.5],
  [0.3, 46, 2, 0.9],
  [0.41, 30, 14, 0.1],
  [0.66, 40, 12, -0.7],
  [0.76, 56, -6, 0.45],
  [0.93, 36, 10, -0.2],
] as const
/** Seconds one takes from the lip to the drink. */
const ICE_FALLS = 0.42
const iceLeaves = (index: number) => 0.66 + ((index * 5) % 7) * 0.13

export class PourPlay implements FinishPlay {
  /** There is no chalk in it. */
  readonly dust = null
  /** Seconds since the cooler came in; under 0 before that. */
  private time = -WAIT
  private water: Water
  private ready = false
  private readonly finger = new Finger()
  private readonly room: EasedRoom

  constructor(
    room: FinishRoom,
    private readonly events: FinishEvents = {}
  ) {
    this.room = new EasedRoom(room)
    this.water = new Water(room.width, this.scale)
  }

  get waiting() {
    return this.time < 0
  }

  get scale() {
    return finishScale(this.room.now)
  }

  private get bottom() {
    return this.room.now.height + this.room.now.wordsHeight
  }

  /** How far down the screen the drink is, waves aside. */
  get level() {
    const rise = easeInOut(between(this.time, 0.62, 1.9))
    return mix(this.bottom * 1.08, this.room.now.height * LEVEL_AT, rise)
  }

  /** The surface with its waves, `under` points further down the front. */
  private surface(under: number, size = 1, ahead = 0) {
    const { time, scale, level, water } = this
    const { width } = this.room.now
    const calm = between(time, 3, RESTS_AFTER)
    const pouring = between(time, 0.7, 1.1) * (1 - between(time, 1.7, 3))
    const high = (5 + 15 * pouring) * (1 - 0.75 * calm) * scale * size
    const t = time + ahead
    return (x: number) =>
      level +
      under +
      water.at(x) * (1 - Math.abs(under / scale) * 0.006) +
      high * Math.sin((x / width) * 5.2 + t * 4.2 + under / scale) +
      high * 0.45 * Math.sin((x / width) * 9.5 - t * 5.1 + (under / scale) * 2)
  }

  /** The cooler: it swings in from the top right and tips toward the middle. */
  private get cooler() {
    const { time, scale } = this
    const { width, height } = this.room.now
    const came = easeOut(between(time, 0, 0.32))
    const shiver = between(time, 0.7, 0.8) * (1 - between(time, 1.7, 2.3))
    return {
      x: width / 2 + mix(235, 39, came) * scale,
      y: mix(-0.12, COOLER_AT, came) * height,
      angle:
        mix(0.1, TIPPED, easeInOut(between(time, 0.28, 0.72))) +
        Math.sin(time * 16) * 0.02 * shiver,
      scaleX: 0.98 * scale,
      scaleY: 0.98 * scale,
    }
  }

  /** The drink's way from the lip to the surface below. */
  private get fall(): Fall & { hits: number } {
    const { scale, cooler } = this
    const [sin, cos] = [Math.sin(cooler.angle), Math.cos(cooler.angle)]
    const x0 = cooler.x - (27 * cos + 9 * sin) * scale
    const y0 = cooler.y - (27 * sin - 9 * cos) * scale
    const vx = sin * 250 * scale
    const vy = -cos * 250 * 0.35 * scale
    const gravity = 1500 * scale
    const at = (u: number) => ({
      x: x0 + vx * u,
      y: y0 + vy * u + (gravity * u * u) / 2,
      vx,
      vy: vy + gravity * u,
    })
    const lands = Math.sqrt((2 * Math.max(1, this.level + 40 * scale - y0)) / gravity)
    return { at, lands, hits: at(lands).x }
  }

  /** Ice on its way down, before it is the water's. Null before it leaves the lip. */
  private falling(index: number) {
    const share = (this.time - iceLeaves(index)) / ICE_FALLS
    if (share < 0) return null
    const { fall } = this
    const start = fall.at(0)
    const [across, size, , angle] = ICE[index]
    const { width } = this.room.now
    return {
      share,
      x: mix(start.x, mix(fall.hits, width * across, 0.45), share),
      y: mix(start.y, this.surface(0)(fall.hits), share * share),
      angle: angle + share * 5,
      size: size * this.scale,
    }
  }

  private dropIce() {
    const { water, scale } = this
    const { width } = this.room.now
    ICE.forEach(([across, , sits, angle], index) => {
      if (water.cubes.some((cube) => cube.index === index)) return
      const falling = this.falling(index)
      if (!falling || falling.share < 1) return
      const { x, y, size } = falling
      const homeX = width * across
      water.cubes.push({
        index,
        x,
        y,
        angle: falling.angle,
        size,
        sits,
        vx: (homeX - x) * 1.1,
        vy: 260 * scale,
        spin: -3,
        homeX,
        homeAngle: angle + 5,
      })
      water.kick(x, (160 * size * scale) / 50, 14)
    })
  }

  advance(dt: number): boolean {
    const before = this.time
    this.time += dt
    if (before < LANDS_AT && this.time >= LANDS_AT) this.events.onHit?.()
    this.flowOn(dt)
    if (!this.ready && this.level < this.room.now.height - CLEARS_WORDS * this.scale) {
      this.ready = true
      this.events.onReady?.()
    }
    return this.time < RESTS_AFTER || this.water.busy || this.room.moving
  }

  private flowOn(dt: number) {
    this.room.step(dt)
    this.dropIce()
    this.water.step(dt, this.level)
  }

  putOff() {
    if (this.time >= LANDS_AT) return false
    this.time = -WAIT
    return true
  }

  finish() {
    const { level } = this
    this.room.settle()
    // Words that appear later raise the drink with nothing left to play: the ice goes along
    for (const cube of this.water.cubes) cube.y += this.level - level
    this.ready = true
    while (this.time < STILL_AFTER) {
      this.time += 1 / 60
      this.flowOn(1 / 60)
    }
  }

  resize(room: FinishRoom) {
    const { width } = this.room.now
    this.room.resize(room)
    if (this.room.now.width === width) return
    // A turned phone gets a new surface, with the ice already in it
    this.water = new Water(room.width, this.scale)
    this.dropIce()
    for (const cube of this.water.cubes) {
      cube.x = cube.homeX
      cube.angle = cube.homeAngle
      cube.y = this.level
      cube.vx = cube.vy = cube.spin = 0
    }
  }

  down(id: number, x: number, y: number, at: number) {
    this.finger.down(id, x, y, at)
  }

  move(id: number, x: number, y: number, at: number) {
    const moved = this.finger.move(id, x, y, at)
    if (moved && this.time > SLOSHES_FROM) this.water.push(x, y, moved.dx, moved.dy, this.level)
  }

  up(id: number) {
    if (this.finger.up(id) !== 'tap') return
    const { x, y } = this.finger
    // The athlete doesn't have to wait for it
    if (this.waiting) this.time = 0
    else if (this.time > SLOSHES_FROM && y > this.level - 40 * this.scale) {
      this.water.kick(x, 620 * this.scale)
    }
  }

  cancel() {
    this.finger.cancel()
  }

  layers(): Layer[] {
    const { time, scale, water } = this
    if (this.waiting) return []
    const { width } = this.room.now
    const bottom = this.bottom + 40
    const { cooler, fall } = this
    const flow = between(time, 0.5, 0.72)
    const stop = between(time, 1.75, 2.25)
    const wave =
      (under: number, color: 'back' | 'drink', size: number): Layer['draw'] =>
      (pen, { scheme }) => {
        const { ember, drink } = FINISH_COLORS[scheme]
        const at = this.surface(under * scale, size, under * 0.013)
        drawWave(pen, color === 'back' ? ember[0] : drink, width, bottom, at)
      }
    const ice = (front: boolean): Layer[] =>
      ICE.flatMap((_, index) => {
        if ((index % 2 === 0) !== front) return []
        const cube = water.cubes.find((c) => c.index === index) ?? this.falling(index)
        if (!cube) return []
        const size = cube.size * (front ? 1.15 : 1)
        return {
          name: 'ice',
          key: 0,
          draw: (pen, { scheme }) => drawIce(pen, scheme),
          x: cube.x,
          y: cube.y + (front ? 10 * scale : 0),
          angle: cube.angle,
          scaleX: size,
          scaleY: size,
        }
      })
    const parts: Layer[] = [
      { name: 'back', draw: wave(-20, 'back', 1.1) },
      { name: 'cooler', key: 0, draw: (pen, { scheme }) => drawCooler(pen, scheme), ...cooler },
    ]
    if (time < FULL_AT) {
      parts.push(
        {
          name: 'mouth',
          draw: (pen, { scheme }) => drawMouth(pen, scheme, flow, stop),
          ...cooler,
        },
        {
          name: 'stream',
          draw: (pen, { scheme }) => drawStream(pen, scheme, fall, { flow, stop, time, scale }),
        }
      )
    }
    if (time > FULL_AT - 0.9 && time < RESTS_AFTER) {
      const { x, y, angle } = cooler
      const lip = [x - 82 * scale * Math.cos(angle), y - 82 * scale * Math.sin(angle)] as const
      parts.push({
        name: 'drips',
        draw: (pen, { scheme }) =>
          drawDrips(pen, FINISH_COLORS[scheme].drink, lip, this.level, time - 2.15, scale),
      })
    }
    parts.push(...ice(false), { name: 'drink', draw: wave(0, 'drink', 1) }, ...ice(true), {
      name: 'front',
      draw: (pen, paint) => {
        const { scheme } = paint
        const colors = FINISH_COLORS[scheme]
        const at = this.surface(24 * scale, 0.9, 0.4)
        drawWave(pen, colors.drink, width, bottom, at)
        drawCrest(pen, scheme, width, at, time, scale)
        const up = between(time, 0.82, 1.02) * (1 - between(time, 1.7, 2.1))
        drawCrown(pen, colors, fall.hits, this.surface(0)(fall.hits) + 30 * scale, up, time, scale)
        for (const { x, y, vx, vy, size, light } of water.drops) {
          pen.save()
          pen.translate(x, y)
          pen.rotate(Math.atan2(-vx, Math.abs(vy) + 1) / 2)
          const long = size * (1 + Math.min(0.6, Math.abs(vy) / 1400))
          oval(pen, 0, 0, size * 0.85, long, light ? colors.ember[2] : colors.drink)
          pen.restore()
        }
        drawSpray(pen, colors, fall.hits, this.level, time - 0.82, scale)
      },
    })
    return parts
  }
}
