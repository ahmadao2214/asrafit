import React, { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  PanResponder,
  Platform,
  Pressable,
  View,
  type HostInstance,
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native'
import Animated, {
  Easing,
  Keyframe,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { GripVertical } from '@tamagui/lucide-icons'
import { YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { selectionFeedback } from '../../../lib/haptics'
import { dropIndex, edgeSpeed, shiftFor, type RowBox } from '../../../lib/movableRows'
import { MUTED_OPACITY, useSystemRoles } from '../../system'
import { Arrive } from './Arrive'

/** A short hold picks a row up. A flick that starts on a grip scrolls the page. */
const HOLD_MS = 160
/** The grip's width, points. The rest of a row belongs to the scroll. */
export const GRIP_WIDTH = 36

const OUT = Easing.bezier(0.23, 1, 0.32, 1)
const MAKE_ROOM = { duration: 180, easing: OUT }
const GLIDE = LinearTransition.duration(220).easing(OUT)
const LEAVE = new Keyframe({
  from: { opacity: 1, transform: [{ translateY: 0 }] },
  to: { opacity: 0, transform: [{ translateY: 6 }], easing: Easing.in(Easing.quad) },
}).duration(100)

/** The scroll the rows sit in: a held row near its edge moves it. */
export interface RowsScroll {
  ref: RefObject<ScrollViewInstance | null>
  /** How far it is scrolled now. */
  offset: RefObject<number>
}

interface Held {
  id: string
  from: number
  to: number
}

export interface MovableRowsProps<T extends { id: string }> {
  rows: readonly T[]
  /** What a grip is read as: "Move Back Squat". */
  nameOf: (row: T) => string
  renderRow: (row: T, grip: ReactNode, isHeld: boolean) => ReactNode
  /** One drag, or one step from a key or a screen reader: `by` places down, or up when negative. */
  onMove: (id: string, by: number) => void
  /** A row was picked up: the page stops scrolling and an open row closes. */
  onHold: (isHeld: boolean) => void
  scroll: RowsScroll
}

/** What the drag reads between renders. */
interface Live {
  order: readonly string[]
  boxes: Map<string, RowBox>
  held: Held | null
  /** Where the held row was, and the scroll, when it was picked up. */
  startTop: number
  startOffset: number
  /** The finger: how far it went, and where it is in the window. */
  dy: number
  y: number
  window: { top: number; bottom: number } | null
  raf: number
}

/**
 * Rows an athlete can put in another order: hold a grip, then drag. The others
 * make room as it passes. Rows that join rise in, rows that leave drop out, and
 * the rest glide to where they belong. Under Reduce Motion they are just there.
 */
export function MovableRows<T extends { id: string }>({
  rows,
  nameOf,
  renderRow,
  onMove,
  onHold,
  scroll,
}: MovableRowsProps<T>) {
  const still = useReducedMotion() !== false
  const [held, setHeld] = useState<Held | null>(null)
  const drag = useSharedValue(0)
  const order = useMemo(() => rows.map((row) => row.id), [rows])
  const live = useRef<Live>({
    order,
    boxes: new Map(),
    held: null,
    startTop: 0,
    startOffset: 0,
    dy: 0,
    y: 0,
    window: null,
    raf: 0,
  })
  live.current.order = order
  const calls = useRef({ onMove, onHold })
  calls.current = { onMove, onHold }

  const [api] = useState(() => {
    const boxesInOrder = () => {
      const { order: ids, boxes } = live.current
      return ids.map((id) => boxes.get(id) ?? { top: 0, height: 0 })
    }
    const update = () => {
      const now = live.current
      if (!now.held) return
      const boxes = boxesInOrder()
      const { from } = now.held
      // An open row over it may have closed since, so its place is read again each time
      const wanted = now.startTop + now.dy + (scroll.offset.current - now.startOffset)
      const last = boxes[boxes.length - 1]
      // The list got shorter than the place it was picked up from: it is let go in a moment
      if (!boxes[from]) return
      const top = Math.max(
        boxes[0].top,
        Math.min(wanted, last.top + last.height - boxes[from].height)
      )
      drag.set(top - boxes[from].top)
      const to = dropIndex(boxes, from, top)
      if (to === now.held.to) return
      now.held = { ...now.held, to }
      setHeld(now.held)
      selectionFeedback()
    }
    const tick = () => {
      const now = live.current
      if (!now.held) return
      const speed = now.window ? edgeSpeed(now.y, now.window) : 0
      if (speed !== 0) {
        const next = Math.max(0, scroll.offset.current + speed)
        scroll.ref.current?.scrollTo({ y: next, animated: false })
        update()
      }
      now.raf = requestAnimationFrame(tick)
    }
    const stop = () => {
      cancelAnimationFrame(live.current.raf)
      const was = live.current.held
      live.current.held = null
      setHeld(null)
      calls.current.onHold(false)
      return was
    }
    return {
      begin: (id: string) => {
        const now = live.current
        const from = now.order.indexOf(id)
        if (now.held || from < 0) return
        now.held = { id, from, to: from }
        now.startTop = now.boxes.get(id)?.top ?? 0
        now.startOffset = scroll.offset.current
        now.dy = 0
        now.window = null
        const node = scroll.ref.current as unknown as HostInstance | null
        node?.measureInWindow?.((_x, top, _width, height) => {
          now.window = { top, bottom: top + height }
          now.y = (top + top + height) / 2
        })
        drag.set(0)
        setHeld(now.held)
        selectionFeedback()
        calls.current.onHold(true)
        now.raf = requestAnimationFrame(tick)
      },
      move: (dy: number, y: number) => {
        live.current.dy = dy
        live.current.y = y
        update()
      },
      end: () => {
        const was = stop()
        if (was && was.to !== was.from) calls.current.onMove(was.id, was.to - was.from)
      },
      cancel: () => void stop(),
      isHolding: () => live.current.held !== null,
      place: (id: string, box: RowBox) => {
        live.current.boxes.set(id, box)
        update()
      },
    }
  })

  // A held row that left the workout (another phone, a new plan) is let go
  useEffect(() => {
    const { held: now } = live.current
    if (now && order[now.from] !== now.id) api.cancel()
  }, [order, api])
  useEffect(() => () => cancelAnimationFrame(live.current.raf), [])

  // A phone's browser would scroll the page under a held row. Only a listener that was
  // there before the touch, and isn't passive, can stop it.
  useEffect(() => {
    if (Platform.OS !== 'web') return
    const keepStill = (event: TouchEvent) => {
      if (api.isHolding() && event.cancelable) event.preventDefault()
    }
    document.addEventListener('touchmove', keepStill, { passive: false })
    return () => document.removeEventListener('touchmove', keepStill)
  }, [api])

  const isFirstPaint = useRef(true)
  useEffect(() => {
    isFirstPaint.current = false
  }, [])
  const heldHeight = held ? (live.current.boxes.get(held.id)?.height ?? 0) : 0

  return (
    <>
      {rows.map((row, i) => (
        <MovableRow
          key={row.id}
          id={row.id}
          name={nameOf(row)}
          drag={drag}
          isHeld={held?.id === row.id}
          isDragging={held !== null}
          shift={held ? shiftFor(i, held) * heldHeight : 0}
          still={still}
          isNew={!isFirstPaint.current}
          api={api}
          onStep={onMove}
        >
          {(grip) => renderRow(row, grip, held?.id === row.id)}
        </MovableRow>
      ))}
    </>
  )
}

interface DragApi {
  begin: (id: string) => void
  move: (dy: number, y: number) => void
  end: () => void
  cancel: () => void
  isHolding: () => boolean
  place: (id: string, box: RowBox) => void
}

function MovableRow({
  id,
  name,
  drag,
  isHeld,
  isDragging,
  shift,
  still,
  isNew,
  api,
  onStep,
  children,
}: {
  id: string
  name: string
  drag: SharedValue<number>
  isHeld: boolean
  isDragging: boolean
  /** How far it stands aside for the held row. */
  shift: number
  still: boolean
  isNew: boolean
  api: DragApi
  onStep: (id: string, by: number) => void
  children: (grip: ReactNode) => ReactNode
}) {
  const roles = useSystemRoles()
  // Dropped, a row is at once where the list puts it. Gliding there would start from its old place
  const wasDragging = useRef(false)
  const glides = !still && !isDragging && !wasDragging.current
  useEffect(() => {
    wasDragging.current = isDragging
  }, [isDragging])

  // Always on: a browser keeps the last offset of a style that is taken away
  const moved = useAnimatedStyle(
    () => ({
      transform: [
        {
          translateY: isHeld
            ? drag.get()
            : still || !isDragging
              ? shift
              : withTiming(shift, MAKE_ROOM),
        },
      ],
    }),
    [isHeld, isDragging, shift, still]
  )
  const hold = useHold(id, api)
  const step = (by: 1 | -1) => onStep(id, by)

  return (
    <Animated.View
      onLayout={({ nativeEvent: { layout } }: LayoutChangeEvent) =>
        api.place(id, { top: layout.y, height: layout.height })
      }
      layout={glides ? GLIDE : undefined}
      exiting={still ? undefined : LEAVE}
      style={[moved, { zIndex: isHeld ? 1 : 0 }]}
      testID={`workout-row-${id}`}
    >
      <Arrive still={still || !isNew} from={0} rise={10} duration={240}>
        <View {...hold.panHandlers}>
          {children(
            <Pressable
              onLongPress={hold.onLongPress}
              onPressOut={hold.onPressOut}
              delayLongPress={HOLD_MS}
              accessibilityRole="button"
              accessibilityLabel={`Move ${name}`}
              accessibilityHint="Hold and drag, or move it up or down"
              accessibilityActions={[
                { name: 'moveUp', label: 'Move up' },
                { name: 'moveDown', label: 'Move down' },
              ]}
              onAccessibilityAction={({ nativeEvent }) =>
                step(nativeEvent.actionName === 'moveUp' ? -1 : 1)
              }
              {...arrowKeys(step)}
              style={GRIP}
              testID={`workout-row-${id}-grip`}
            >
              <YStack aria-hidden pointerEvents="none" opacity={MUTED_OPACITY}>
                <GripVertical size={16} color={roles.words} />
              </YStack>
            </Pressable>
          )}
        </View>
      </Arrive>
    </Animated.View>
  )
}

/** A browser's arrow keys move the row, as the screen reader's actions do. */
const arrowKeys = (step: (by: 1 | -1) => void) =>
  Platform.OS === 'web'
    ? ({
        onKeyDown: (event: { key: string; preventDefault: () => void }) => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
          event.preventDefault()
          step(event.key === 'ArrowUp' ? -1 : 1)
        },
      } as object)
    : null

const GRIP = {
  width: GRIP_WIDTH,
  alignSelf: 'stretch',
  alignItems: 'center',
  justifyContent: 'center',
  ...(Platform.OS === 'web'
    ? { cursor: 'grab', userSelect: 'none', WebkitTouchCallout: 'none' }
    : null),
} as ViewStyle

/**
 * The hold: the grip hears the long press, and the next move takes the touch
 * from it (capture phase), so the finger carries the row on. The handlers sit on
 * a view around the grip that stays mounted all through.
 */
function useHold(id: string, api: DragApi) {
  const [hold] = useState(() => {
    const state = { isArmed: false, isTaken: false }
    const finish = (how: () => void) => () => {
      if (!state.isArmed) return
      state.isArmed = false
      state.isTaken = false
      how()
    }
    const { panHandlers } = PanResponder.create({
      onMoveShouldSetPanResponderCapture: () => state.isArmed,
      onPanResponderGrant: () => {
        state.isTaken = true
      },
      onPanResponderMove: (_, { dy, moveY }) => api.move(dy, moveY),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: finish(api.end),
      onPanResponderTerminate: finish(api.cancel),
    })
    return {
      panHandlers,
      onLongPress: () => {
        state.isArmed = true
        state.isTaken = false
        api.begin(id)
      },
      // Let go without a move after the hold: the grip ends it. Once the move took the
      // touch, the release above does
      onPressOut: () => {
        setTimeout(() => {
          if (!state.isTaken) finish(api.end)()
        }, 0)
      },
    }
  })
  return hold
}
