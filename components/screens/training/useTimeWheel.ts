import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PanResponder, type HostInstance } from 'react-native'
import {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { wheelEnd, wheelOvertime, wheelTick } from '../../../lib/haptics'
import {
  clamp,
  detent,
  dragged,
  flickSpeed,
  FOLLOW_SPRING,
  glideSpring,
  jumpMilliseconds,
  LAST_STOP,
  minutesAt,
  minutesUnder,
  overtimeGate,
  positionOf,
  restingStop,
  STOP_MINUTES,
  stopAt,
  TAP,
  type DragMove,
} from '../../../lib/timeWheel'
import { TIME_RANGE } from '../../../lib/workoutDraft'
import type { Turn, WorkoutEvent } from '../../../lib/workoutScreenState'

/** Two ticks closer than this feel like a buzz. */
const TICK_GAP_MS = 45
const END_GAP_MS = 400

type WheelEvent = Extract<
  WorkoutEvent,
  { type: 'TOUCH' | 'PASS' | 'LIFT' | 'TAP_TIME' | 'ARRIVE' | 'TYPE' | 'TYPING' | 'TYPED' }
>

/**
 * The workout clock's wheel: one position, moved by a finger, by a glide, or by
 * the rows. It is drawn as a strip or in full from the same position, so the
 * clock can open while it turns. The screen's state says what the wheel is doing;
 * this moves it, feels each stop, and reports back.
 */
export function useTimeWheel({
  turn,
  minutes,
  step,
  send,
  isLocked = false,
}: {
  turn: Turn
  /** The time to rest at: what the rows take. */
  minutes: number
  /** The time one step up or down from here (`steppedTime`). */
  step: (by: 1 | -1) => number
  send: (event: WheelEvent) => void
  /** Start is on its way: the time can't change, so the wheel doesn't turn. */
  isLocked?: boolean
}) {
  // Unknown (native, first tick) counts as reduced, as everywhere
  const still = useReducedMotion() !== false
  const home = clamp(positionOf(minutes), 0, LAST_STOP)
  const position = useSharedValue(home)
  /** Turning straight to a time, or resting between two stops: drawn as it is. */
  const straight = useSharedValue(true)
  const drawn = useDerivedValue(() => (straight.get() ? position.get() : detent(position.get())))
  /** The stop going past, for the number's colour. */
  const [passing, setPassing] = useState(minutes)
  /** Counts the times the wheel went into overtime, for the number's jump. */
  const [overtimes, setOvertimes] = useState(0)

  const live = useRef({ turn, minutes, step, send, still, isLocked })
  live.current = { turn, minutes, step, send, still, isLocked }
  const feel = useRef({
    armed: overtimeGate(true, minutes).armed,
    quiet: true,
    tickedAt: 0,
    endedAt: 0,
  })
  /** The speed the finger left with, for the glide it starts. */
  const flick = useRef<number | null>(null)
  /** False once the turn was taken from the finger: another place's rows, or another phone's. */
  const isHeld = useRef(false)
  const isFinger = turn.is === 'finger'
  useEffect(() => {
    if (!isFinger) return
    return () => {
      isHeld.current = false
    }
  }, [isFinger])

  const onStop = useCallback((at: number) => {
    setPassing(at)
    const { armed, signals } = overtimeGate(feel.current.armed, at)
    feel.current.armed = armed
    const now = Date.now()
    if (signals) {
      setOvertimes((n) => n + 1)
      wheelOvertime()
    } else if (!feel.current.quiet && now - feel.current.tickedAt >= TICK_GAP_MS) {
      wheelTick()
    } else return
    feel.current.tickedAt = now
  }, [])
  useAnimatedReaction(
    () => stopAt(drawn.get()),
    (at, before) => {
      if (before !== null && at !== before) scheduleOnRN(onStop, at)
    }
  )
  const onEnd = useCallback(() => {
    const now = Date.now()
    if (now - feel.current.endedAt < END_GAP_MS) return
    feel.current.endedAt = now
    wheelEnd()
  }, [])

  // On its way to a time: after a flick, a tap, a button or a typed number
  useEffect(() => {
    if (turn.is !== 'gliding') return
    const to = positionOf(turn.to)
    const from = position.get()
    const speed = flick.current
    flick.current = null
    feel.current.quiet = false
    const arrive = () => {
      if ((to <= 0 || to >= LAST_STOP) && Math.abs(speed ?? 0) > 4) onEnd()
      live.current.send({ type: 'ARRIVE' })
    }
    straight.set(speed === null)
    if (live.current.still || Math.abs(from - to) < 0.001) {
      position.set(to)
      arrive()
      return
    }
    const done = (finished?: boolean) => {
      'worklet'
      if (finished) scheduleOnRN(arrive)
    }
    position.set(
      speed === null
        ? withTiming(
            to,
            { duration: jumpMilliseconds(from, to), easing: Easing.out(Easing.cubic) },
            done
          )
        : withSpring(to, glideSpring(from, to, speed), done)
    )
  }, [turn, position, straight, onEnd])

  // At rest it stands at what the rows take, whatever changed them
  const isResting = turn.is === 'rest'
  useEffect(() => {
    if (!isResting || Math.abs(position.get() - home) < 0.001) return
    feel.current.quiet = true
    straight.set(true)
    position.set(live.current.still ? home : withSpring(home, FOLLOW_SPRING))
  }, [isResting, home, position, straight])

  /** The drum on screen, to tell where a tap landed. */
  const drum = useRef<HostInstance>(null)
  const panHandlers = useMemo(() => {
    const box = { left: 0, width: 0 }
    const drag = {
      moves: [] as DragMove[],
      began: 0,
      isLive: false,
      wasCaught: false,
      at: 0,
      dx: 0,
      stop: 0,
    }
    /** From here on it is the finger's. */
    const take = () => {
      cancelAnimation(position)
      drag.isLive = true
      isHeld.current = true
      drag.at = clamp(position.get(), 0, LAST_STOP)
      drag.stop = stopAt(drag.at)
      feel.current.quiet = false
      straight.set(false)
      live.current.send({ type: 'TOUCH' })
    }
    const release = (now: number) => {
      if (drag.isLive ? !isHeld.current : live.current.turn.is !== 'gliding') return
      if (!drag.isLive) take()
      const speed = live.current.still ? 0 : flickSpeed(drag.moves, now)
      flick.current = speed
      live.current.send({ type: 'LIFT', to: minutesAt(restingStop(drag.at, speed)) })
    }
    const canTurn = () => live.current.turn.is !== 'typing' && !live.current.isLocked
    return PanResponder.create({
      onStartShouldSetPanResponder: canTurn,
      onMoveShouldSetPanResponder: canTurn,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent }) => {
        const wasCaught = live.current.turn.is === 'gliding'
        // A finger stops a turning wheel, and that is not a tap
        if (wasCaught) cancelAnimation(position)
        Object.assign(drag, {
          moves: [],
          began: nativeEvent.timestamp,
          isLive: false,
          wasCaught,
          dx: 0,
        })
        drum.current?.measureInWindow((left, _top, width) => {
          Object.assign(box, { left, width })
        })
      },
      onPanResponderMove: ({ nativeEvent }, { dx, dy }) => {
        if (!drag.isLive) {
          if (Math.hypot(dx, dy) < TAP.pixels) return
          take()
          drag.dx = dx
          return
        }
        if (!isHeld.current) return
        const was = drag.at
        const { position: next, pushed } = dragged(was, dx - drag.dx)
        drag.at = next
        drag.dx = dx
        drag.moves.push({ at: nativeEvent.timestamp, by: next - was })
        if (pushed && next !== was) onEnd()
        position.set(next)
        const stop = stopAt(detent(next))
        if (stop === drag.stop) return
        drag.stop = stop
        live.current.send({ type: 'PASS', at: stop })
      },
      onPanResponderRelease: ({ nativeEvent }, { x0 }) => {
        if (drag.isLive || drag.wasCaught) return release(nativeEvent.timestamp)
        const isTap = nativeEvent.timestamp - drag.began <= TAP.milliseconds
        if (!isTap || box.width === 0) return
        const to = minutesUnder(x0 - box.left - box.width / 2, position.get(), box.width)
        if (to !== live.current.minutes) live.current.send({ type: 'TAP_TIME', to })
      },
      onPanResponderTerminate: ({ nativeEvent }) => {
        if (drag.isLive || drag.wasCaught) release(nativeEvent.timestamp)
      },
    }).panHandlers
  }, [position, straight, onEnd])

  /** To a time at once, for a key or a screen reader: they don't wait for a wheel. */
  const jump = useCallback(
    (to: number) => {
      const { minutes: now, send: tell, isLocked: isStuck } = live.current
      if (isStuck) return
      if (to === now) return onEnd()
      feel.current.quiet = false
      straight.set(true)
      position.set(positionOf(to))
      tell({ type: 'TAP_TIME', to })
    },
    [position, straight, onEnd]
  )
  const nudge = useCallback((by: 1 | -1) => jump(live.current.step(by)), [jump])

  const isMoving = turn.is === 'finger' || turn.is === 'gliding'
  /** A time between two stops, written as it is. The figures only roll from five to five. */
  const goal = turn.is === 'gliding' ? turn.to : minutes
  const written = (turn.is === 'gliding' || !isMoving) && goal % STOP_MINUTES !== 0 ? goal : null
  return {
    drawn,
    drum,
    panHandlers,
    /** The time to show as words and in the number's colour. */
    showing: isMoving && !still ? passing : turn.is === 'finger' ? turn.at : goal,
    written,
    overtimes,
    still,
    isTyping: turn.is === 'typing',
    minutes,
    step,
    nudge,
    toLeast: () => jump(TIME_RANGE.least),
    toMost: () => jump(TIME_RANGE.most),
    send,
  }
}
export type TimeWheel = ReturnType<typeof useTimeWheel>
