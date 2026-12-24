import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { PanResponder, Platform, View, type AccessibilityActionEvent } from 'react-native'
import type { createChalkPlayer } from '../../lib/exerciseFigure/chalk/player'
import { Supporting } from '../system'

/** Degrees the figure turns per point dragged: across a 280 pt figure is just over half a turn. */
const TURN_PER_POINT = 0.7
/** One step from a screen reader or an arrow key, degrees. */
const TURN_STEP = 45
/** How far a finger moves before the drag is read as a turn, points. */
const DRAG_START = 6

/** A turn as 0 to 359 degrees. */
export function wholeTurn(degrees: number): number {
  return ((Math.round(degrees) % 360) + 360) % 360
}

export interface FigureTurn {
  getPacked: (tSeconds: number) => Float32Array
  /** The angle now, degrees to the right of the teaching view. Read it outside render. */
  current: () => number
  /** Turn the figure to an angle. */
  to: (degrees: number) => void
  /** The drag ended: the angle a screen reader hears. */
  settle: () => void
  /** The settled angle, 0 to 359. */
  settled: number
  /** The athlete has turned this figure. */
  used: boolean
}

/**
 * The camera angle of one live figure. The animation loop reads it every frame, so a drag
 * renders nothing in React. A figure held still (Reduce Motion) has no loop: there each
 * change makes a new `getPacked`, which redraws the held frame.
 */
export function useFigureTurn(
  player: Pick<ReturnType<typeof createChalkPlayer>, 'packed' | 'prepareTurn'>,
  held: boolean,
  enabled: boolean
): FigureTurn {
  const angle = useRef({ player, degrees: 0 })
  const [shown, setShown] = useState({ player, held, degrees: 0, used: false })
  // Another exercise or athlete starts at its own teaching view
  if (angle.current.player !== player) angle.current = { player, degrees: 0 }
  if (shown.player !== player) setShown({ player, held, degrees: 0, used: false })
  // Reduce Motion turned on or off mid-drag: carry on from the angle on screen
  else if (shown.held !== held) setShown({ ...shown, held, degrees: angle.current.degrees })

  // The first turn measures the whole motion to frame it from every side. Do that once the
  // sheet has settled, so the first drag doesn't wait for it.
  useEffect(() => {
    if (!enabled) return
    const timer = setTimeout(player.prepareTurn, 600)
    return () => clearTimeout(timer)
  }, [player, enabled])

  const heldAngle = held ? shown.degrees : null
  const getPacked = useMemo(
    // The camera goes the other way round, so the side facing the athlete follows the finger
    () => (t: number) => player.packed(t, -(heldAngle ?? angle.current.degrees), held),
    [player, heldAngle, held]
  )
  const show = () => setShown({ player, held, degrees: angle.current.degrees, used: true })
  return {
    getPacked,
    current: () => angle.current.degrees,
    to: (degrees) => {
      angle.current.degrees = degrees
      if (held || !shown.used) show()
    },
    settle: show,
    settled: wholeTurn(shown.degrees),
    used: shown.used,
  }
}

/**
 * The touch area that turns a live figure. A sideways drag turns it; an up or down drag is
 * left to the sheet, so the page still scrolls from the figure. Screen readers and arrow
 * keys turn it in steps.
 */
export function FigureTurner({
  turn,
  label,
  children,
}: {
  turn: FigureTurn
  label: string
  children: ReactNode
}) {
  const latest = useRef(turn)
  latest.current = turn
  const from = useRef(0)
  const claimed = useRef(0)
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, { dx, dy }) => {
          claimed.current = dx - Math.sign(dx) * DRAG_START
          return Math.abs(dx) > DRAG_START && Math.abs(dx) > Math.abs(dy)
        },
        // PanResponder counts `dx` from here and skips the move that claimed the drag. A
        // fast drag can be that one move, so what it covered past the threshold counts.
        onPanResponderGrant: () => {
          from.current = latest.current.current() + claimed.current * TURN_PER_POINT
          latest.current.to(from.current)
        },
        onPanResponderMove: (_event, { dx }) =>
          latest.current.to(from.current + dx * TURN_PER_POINT),
        onPanResponderRelease: () => latest.current.settle(),
        onPanResponderTerminate: () => latest.current.settle(),
        // Once it is a turn, the sheet can't take the drag back to scroll or close
        onPanResponderTerminationRequest: () => false,
      }),
    []
  )
  const spoken = turn.settled === 0 ? 'Starting view' : `Turned ${turn.settled} degrees`
  const step = (by: number) => {
    turn.to(turn.current() + by)
    turn.settle()
  }
  const webProps =
    Platform.OS === 'web'
      ? {
          tabIndex: 0 as const,
          onKeyDown: (event: { key?: string; preventDefault?: () => void }) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
            event.preventDefault?.()
            step(event.key === 'ArrowRight' ? TURN_STEP : -TURN_STEP)
          },
        }
      : {}
  return (
    <View
      {...pan.panHandlers}
      {...webProps}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`${label} form demo`}
      accessibilityHint="Turns the figure"
      accessibilityValue={{ min: 0, max: 359, now: turn.settled, text: spoken }}
      // react-native-web reads only the aria-* spellings
      aria-valuemin={0}
      aria-valuemax={359}
      aria-valuenow={turn.settled}
      aria-valuetext={spoken}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(event: AccessibilityActionEvent) =>
        step(event.nativeEvent.actionName === 'decrement' ? -TURN_STEP : TURN_STEP)
      }
      // web: the browser keeps up and down for scrolling
      style={Platform.OS === 'web' ? ({ touchAction: 'pan-y', cursor: 'grab' } as object) : null}
      testID="exercise-demo-turn"
    >
      {children}
      {/* A turn can't be seen until it is tried: say it once, over the empty corner */}
      {turn.used ? null : (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, left: 0 }}
          testID="exercise-demo-turn-hint"
        >
          <Supporting>Drag to turn</Supporting>
        </View>
      )}
    </View>
  )
}
