/**
 * Basketball, soccer, football, volleyball and rugby: the ball has gone flat.
 * Try again pumps it back up, one stroke of the hand pump at a time.
 */
import type { Point } from '../boardInk/geometry'
import { clamp, easeInOut, easeOut, flattenPath, lerp } from '../boardInk/geometry'
import type { Pen } from '../boardInk/pen'
import { rgba } from '../boardInk/pen'
import { drawPoints, tracePoints } from './drawing'
import type { Kit, KitMoment } from './kit'
import { sway } from './motion'
import type { PropLayers } from './prop'

const PUMP_MS = 600
const PUMPS = 4
/** The upstroke's share of a pump. The air goes in on the way down. */
const UPSTROKE = 0.45
const DEFLATE_MS = 900

/** The ball on the mark's grid: it stands on y = 88, and is 76 tall. */
const GROUND_Y = 88
const BALL_HEIGHT = 76
/** Where the pump's hose goes in, on the same grid. */
const VALVE: Point = [86, 58]

/** What a point on the ball does as the air goes out, worked out once. */
interface BallPoint {
  /** Distance from the middle of the ball. */
  across: number
  height: number
  /** Height as a share of the ball's: 0 on the floor, 1 at the top. */
  level: number
  /** How far it drops into the dent on top when the ball is flat. */
  drop: number
}

function ballPoint([x, y]: Point): BallPoint {
  const height = GROUND_Y - y
  const level = height / BALL_HEIGHT
  const dent = 17 * Math.exp(-(((x - 56) / 17) ** 2)) * level ** 2
  const sag = 2.5 * (1 - ((x - 50) / 38) ** 2)
  return { across: x - 50, height, level, drop: dent + sag }
}

interface BallLayer {
  kind: 'body' | 'seam' | 'patch'
  width: number
  pieces: readonly (readonly BallPoint[])[]
}

function ballLayers(layers: PropLayers): BallLayer[] {
  return layers.map(({ kind, d, fine }) => ({
    kind: kind === 'ink' ? 'seam' : kind,
    width: kind === 'body' ? 3.4 : fine ? 1.6 : 2.2,
    pieces: flattenPath(d).map((line) => line.points.map(ballPoint)),
  }))
}

/** How full the ball is, and how far up the pump's handle is, both 0 to 1. */
function pumping({ ms, fixing, still }: KitMoment): { air: number; handle: number } {
  if (still) return { air: fixing ? 1 : 0, handle: 0 }
  if (!fixing) return { air: 1 - easeOut(clamp(ms / DEFLATE_MS)), handle: 0 }
  const pump = Math.floor(ms / PUMP_MS)
  if (pump >= PUMPS) return { air: 1, handle: 0 }
  const share = (ms % PUMP_MS) / PUMP_MS
  if (share < UPSTROKE) return { air: pump / PUMPS, handle: easeInOut(share / UPSTROKE) }
  const down = (share - UPSTROKE) / (1 - UPSTROKE)
  return { air: (pump + easeOut(down)) / PUMPS, handle: 1 - easeInOut(down) }
}

export function flatBallKit(layers: PropLayers): Kit {
  let ball: BallLayer[] | undefined
  const valve = ballPoint(VALVE)

  return (pen, { width, floor, colors, ground }, moment) => {
    ball ??= ballLayers(layers)
    const { ms, fixing, still } = moment
    const scale = Math.min(2.5, (floor - 20) / 100, width / 190)
    const middle = width / 2 - 14 * scale
    const { air, handle } = pumping(moment)
    const hissing = !fixing && !still && ms < DEFLATE_MS
    const breath = fixing ? 0 : sway(moment, 900) * 0.03
    const flat = 1 - air + breath
    const shiver = hissing ? Math.sin(ms / 28) * 2 * (1 - ms / DEFLATE_MS) : 0

    /** Where a point on the ball is now: lower, wider, and leaning over at the top. */
    const place = ({ across, height, level, drop }: BallPoint): Point => [
      middle +
        across * (1 + 0.2 * flat * (1 - level * 0.4)) * scale +
        shiver * level +
        flat * 3 * scale * level ** 2,
      floor - Math.max(0, height * lerp(1, 0.6, flat) - flat * drop) * scale,
    ]

    for (const layer of ball) {
      pen.beginPath()
      for (const piece of layer.pieces) tracePoints(pen, piece.map(place))
      if (layer.kind === 'patch') {
        pen.fillStyle = rgba(colors.mark, 0.9)
        pen.fill()
        continue
      }
      if (layer.kind === 'body') {
        pen.fillStyle = ground
        pen.fill()
      }
      pen.strokeStyle = rgba(colors.mark)
      pen.lineWidth = layer.width
      pen.stroke()
    }

    const [valveX, valveY] = place(valve)
    drawPump(pen, {
      x: middle + 66 * scale,
      floor,
      scale,
      handle,
      color: rgba(colors.ink, 0.95),
      valveX,
      valveY,
      hoseSway: sway(moment, 700) * 2,
    })
    if (hissing) drawHiss(pen, colors.ink, valveX, valveY, ms)
  }
}

/** A hand pump: foot plate, barrel, handle, and a hose to the ball. */
function drawPump(
  pen: Pen,
  pump: {
    x: number
    floor: number
    scale: number
    handle: number
    color: string
    valveX: number
    valveY: number
    hoseSway: number
  }
): void {
  const { x, floor, scale, color, valveX, valveY } = pump
  const barrelWidth = 7 * scale
  const barrelBottom = floor - 6 * scale
  const barrelTop = barrelBottom - 40 * scale
  const handleY = barrelTop - pump.handle * 22 * scale - 7 * scale
  const level = (y: number, reach: number): Point[] => [
    [x - reach, y],
    [x + reach, y],
  ]
  const upright = (from: number, to: number): Point[] => [
    [x, from],
    [x, to],
  ]

  drawPoints(pen, level(floor - 1, 13 * scale), color, 2.6)
  drawPoints(pen, upright(floor - 1, barrelBottom), color, 2.6)
  pen.beginPath()
  pen.roundRect(x - barrelWidth / 2, barrelTop, barrelWidth, 40 * scale, 3)
  pen.stroke()
  drawPoints(pen, upright(barrelTop, handleY), color, 2.6)
  drawPoints(pen, level(handleY, 11 * scale), color, 5)

  pen.beginPath()
  pen.moveTo(x - barrelWidth / 2, floor - 11 * scale)
  pen.bezierCurveTo(
    x - 16 * scale,
    floor - 8 * scale + pump.hoseSway,
    x - 14 * scale,
    floor - 2,
    x - 20 * scale,
    floor - 4 * scale
  )
  pen.quadraticCurveTo(valveX + 8 * scale, floor - 12 * scale, valveX, valveY)
  pen.lineWidth = 2.2
  pen.stroke()
}

/** Three curls of air on their way out of the valve. */
function drawHiss(pen: Pen, ink: string, valveX: number, valveY: number, ms: number): void {
  for (let i = 0; i < 3; i++) {
    const share = clamp((ms - i * 140) / 600)
    if (share <= 0 || share >= 1) continue
    const x = valveX + 10 + share * 46
    const y = valveY - 14 - i * 9 - share * 14
    pen.beginPath()
    pen.moveTo(x, y)
    pen.quadraticCurveTo(x + 8, y - 6, x + 17, y)
    pen.strokeStyle = rgba(ink, (1 - share) * 0.8)
    pen.lineWidth = 2
    pen.stroke()
  }
}
