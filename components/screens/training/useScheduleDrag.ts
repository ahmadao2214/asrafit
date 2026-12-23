import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  PanResponder,
  Platform,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native'
import { Easing, useSharedValue, withSequence, withTiming } from 'react-native-reanimated'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { selectionFeedback } from '../../../lib/haptics'
import {
  canMove,
  fixedReason,
  moveRefusal,
  scheduleTargets,
  WEEK_SAVING,
  type ScheduleDay,
  type ScheduleMoveState,
  type ScheduleSession,
  type ScheduleTarget,
} from '../../../lib/trainingScreens'

/** Pick-up: the card grows this much, quickly, from its own centre. */
const LIFT_SCALE = 1.02
const LIFT = { duration: 150, easing: Easing.bezier(0.23, 1, 0.32, 1) }
/** Spring-back and landing: ease-out, under 300ms, and interruptible (a shared value). */
export const SETTLE = { duration: 200, easing: Easing.bezier(0.23, 1, 0.32, 1) }
/** A long-press picks a workout up (Week's grip picks it up at once). */
export const HOLD_MS = 300

/** The finger, in the window, and how far it went since the pick-up. */
export interface Finger {
  x: number
  y: number
  dx: number
  dy: number
}

/** What the view the workout is dragged over knows: Week's rows, or Month's grid. */
export interface DragSurface {
  /** A workout was just picked up: measure what the drag needs. */
  begin: (source: ScheduleSession, finger: Finger) => void
  /** Where the held card is drawn. */
  place: (finger: Finger) => { x: number; y: number }
  /** Where it springs back to, or null when that place is off the screen. */
  home: () => { x: number; y: number } | null
  /** The date under it: null off the days, undefined in a gap (which keeps the last one). */
  dateAt: (finger: Finger) => string | null | undefined
  /** Each frame while held: scroll or turn the page near an edge. True when the days under it moved. */
  frame: (finger: Finger) => boolean
}

export interface DragApi {
  begin: (source: ScheduleSession, event?: GestureResponderEvent) => void
  move: (gesture: PanResponderGestureState) => void
  /** Let go: onto a day that takes it commits, anywhere else springs back and says why. */
  end: () => void
  /** The system took the touch away: spring back, say nothing. */
  cancel: () => void
  /** A long-press on a workout that stays put says why. */
  refuse: (workout: ScheduleSession) => void
}

export interface HeldWorkout {
  source: ScheduleSession
  /** The date under it. */
  over: string | null
}

/**
 * Dragging a workout to another day, for both schedule views. The card follows
 * the finger through shared values; React only hears when the day under it
 * changes. `surface` says what is where.
 */
