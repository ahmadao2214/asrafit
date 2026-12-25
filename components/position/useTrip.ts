import { useEffect, useMemo, useRef } from 'react'
import {
  Easing,
  cancelAnimation,
  useDerivedValue,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { easeOut, span } from '../../lib/motionCurves'
import { positionMoves } from '../../lib/positionMoves'
import {
  nearestTurn,
  nowhere,
  placed,
  ropeMiddle,
  type NamePose,
  type Placed,
  type Trip,
  type TripPose,
} from '../../lib/positionPoses'
import type { PositionSport } from '../../lib/positions'
import type { Pt } from '../../lib/sportBoards'

/** What a new pick cuts short settles in this long. */
const SETTLE_MS = 160

/** A name's place, and where the mark sits by it. */
export interface NameStop {
  id: string
  mark: Pt
  name: Trip['name']
  /** How far a loaded name steps aside, so its plates stay on the screen. */
  aside?: number
}

/** The move under way, or the last one made. */
export interface Flight {
  id: string | null
  trip: Trip
  ms: number
  /** How the mark was turned and scaled when this pick cut its last move short. */
  was: Placed | null
  /** The move that was cut short, for the name it leaves to settle from. */
  left: { id: string; trip: Trip; t: number } | null
}

export interface MarkNow extends Placed {
  pose: TripPose
  /** False once it is at rest on its name. */
  flying: boolean
}

export interface TripState {
  flight: SharedValue<Flight>
  /** 0 to 1 through the move. 1 is at rest. */
  clock: SharedValue<number>
  mark: Readonly<SharedValue<MarkNow>>
  moves: ReturnType<typeof positionMoves>
}

function tripBetween(from: Pt, stop: NameStop, size: number): Trip {
  const [dx, dy] = [stop.mark.x - from.x, stop.mark.y - from.y]
  return {
    from,
    to: stop.mark,
    distance: Math.hypot(dx, dy) || 1,
    angle: (Math.atan2(dy, dx) * 180) / Math.PI,
    side: dx < -1 ? -1 : 1,
    size,
    name: stop.name,
    aside: stop.aside ?? 0,
  }
}

/** What is left of the last move, 1 to 0, once a new pick has cut it short. */
export function leftOver(t: number, ms: number): number {
  'worklet'
  return t >= 1 ? 0 : 1 - easeOut(span(t * ms, 0, SETTLE_MS))
}

/** A cut-short name on its way back to rest. */
export function settlingName(pose: NamePose, left: number): NamePose {
  'worklet'
  return {
    x: (pose.x ?? 0) * left,
    y: (pose.y ?? 0) * left,
    turn: nearestTurn(pose.turn ?? 0) * left,
    scaleX: 1 + ((pose.scaleX ?? 1) - 1) * left,
    scaleY: 1 + ((pose.scaleY ?? 1) - 1) * left,
    low: pose.low,
  }
}

/**
 * Takes the mark to each new pick, on the UI thread. A pick that `moves` makes
 * that position's own move, once, from wherever the mark is now. Any other pick,
 * the answer it opened with, and every pick with Reduce Motion are just there.
 */
export function useTrip({
  sport,
  stop,
  origin,
  moves: byTouch,
  size,
  onField,
}: {
  sport: PositionSport
  /** The picked name, once it has been laid out. */
  stop: NameStop | null
  /** Where a first pick comes from. */
  origin: Pt | null
  moves: boolean
  size: number
  onField: boolean
}): TripState {
  const reduced = useReducedMotion()
  const moves = useMemo(() => positionMoves(sport), [sport])
  const clock = useSharedValue(1)
  const flight = useSharedValue<Flight>({
    id: stop?.id ?? null,
    trip: stop ? tripBetween(stop.mark, stop, size) : nowhere,
    ms: 0,
    was: null,
    left: null,
  })
  const mark = useDerivedValue((): MarkNow => {
    const { id, trip, ms, was } = flight.value
    const t = clock.value
    const move = id ? moves[id] : undefined
    if (t >= 1 || !move) {
      return { x: trip.to.x, y: trip.to.y, turn: 0, scaleX: 1, scaleY: 1, pose: {}, flying: false }
    }
    const pose = move.pose?.(t, trip) ?? {}
    // While it is the rope, it is wherever the middle of the rope is.
    const now = move.rope
      ? { ...ropeMiddle(move.rope(t), trip, t < 0.5), turn: 0, scaleX: 1, scaleY: 1 }
      : placed(trip, pose, onField)
    if (!was) return { ...now, pose, flying: true }
    const left = leftOver(t, ms)
    return {
      ...now,
      turn: now.turn + was.turn * left,
      scaleX: now.scaleX + (was.scaleX - 1) * left,
      scaleY: now.scaleY + (was.scaleY - 1) * left,
      pose,
      flying: true,
    }
  })

  const last = useRef<string | null>(null)
  const latest = useRef({ stop, origin, byTouch, reduced })
  latest.current = { stop, origin, byTouch, reduced }
  // Its place by value: a render that changes nothing must not cut the move short.
  const place = stop ? JSON.stringify(stop) : null
  useEffect(() => {
    const now = latest.current
    const was = last.current
    last.current = now.stop?.id ?? null
    // Each of these waits for the UI thread on a phone, so once is enough.
    const t = clock.get()
    const made = flight.get()
    const at = was ? mark.get() : null
    const left =
      t < 1 && was && was !== last.current && now.reduced === false
        ? { id: was, trip: made.trip, t }
        : null
    cancelAnimation(clock)
    if (!now.stop) {
      flight.set({ ...made, id: null, was: null, left, ms: SETTLE_MS })
      clock.set(left ? 0 : 1)
      if (left) clock.set(withTiming(1, { duration: SETTLE_MS, easing: Easing.linear }))
      return
    }
    const { id } = now.stop
    const move = moves[id]
    const start = at ? { x: at.x, y: at.y } : now.origin
    const goes = now.byTouch && now.reduced === false && was !== id && !!move && !!start
    if (!goes) {
      flight.set({
        id,
        trip: tripBetween(now.stop.mark, now.stop, size),
        ms: 0,
        was: null,
        left: null,
      })
      clock.set(1)
      return
    }
    flight.set({
      id,
      trip: tripBetween(start, now.stop, size),
      ms: move.ms,
      was: left && at ? { ...at, turn: nearestTurn(at.turn) } : null,
      left,
    })
    clock.set(0)
    clock.set(withTiming(1, { duration: move.ms, easing: Easing.linear }))
  }, [place, size, moves, clock, flight, mark])
  // Turned on during a move, it ends there and then.
  useEffect(() => {
    if (reduced) clock.set(1)
  }, [reduced, clock])

  return { flight, clock, mark, moves }
}
