import type { AthleteSegment, Pt, Timing } from './types'

// Worklets: these run on the UI thread under Reanimated and as plain
// functions everywhere else (Node, Jest, the checker).

/** cubic-bezier(0.45, 0, 0.25, 1), MOTION.easeOut: the pen's curve. */
export function drawEase(t: number): number {
  'worklet'
  if (t <= 0) return 0
  if (t >= 1) return 1
  const x1 = 0.45
  const y1 = 0
  const x2 = 0.25
  const y2 = 1
  const bx = (u: number) => 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u
  const by = (u: number) => 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u
  let lo = 0
  let hi = 1
  let u = t
  for (let i = 0; i < 24; i++) {
    u = (lo + hi) / 2
    if (bx(u) < t) lo = u
    else hi = u
  }
  return by(u)
}

/** How far along a timed piece is at `clockMs` (0–1). No timing means already drawn. */
export function progressAt(clockMs: number, timing: Timing | null | undefined): number {
  'worklet'
  if (!timing) return 1
  if (timing.durationMs <= 0) return clockMs >= timing.delayMs ? 1 : 0
  return drawEase((clockMs - timing.delayMs) / timing.durationMs)
}

/** A point along a polyline at progress p (by vertex count; the path is evenly sampled). */
export function pointAlong(path: readonly Pt[], p: number): Pt {
  'worklet'
  if (path.length === 0) return { x: 0, y: 0 }
  const f = Math.min(1, Math.max(0, p)) * (path.length - 1)
  const i = Math.floor(f)
  const j = Math.min(path.length - 1, i + 1)
  const t = f - i
  return { x: path[i].x + (path[j].x - path[i].x) * t, y: path[i].y + (path[j].y - path[i].y) * t }
}

/**
 * Athlete position at `clockMs`, following the active leg's own draw timing so
 * the marker dot never outruns the drawn stroke during a multi-leg reveal.
 */
export function athletePointAt(
  athlete: {
    x: number
    y: number
    path: readonly Pt[] | null
    move: Timing | null
    segments?: readonly AthleteSegment[]
  },
  clockMs: number
): Pt {
  'worklet'
  const segments = athlete.segments
  if (segments && segments.length > 0) {
    let active = segments[0]
    for (let i = 0; i < segments.length; i++) {
      if (clockMs >= segments[i].move.delayMs) active = segments[i]
    }
    return pointAlong(active.path, progressAt(clockMs, active.move))
  }
  if (athlete.path && athlete.move) {
    return pointAlong(athlete.path, progressAt(clockMs, athlete.move))
  }
  return { x: athlete.x, y: athlete.y }
}
