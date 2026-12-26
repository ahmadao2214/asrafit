/**
 * The maths of the workout clock's wheel: stops, the drum they are drawn on, and
 * how it comes to rest. Pure, and every function also runs on the UI thread.
 *
 * A position `p` counts stops from the least time: 0 is 10 min, 1 is 15 min. It
 * is fractional while the wheel turns. `x` is measured from the wheel's middle.
 */
import { atTime, minutesShown, TIME_RANGE, type Draft, type Workout } from './workoutDraft'
import { OVERTIME_MINUTES } from './workoutScreenState'

export const STOP_MINUTES = 5
/** Between two stops, in pixels, at the front of the drum. */
export const STOP_WIDTH = 38
export const LAST_STOP = (TIME_RANGE.most - TIME_RANGE.least) / STOP_MINUTES

/** A finger may drift this far, or stay this long, and still be a tap. */
export const TAP = { pixels: 8, milliseconds: 700 } as const
/** The part of a drag that says how fast the finger left. */
export const FLICK_WINDOW_MS = 90

const LEAST = TIME_RANGE.least
const FLICK_IDLE_MS = 70
const FASTEST = 45
const GLIDE_SECONDS = 0.34
const OVERTIME_REARMS = OVERTIME_MINUTES - 15

export function clamp(value: number, least: number, most: number): number {
  'worklet'
  return Math.min(most, Math.max(least, value))
}

export function positionOf(minutes: number): number {
  'worklet'
  return (minutes - LEAST) / STOP_MINUTES
}

export function minutesAt(position: number): number {
  'worklet'
  return LEAST + position * STOP_MINUTES
}

/** The stop the wheel would rest at from here, in minutes. */
export function stopAt(position: number): number {
  'worklet'
  return minutesAt(clamp(Math.round(position), 0, LAST_STOP))
}

/** The position as drawn: it clings to each stop and hurries between two. */
export function detent(position: number): number {
  'worklet'
  const part = position - Math.floor(position)
  return position - (0.62 * Math.sin(2 * Math.PI * part)) / (2 * Math.PI)
}

/** The drum's radius for a wheel this wide. */
export function drumRadius(width: number): number {
  'worklet'
  return width / 2 + 6
}

/**
 * Where a mark sits on the drum, from its middle, and how much it faces the
 * athlete: 1 at the front, 0 at the edge. Null once it has turned away.
 */
export function onDrum(
  mark: number,
  position: number,
  width: number
): { x: number; facing: number } | null {
  'worklet'
  const radius = drumRadius(width)
  const angle = ((mark - position) * STOP_WIDTH) / radius
  if (Math.abs(angle) > 1.5) return null
  return { x: radius * Math.sin(angle), facing: Math.cos(angle) }
}

/** The time printed under a tap, to the nearest stop. */
export function minutesUnder(x: number, position: number, width: number): number {
  'worklet'
  const radius = drumRadius(width)
  const angle = Math.asin(clamp(x / radius, -1, 1))
  return stopAt(position + (angle * radius) / STOP_WIDTH)
}

/** A drag of `pixels` to the right winds time back. */
export function dragged(position: number, pixels: number): { position: number; pushed: boolean } {
  'worklet'
  const next = position - pixels / STOP_WIDTH
  const held = clamp(next, 0, LAST_STOP)
  return { position: held, pushed: held !== next }
}

export interface DragMove {
  /** When, in milliseconds. */
  at: number
  /** How far the wheel turned, in stops. */
  by: number
}

/** How fast the wheel was turning as the finger left it, in stops a second. */
export function flickSpeed(moves: readonly DragMove[], now: number): number {
  'worklet'
  const recent = moves.filter((move) => now - move.at <= FLICK_WINDOW_MS)
  const last = recent[recent.length - 1]
  if (recent.length < 2 || now - last.at > FLICK_IDLE_MS) return 0
  const seconds = (now - recent[0].at) / 1000
  if (seconds <= 0.012) return 0
  const turned = recent.reduce((sum, move) => sum + move.by, 0)
  return clamp(turned / seconds, -FASTEST, FASTEST)
}

/** The stop a wheel let go at this speed comes to rest at. */
export function restingStop(position: number, speed: number): number {
  'worklet'
  return clamp(Math.round(position + speed * GLIDE_SECONDS), 0, LAST_STOP)
}

/**
 * The spring that carries the wheel to `to`. Critically damped, so it stops
 * without a bounce. A speed away from `to` is dropped.
 */
export function glideSpring(
  from: number,
  to: number,
  speed: number
): { mass: number; stiffness: number; damping: number; velocity: number } {
  'worklet'
  const left = Math.abs(from - to)
  const velocity = speed * (from - to) > 0 ? 0 : speed
  const pace = clamp(Math.abs(velocity) / Math.max(0.05, left), 11, 26)
  return { mass: 1, stiffness: pace * pace, damping: 2 * pace, velocity }
}

