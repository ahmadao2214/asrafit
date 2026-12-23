import { useEffect, useRef } from 'react'
import { BOARD_INK, rgba } from '../../lib/boardInk'
import {
  LANES_LINE,
  LANES_LOOP_MS,
  LANES_PASSES,
  laneSpan,
  lanesFill,
  lanesPlan,
  speckAt,
  type LanesPlan,
} from '../../lib/loadingLanes'
import type { Scheme } from '../../lib/sportTokens'
import { createInk, sizeCanvas, strokeWithNib } from '../boardInk/webInk'
import { lanesLayout, SMUDGE_PASSES, smudgeStroke, type LanesMarkProps } from './lanesMarkProps'

type Context = CanvasRenderingContext2D
type Layout = ReturnType<typeof lanesLayout>

const paths = new Map<string, Path2D>()
function pathOf(d: string): Path2D {
  let path = paths.get(d)
  if (!path) paths.set(d, (path = new Path2D(d)))
  return path
}

interface Drawing {
  plan: LanesPlan
  scheme: Scheme
  layout: Layout
  detail: number
}

function drawLines(
  context: Context,
  { plan, scheme, layout, detail }: Drawing,
  ms: number | null,
  extra: number
): void {
  const ink = BOARD_INK[scheme]
  context.translate(layout.x, layout.y)
  context.scale(layout.scale, layout.scale)
  const stroke = (d: string) => {
    if (scheme === 'whiteboard') {
      strokeWithNib(context, LANES_LINE / layout.scale, detail, () => context.stroke(pathOf(d)))
      return
    }
    context.lineWidth = (LANES_LINE + extra) / layout.scale
    context.stroke(pathOf(d))
  }
  if (ms === null) {
    for (const line of plan.strokes) {
      context.strokeStyle = rgba(line.lane ? ink.ink : ink.mark)
      stroke(line.d)
    }
  } else {
    LANES_PASSES.forEach((color, pass) => {
      context.strokeStyle = rgba(ink[color])
      for (const line of plan.strokes) {
        const [from, to] = laneSpan(line, plan.travel, pass, ms)
        if (to - from < 0.05) continue
        // One dash as long as the stretch, pushed along to where it starts
        context.setLineDash([to - from, line.length + 10])
        context.lineDashOffset = -from
        stroke(line.d)
      }
    })
    context.setLineDash([])
  }
  const fill = ms === null ? 1 : lanesFill(ms)
  if (fill <= 0) return
  context.fillStyle = rgba(ink.mark, fill)
  for (const d of plan.fills) context.fill(pathOf(d))
}

function drawSmudge(context: Context, { plan, scheme, layout, detail }: Drawing): void {
  context.save()
  context.translate(layout.x, layout.y)
  context.scale(layout.scale, layout.scale)
  for (let pass = 0; pass < SMUDGE_PASSES; pass++) {
    const { color, width, alpha } = smudgeStroke(scheme, pass)
    for (const line of plan.strokes) {
      if (line.lane) continue
      const share = line.fine ? 0.5 : 1
      context.strokeStyle = rgba(BOARD_INK[scheme][color], alpha * share)
      context.lineWidth = (width * detail * share) / layout.scale
      context.stroke(pathOf(line.d))
    }
  }
  context.restore()
}

function drawDust(context: Context, { plan, scheme, layout }: Drawing, ms: number): void {
  for (const speck of plan.dust) {
    const now = speckAt(speck, ms)
    if (!now) continue
    context.fillStyle = rgba(BOARD_INK[scheme][speck.color], now.alpha)
    context.fillRect(
      layout.x + speck.x * layout.scale + now.x,
      layout.y + speck.y * layout.scale + now.y,
      speck.size,
      speck.size * 0.8
    )
  }
}

/** The loading mark, drawn line by line on the board. Native's is LanesMark.tsx. */
export function LanesMark({
  sport,
  scheme,
  width,
  height,
  size,
  centerY,
  startMs = 0,
  still = false,
  detail = 1,
}: LanesMarkProps) {
  const smudgeRef = useRef<HTMLCanvasElement>(null)
  const markRef = useRef<HTMLCanvasElement>(null)
  /** When the loop would have been at 0, so a resize or a late sport doesn't restart the pen. */
  const startedRef = useRef<number | null>(null)

  useEffect(() => {
    const smudge = smudgeRef.current && sizeCanvas(smudgeRef.current, width, height)
    const board = markRef.current && sizeCanvas(markRef.current, width, height)
    if (!smudge || !board) return
    const layout = lanesLayout({ width, size, centerY })
    const drawing: Drawing = { plan: lanesPlan(sport), scheme, layout, detail }
    const ink = createInk(scheme)
    smudge.clearRect(0, 0, width, height)
    drawSmudge(smudge, drawing)

    const draw = (ms: number | null) => {
      board.clearRect(0, 0, width, height)
      ink(board, layout.region, detail, (context, extra) => drawLines(context, drawing, ms, extra))
      if (ms !== null && scheme === 'chalkboard' && detail === 1) drawDust(board, drawing, ms)
    }
    if (still) {
      draw(null)
      return
    }
    startedRef.current ??= performance.now() - startMs
    const started = startedRef.current
    let frame = 0
    const tick = (now: number) => {
      draw(Math.max(0, now - started) % LANES_LOOP_MS)
      frame = requestAnimationFrame(tick)
    }
    tick(performance.now())
    return () => cancelAnimationFrame(frame)
  }, [sport, scheme, width, height, size, centerY, startMs, still, detail])

  const style = {
    position: 'absolute',
    left: 0,
    top: 0,
    width,
    height,
    pointerEvents: 'none',
  } as const
  return (
    <>
      <canvas ref={smudgeRef} style={style} aria-hidden />
      <canvas ref={markRef} style={style} aria-hidden data-testid="loading-lanes" />
    </>
  )
}