export function useScheduleDrag({
  days,
  picked,
  saving,
  surface,
  onDrop,
  onNotice,
  onCancelMove,
  initial,
}: {
  days: readonly ScheduleDay[]
  surface: DragSurface
  /** Let go on a day that takes it, with the card at `at`. */
  onDrop: (source: ScheduleSession, target: ScheduleTarget, at: { x: number; y: number }) => void
  onNotice?: (notice: string | null) => void
  onCancelMove?: () => void
  /** Tests hold a drag still. */
  initial?: HeldWorkout & { x: number; y: number }
} & Pick<ScheduleMoveState, 'picked' | 'saving'>) {
  const reduced = useReducedMotion()
  // Unknown (native, first tick) counts as reduced: never start moving before we know.
  const still = reduced !== false
  const [held, setHeld] = useState<HeldWorkout | null>(initial ?? null)
  // The workout still drawn above the others while it springs back.
  const [lifted, setLifted] = useState<ScheduleSession | null>(initial?.source ?? null)
  const x = useSharedValue(initial?.x ?? 0)
  const y = useSharedValue(initial?.y ?? 0)
  const scale = useSharedValue(initial ? LIFT_SCALE : 1)

  const source = held?.source ?? picked
  const targets = useMemo(() => (source ? scheduleTargets(days, source) : {}), [days, source])

  /** Everything the drag reads between renders. */
  const live = useRef({
    days,
    targets,
    saving,
    still,
    picked,
    surface,
    onDrop,
    onNotice,
    onCancelMove,
    source: null as ScheduleSession | null,
    over: null as string | null,
    finger: { x: 0, y: 0, dx: 0, dy: 0 } as Finger,
    raf: 0,
    returning: undefined as ReturnType<typeof setTimeout> | undefined,
  })
  live.current = {
    ...live.current,
    days,
    targets,
    saving,
    still,
    picked,
    surface,
    onDrop,
    onNotice,
    onCancelMove,
  }

  const api = useMemo((): DragApi => {
    /** A notice the athlete also hears: live regions don't speak on iOS. */
    const say = (text: string) => {
      live.current.onNotice?.(text)
      AccessibilityInfo.announceForAccessibility(text)
    }
    const update = () => {
      const L = live.current
      if (!L.source) return
      const at = L.surface.place(L.finger)
      x.set(at.x)
      y.set(at.y)
      const over = L.surface.dateAt(L.finger)
      if (over === undefined || over === L.over) return
      L.over = over
      setHeld({ source: L.source, over })
      if (over && L.targets[over]) selectionFeedback()
    }
    const tick = () => {
      const L = live.current
      if (!L.source) return
      if (L.surface.frame(L.finger)) update()
      L.raf = requestAnimationFrame(tick)
    }
    const stop = () => {
      const L = live.current
      cancelAnimationFrame(L.raf)
      L.source = null
      setHeld(null)
    }
    const springBack = () => {
      const L = live.current
      const home = L.surface.home()
      if (L.still || !home) {
        x.set(home?.x ?? 0)
        y.set(home?.y ?? 0)
        scale.set(1)
        setLifted(null)
        return
      }
      x.set(withTiming(home.x, SETTLE))
      y.set(withTiming(home.y, SETTLE))
      scale.set(withTiming(1, SETTLE))
      clearTimeout(L.returning)
      L.returning = setTimeout(() => setLifted(null), SETTLE.duration)
    }
    return {
      begin: (workout, event) => {
        const L = live.current
        if (L.source || !canMove(workout)) return
        if (L.saving) {
          say(WEEK_SAVING)
          return
        }
        clearTimeout(L.returning)
        if (L.picked) L.onCancelMove?.()
        // A new drag: an earlier move's notice is no longer news.
        L.onNotice?.(null)
        L.source = workout
        L.over = workout.dateISO
        L.finger = {
          x: event?.nativeEvent?.pageX ?? 0,
          y: event?.nativeEvent?.pageY ?? 0,
          dx: 0,
          dy: 0,
        }
        L.targets = scheduleTargets(L.days, workout)
        L.surface.begin(workout, L.finger)
        const at = L.surface.place(L.finger)
        x.set(at.x)
        y.set(at.y)
        scale.set(
          L.still
            ? LIFT_SCALE
            : withSequence(withTiming(1, { duration: 0 }), withTiming(LIFT_SCALE, LIFT))
        )
        setLifted(workout)
        setHeld({ source: workout, over: workout.dateISO })
        selectionFeedback()
        L.raf = requestAnimationFrame(tick)
      },
      move: (gesture) => {
        live.current.finger = {
          x: gesture.moveX,
          y: gesture.moveY,
          dx: gesture.dx,
          dy: gesture.dy,
        }
        update()
      },
      end: () => {
        const L = live.current
        const workout = L.source
        if (!workout) return
        const target = L.over ? L.targets[L.over] : undefined
        const at = L.surface.place(L.finger)
        stop()
        if (target) {
          // The held card stops reading the drag when it re-renders unlifted,
          // so nothing snaps back to its old place first.
          setLifted(null)
          selectionFeedback()
          L.onDrop(workout, target, at)
          return
        }
        springBack()
        const why = L.over ? moveRefusal(L.days, workout, L.over) : null
        if (why) say(why)
      },
      cancel: () => {
        if (!live.current.source) return
        stop()
        springBack()
      },
      refuse: (workout) => {
        const why = fixedReason(workout)
        if (why) say(why)
      },
    }
  }, [x, y, scale])

  // The held workout stopped being one that can move (a refusal rolled the
  // plan back, the server's plan changed): let go of it.
  useEffect(() => {
    const workout = live.current.source
    if (workout && !days.some((day) => day.key === workout.key && canMove(day))) api.cancel()
  }, [days, api])

  // A phone's browser would scroll the page under a held workout. Only a
  // listener that was there before the touch, and isn't passive, can stop it.
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const keepStill = (event: TouchEvent) => {
      if (live.current.source && event.cancelable) event.preventDefault()
    }
    document.addEventListener('touchmove', keepStill, { passive: false })
    return () => document.removeEventListener('touchmove', keepStill)
  }, [])

  useEffect(
    () => () => {
      cancelAnimationFrame(live.current.raf)
      clearTimeout(live.current.returning)
    },
    []
  )

  /** What letting go here would do, for the held card. Nothing over its own day. */
  const target = held?.over ? targets[held.over] : undefined
  const refusal = held?.over ? moveRefusal(days, held.source, held.over) : null
  const note = target
    ? { text: target.label, takes: true }
    : refusal
      ? { text: refusal, takes: false }
      : null

  return { api, held, lifted, note, source, targets, still, x, y, scale }
}

/** The grip: picks the workout up at once. */
export function useGripResponder(workout: ScheduleSession, api: DragApi) {
  const latest = useRef(workout)
  latest.current = workout
  return useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => api.begin(latest.current, event),
        onPanResponderMove: (_, gesture) => api.move(gesture),
        // Once held, the scroll can't take it back.
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: () => api.end(),
        onPanResponderTerminate: () => api.cancel(),
      }).panHandlers,
    [api]
  )
}

/**
 * A long-press picks a workout up; the next move takes the touch from the
 * button that was pressed (capture phase), so the finger carries it on. The
 * handlers go on a view around the button that stays mounted all through.
 * `onTouch` hears every touch start, so a view can be measured before the hold.
 */
export function useHoldResponder(api: DragApi, onTouch?: () => void) {
  const armed = useRef(false)
  const granted = useRef(false)
  return useMemo(() => {
    const finish = (how: () => void) => () => {
      armed.current = false
      granted.current = false
      how()
    }
    const { panHandlers } = PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        onTouch?.()
        return false
      },
      onMoveShouldSetPanResponderCapture: () => armed.current,
      onPanResponderGrant: () => {
        granted.current = true
      },
      onPanResponderMove: (_, gesture) => api.move(gesture),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: finish(api.end),
      onPanResponderTerminate: finish(api.cancel),
    })
    return {
      panHandlers,
      onLongPress: (workout: ScheduleSession, event?: GestureResponderEvent) => {
        if (!canMove(workout)) {
          api.refuse(workout)
          return
        }
        armed.current = true
        granted.current = false
        api.begin(workout, event)
      },
      // Let go without moving after the long-press: the button ends it. When
      // the move handler took the touch instead, it ends the drag itself.
      onPressOut: () => {
        if (!armed.current) return
        setTimeout(() => {
          if (armed.current && !granted.current) finish(api.end)()
        }, 0)
      },
    }
  }, [api, onTouch])
}