/** The same spring when an edit moves the wheel and not a finger. */
export const FOLLOW_SPRING = { mass: 1, stiffness: 18 * 18, damping: 36, velocity: 0 } as const

/** How long a tap or a typed time takes to turn there, however far it is. */
export function jumpMilliseconds(from: number, to: number): number {
  'worklet'
  return Math.min(460, 170 + 16 * Math.abs(to - from))
}

/** The next stop up or down. A typed 57 goes to 60 or 55. */
export function nudged(minutes: number, by: 1 | -1): number {
  const at = positionOf(minutes)
  const next = by > 0 ? Math.floor(at + 1e-6) + 1 : Math.ceil(at - 1e-6) - 1
  return minutesAt(clamp(next, 0, LAST_STOP))
}

/**
 * Where one step up or down goes: the next five the workout can really rest at.
 * Some it can't, as when 65 is the closest to 70, and a step that sprang back
 * every time would never get past it. With nowhere to go it is the next five
 * anyway, so the clock says why.
 */
export function steppedTime(workout: Workout, draft: Draft, by: 1 | -1): number {
  const now = minutesShown(workout, draft)
  const first = nudged(now, by)
  for (let to = first, last = now; to !== last; last = to, to = nudged(to, by)) {
    if ((minutesShown(workout, atTime(workout, draft, to, false)) - now) * by > 0) return to
  }
  return first
}

/**
 * The overtime signal: once on the way up through 90, and again only after the
 * time has gone back down to 75.
 */
export function overtimeGate(
  armed: boolean,
  minutes: number
): { armed: boolean; signals: boolean } {
  const ready = armed || minutes <= OVERTIME_REARMS
  const signals = ready && minutes >= OVERTIME_MINUTES
  return { armed: ready && !signals, signals }
}

/** What an athlete typed, held to the range, and what to say when it was outside it. */
export function typedTime(text: string): { minutes: number | null; note: string | null } {
  const digits = text.replace(/\D/g, '')
  if (!digits) return { minutes: null, note: null }
  const asked = Number(digits)
  const { least, most } = TIME_RANGE
  return {
    minutes: clamp(asked, least, most),
    note: asked > most ? `${most} is the most` : asked < least ? `${least} is the least` : null,
  }
}

// ── Drawing ────────────────────────────────────────────────────────────────

const LAST_BEFORE_OVERTIME = (OVERTIME_MINUTES - LEAST) / STOP_MINUTES
/** Fine lines between two stops. */
const FINE = 4

/** The times written on the drum: every quarter hour, and the least. */
export const WHEEL_LABELS: readonly number[] = Array.from({ length: LAST_STOP + 1 }, (_, stop) =>
  minutesAt(stop)
).filter((minutes) => minutes % 15 === 0 || minutes === LEAST)

export interface TickHeights {
  quarter: number
  stop: number
  fine: number
}

/**
 * The drum's lines as one path, standing on `foot`. `stop` and `late` are the
 * times to rest at, before overtime and from there; `fine` is the rest.
 */
export function tickPath(
  kind: 'fine' | 'stop' | 'late',
  position: number,
  width: number,
  foot: number,
  heights: TickHeights
): string {
  'worklet'
  const reach = Math.ceil((1.5 * drumRadius(width)) / STOP_WIDTH)
  let path = ''
  for (let i = Math.floor(position - reach) * FINE; i <= (position + reach) * FINE; i++) {
    const mark = i / FINE
    const isStop = i % FINE === 0 && mark >= 0 && mark <= LAST_STOP
    const its = !isStop ? 'fine' : mark >= LAST_BEFORE_OVERTIME ? 'late' : 'stop'
    if (its !== kind) continue
    const at = onDrum(mark, position, width)
    if (!at) continue
    const half = (isStop ? 1.6 : 1) * at.facing
    const height = !isStop
      ? heights.fine
      : minutesAt(mark) % 15 === 0
        ? heights.quarter
        : heights.stop
    const left = (width / 2 + at.x - half).toFixed(1)
    path += `M${left} ${foot}v${-height}h${(2 * half).toFixed(1)}v${height}z`
  }
  return path || 'M0 0'
}

/** The figures in each place of the number, top to bottom, as they roll past. */
export const ROLL = {
  units: Array.from({ length: LAST_STOP + 1 }, (_, stop) => String(minutesAt(stop) % 10)),
  tens: Array.from({ length: Math.floor(TIME_RANGE.most / 10) }, (_, i) => String((i + 1) % 10)),
} as const

/**
 * How far each place has rolled, in figures, and how much of the "1" of 100 is
 * there. A place turns only while the next stop changes it.
 */
export function rolled(position: number): { units: number; tens: number; hundreds: number } {
  'worklet'
  const p = clamp(position, 0, LAST_STOP)
  const half = p % 2
  return {
    units: p,
    // 10 and 15 share their ten, so it turns on the way from 15 to 20
    tens: Math.floor(p / 2) + Math.max(0, half - 1),
    hundreds: clamp(p - (95 - LEAST) / STOP_MINUTES, 0, 1),
  }
}
