/** The board's pen for native, in Skia. The browser's is in webPen.ts. */
import {
  ClipOp,
  FillType,
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  type SkCanvas,
  type SkColor,
  type SkPath,
} from '@shopify/react-native-skia'
import {
  NIB_ANGLE,
  NIB_STROKE_EXTRA,
  NIB_STROKE_SHARE,
  arcCurves,
  nibStrokes,
  type Pen,
  type Point,
} from '../../lib/boardInk'
import type { Scheme } from '../../lib/sportTokens'

interface SkiaPenOptions {
  scheme: Scheme
  /** 1 for a full-screen drawing; smaller for a small one. */
  detail: number
  /** Points this pass of the chalk adds to a line (see `inkInChalk`). */
  extra: number
}

/** What `save` keeps. `a`–`d` turn the drawing's units into points. */
interface PenState {
  a: number
  b: number
  c: number
  d: number
  strokeStyle: string
  fillStyle: string
  lineWidth: number
  dash: readonly number[]
}

const svgPaths = new Map<string, SkPath | null>()
function svgPathOf(d: string): SkPath | null {
  let path = svgPaths.get(d)
  if (path === undefined) svgPaths.set(d, (path = Skia.Path.MakeFromSVGString(d)))
  return path
}

// Fading dust makes new colors all the time, so this starts over when it is full
const colors = new Map<string, SkColor>()
function colorOf(css: string): SkColor {
  let color = colors.get(css)
  if (!color) {
    if (colors.size > 256) colors.clear()
    colors.set(css, (color = Skia.Color(css)))
  }
  return color
}

/** Runs on the JavaScript thread. Path data it is given again and again is read once. */
export function skiaPen(canvas: SkCanvas, { scheme, detail, extra }: SkiaPenOptions): Pen {
  const line = Skia.Paint()
  line.setAntiAlias(true)
  line.setStyle(PaintStyle.Stroke)
  line.setStrokeCap(StrokeCap.Round)
  line.setStrokeJoin(StrokeJoin.Round)
  const solid = Skia.Paint()
  solid.setAntiAlias(true)

  let state: PenState = {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    strokeStyle: '#000',
    fillStyle: '#000',
    lineWidth: 1,
    dash: [],
  }
  const saved: PenState[] = []
  let builder = Skia.PathBuilder.Make()
  let empty = true
  /** The current path when it needs no more building. */
  let ready: SkPath | null = null

  const current = () => (ready ??= builder.build())
  const begin = () => {
    builder = Skia.PathBuilder.Make()
    empty = true
    ready = null
  }
  const oval = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    from: number,
    to: number,
    anticlockwise = false,
    turn = 0
  ) => {
    const { start, pieces } = arcCurves([x, y], [rx, ry], from, to, anticlockwise)
    const cos = Math.cos(turn)
    const sin = Math.sin(turn)
    /** Turned about the oval's middle. */
    const at = (px: number, py: number): Point =>
      turn ? [x + (px - x) * cos - (py - y) * sin, y + (px - x) * sin + (py - y) * cos] : [px, py]
    // Like the browser's: a line joins an arc to what came before it
    if (empty) builder.moveTo(...at(...start))
    else builder.lineTo(...at(...start))
    for (const [ax, ay, bx, by, ex, ey] of pieces) {
      builder.cubicTo(...at(ax, ay), ...at(bx, by), ...at(ex, ey))
    }
    empty = false
    ready = null
  }

  return {
    get strokeStyle() {
      return state.strokeStyle
    },
    set strokeStyle(strokeStyle) {
      state = { ...state, strokeStyle }
    },
    get fillStyle() {
      return state.fillStyle
    },
    set fillStyle(fillStyle) {
      state = { ...state, fillStyle }
    },
    get lineWidth() {
      return state.lineWidth
    },
    set lineWidth(lineWidth) {
      state = { ...state, lineWidth }
    },
    save() {
      canvas.save()
      saved.push(state)
    },
    restore() {
      const last = saved.pop()
      if (!last) return
      canvas.restore()
      state = last
    },
    translate(x, y) {
      canvas.translate(x, y)
    },
    rotate(angle) {
      canvas.rotate((angle * 180) / Math.PI, 0, 0)
      const { a, b, c, d } = state
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      state = {
        ...state,
        a: a * cos + c * sin,
        b: b * cos + d * sin,
        c: c * cos - a * sin,
        d: d * cos - b * sin,
      }
    },
    scale(x, y) {
      canvas.scale(x, y)
      const { a, b, c, d } = state
      state = { ...state, a: a * x, b: b * x, c: c * y, d: d * y }
    },
    beginPath: begin,
    moveTo(x, y) {
      builder.moveTo(x, y)
      empty = false
      ready = null
    },
    lineTo(x, y) {
      if (empty) builder.moveTo(x, y)
      else builder.lineTo(x, y)
      empty = false
      ready = null
    },
    quadraticCurveTo(cx, cy, x, y) {
      builder.quadTo(cx, cy, x, y)
      empty = false
      ready = null
    },
    bezierCurveTo(ax, ay, bx, by, x, y) {
      builder.cubicTo(ax, ay, bx, by, x, y)
      empty = false
      ready = null
    },
    arc: (x, y, radius, from, to, anticlockwise) =>
      oval(x, y, radius, radius, from, to, anticlockwise),
    ellipse: (x, y, rx, ry, turn, from, to) => oval(x, y, rx, ry, from, to, false, turn),
    roundRect(x, y, width, height, radius) {
      builder.addRRect(Skia.RRectXY(Skia.XYWHRect(x, y, width, height), radius, radius))
      empty = false
      ready = null
    },
    closePath() {
      if (empty) return
      builder.close()
      ready = null
    },
    svgPath(d) {
      begin()
      ready = svgPathOf(d)
      if (ready) empty = false
    },
    fill(rule) {
      solid.setColor(colorOf(state.fillStyle))
      const path = current()
      if (rule !== 'evenodd') {
        canvas.drawPath(path, solid)
        return
      }
      const holed = Skia.PathBuilder.Make().addPath(path).setFillType(FillType.EvenOdd).build()
      canvas.drawPath(holed, solid)
    },
    clip() {
      canvas.clipPath(current(), ClipOp.Intersect, true)
    },
    setLineDash(dash) {
      state = { ...state, dash }
    },
    stroke() {
      const { a, b, c, d, lineWidth, dash } = state
      const scale = Math.hypot(a, b) || 1
      const path = current()
      line.setColor(colorOf(state.strokeStyle))
      line.setPathEffect(dash.length ? Skia.PathEffect.MakeDash([...dash], 0) : null)
      if (scheme === 'chalkboard') {
        line.setStrokeWidth(lineWidth + extra / scale)
        canvas.drawPath(path, line)
        return
      }
      // The tip keeps its angle to the board however the drawing is turned or
      // flipped, so its step across is worked back into the drawing's units
      const { count, spread } = nibStrokes(lineWidth * scale)
      line.setStrokeWidth(lineWidth * NIB_STROKE_SHARE + (NIB_STROKE_EXTRA * detail) / scale)
      const area = a * d - b * c || 1
      const nx = Math.cos(NIB_ANGLE)
      const ny = Math.sin(NIB_ANGLE)
      const dx = (d * nx - c * ny) / area
      const dy = (a * ny - b * nx) / area
      for (let i = 0; i < count; i++) {
        const across = (i / (count - 1) - 0.5) * spread
        canvas.save()
        canvas.translate(dx * across, dy * across)
        canvas.drawPath(path, line)
        canvas.restore()
      }
    },
  }
}
