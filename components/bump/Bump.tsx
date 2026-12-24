import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Platform,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type NativeTouchEvent,
  type ViewStyle,
} from 'react-native'
import { useReducedMotion as useStartupReducedMotion } from 'react-native-reanimated'
import { useActiveSkinTone } from '../../hooks/useFigureSkinTone'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import { BumpPlay } from '../../lib/bump'
import { hitFeedback } from '../../lib/haptics'
import { captureBoundaryError } from '../../lib/sentry'
import type { Scheme } from '../../lib/sportTokens'
import { ReplayMask } from '../ReplayMask'
import { BumpCanvas } from './BumpCanvas'

/** How much chalk one bump throws. A phone runs JavaScript slower than a browser does. */
const GRAINS = Platform.OS === 'web' ? 5200 : 3600
/** The longest step one frame takes: after a stall the fists carry on, they don't jump. */
const LONGEST_FRAME = 0.034
/** Waiting for the bump keeps to the clock, so a slow phone doesn't wait longer. */
const LONGEST_WAITING_FRAME = 0.25
/** Working out a frame should leave time to draw it. */
const FRAME_BUDGET_MS = 9
/** This many frames in a row over it, and there is less chalk. One pause is not a slow phone. */
const SLOW_FRAMES = 4

/** Drags here wipe chalk, so the browser must not scroll the page with them. */
const NO_SCROLL = Platform.OS === 'web' ? ({ touchAction: 'none' } as ViewStyle) : null

/**
 * The finish of a workout: the athlete's fist, in their skin tone, bumps the
 * coach's. It plays once, buzzes on the hit and comes to rest. Tapping bumps
 * again and a finger wipes the chalk; nothing on screen says so.
 *
 * It fills its parent. `words` is where the words under it start and how much
 * of the bottom they take, or null until that is known.
 */
export function Bump({
  scheme,
  words,
  hold = false,
  accessibilityLabel,
  onMet,
  testID,
}: {
  scheme: Scheme
  words: { left: number; height: number } | null
  /** Now is not the time to celebrate: the fists wait to meet until it is. */
  hold?: boolean
  /** Left out, screen readers skip the picture. */
  accessibilityLabel?: string
  /** The fists met, or the picture can't play. */
  onMet?: () => void
  testID?: string
}) {
  // The live setting once it answers; until then the one the app started with
  const startupStill = useStartupReducedMotion()
  const still = useReducedMotion() ?? startupStill
  const tone = useActiveSkinTone()
  // Done can leave before the hit, and the workout can stay mounted under Today
  const focused = useScreenFocused()
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const play = useRef<BumpPlay | null>(null)
  const drawRef = useRef<((play: BumpPlay) => void) | null>(null)
  /** Asks for frames again after a touch. Null while it isn't playing. */
  const wake = useRef<(() => void) | null>(null)
  const met = useRef(onMet)
  const held = useRef(hold)
  useEffect(() => {
    met.current = onMet
    held.current = hold
  }, [onMet, hold])

  useEffect(() => {
    if (!size || !words) return
    const room = {
      width: size.width,
      height: Math.max(1, size.height - words.height),
      wordsLeft: words.left,
    }
    const bump = (play.current ??= new BumpPlay(room, GRAINS, () => {
      // A swing already on its way when it is held still lands, but quietly
      if (!held.current) hitFeedback()
      met.current?.()
    }))
    let frame = 0
    let last = 0
    let broken = false
    let slow = 0

    /** The words and Done matter more than the picture, so a failed drawing only stops. */
    const safely = (work: () => void) => {
      if (broken) return
      try {
        work()
      } catch (error) {
        broken = true
        captureBoundaryError(error instanceof Error ? error : new Error(String(error)), {
          boundary: 'finish-bump',
        })
        met.current?.()
      }
    }
    const tick = (now: number) =>
      safely(() => {
        frame = 0
        const began = performance.now()
        const longest = bump.current === 'waiting' ? LONGEST_WAITING_FRAME : LONGEST_FRAME
        const dt = last ? Math.min(longest, Math.max(0, now - last) / 1000) : 0
        last = now
        const moving = bump.advance(dt)
        drawRef.current?.(bump)
        // Only the frames with chalk in them say how the phone copes with it
        if (bump.current === 'met') {
          slow = performance.now() - began > FRAME_BUDGET_MS ? slow + 1 : 0
          if (slow === SLOW_FRAMES) {
            bump.dust.thin()
            slow = 0
          }
        }
        if (moving) frame = requestAnimationFrame(tick)
      })

    safely(() => {
      bump.resize(room)
      if (!still) return
      bump.finish()
      drawRef.current?.(bump)
      met.current?.()
    })
    if (still) return
    if (!focused || (hold && bump.current === 'waiting')) {
      // In the colors of now, and without the finger it may never see lifted
      safely(() => drawRef.current?.(bump))
      bump.cancel()
      return
    }
    const start = () => {
      if (frame || broken) return
      last = 0
      frame = requestAnimationFrame(tick)
    }
    wake.current = start
    start()
    return () => {
      wake.current = null
      cancelAnimationFrame(frame)
    }
  }, [size, words, still, focused, hold, scheme, tone])

  const touches = useCallback(
    (event: GestureResponderEvent, use: (bump: BumpPlay, touch: NativeTouchEvent) => void) => {
      const bump = play.current
      if (!bump) return
      // Chalk in the air may still settle while it is held, but nothing bumps again
      if (!wake.current || held.current) return bump.cancel()
      for (const touch of event.nativeEvent.changedTouches) use(bump, touch)
      wake.current()
    },
    []
  )
  const onDown = (event: GestureResponderEvent) =>
    touches(event, (bump, t) => bump.down(t.identifier, t.locationX, t.locationY, t.timestamp))
  const onUp = (event: GestureResponderEvent) => touches(event, (bump, t) => bump.up(t.identifier))

  return (
    <View
      testID={testID}
      style={[StyleSheet.absoluteFill, NO_SCROLL]}
      onLayout={({ nativeEvent: { layout } }) =>
        setSize((was) =>
          was?.width === layout.width && was.height === layout.height
            ? was
            : { width: layout.width, height: layout.height }
        )
      }
      accessible={Boolean(accessibilityLabel)}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={onDown}
      onResponderStart={onDown}
      onResponderMove={(event) =>
        touches(event, (bump, t) => bump.move(t.identifier, t.locationX, t.locationY, t.timestamp))
      }
      onResponderEnd={onUp}
      onResponderRelease={onUp}
      onResponderTerminate={() => play.current?.cancel()}
    >
      {/* The fist is in the athlete's skin tone, which a replay never shows */}
      <ReplayMask style={StyleSheet.absoluteFill} pointerEvents="none">
        {size ? <BumpCanvas {...size} scheme={scheme} tone={tone} drawRef={drawRef} /> : null}
      </ReplayMask>
    </View>
  )
}
