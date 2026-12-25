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
import {
  BumpPlay,
  DropPlay,
  PourPlay,
  type FinishEvents,
  type FinishFigure,
  type FinishKind,
  type FinishPlay,
  type FinishRoom,
} from '../../lib/finish'
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import { hitFeedback, selectionFeedback } from '../../lib/haptics'
import { captureBoundaryError } from '../../lib/sentry'
import type { Scheme } from '../../lib/sportTokens'
import { ReplayMask } from '../ReplayMask'
import { loadWebGPU } from '../exercise-figure/loadWebGPU'
import { FinishCanvas } from './FinishCanvas'

/** How much chalk one hit throws. A phone runs JavaScript slower than a browser does. */
const GRAINS = Platform.OS === 'web' ? 5200 : 3600
const PLAYS: Record<
  FinishKind,
  (room: FinishRoom, events: FinishEvents, athlete: Athlete) => FinishPlay
> = {
  bump: (room, events) => new BumpPlay(room, GRAINS, events),
  drop: (room, events) => new DropPlay(room, GRAINS, events),
  pour: (room, events) => new PourPlay(room, events),
  // The athlete and the jar are loaded only for who gets them
  jar: (room, events, athlete) => {
    const { JarPlay } =
      require('../../lib/liveMoves/jarPlay') as typeof import('../../lib/liveMoves/jarPlay')
    return new JarPlay(room, athlete, events)
  },
}
/** An athlete who can't be drawn by now makes way for the Bump. */
const ATHLETE_WAIT_MS = 2500
/** The longest step one frame takes: after a stall it carries on, it doesn't jump. */
const LONGEST_FRAME = 0.034
/** Waiting for it to start keeps to the clock, so a slow phone doesn't wait longer. */
const LONGEST_WAITING_FRAME = 0.25
/** Nor does the drink rise slower on one: it catches up, in steps no longer than a frame. */
const LONGEST_CATCH_UP = 0.15
/** Working out a frame should leave time to draw it. */
const FRAME_BUDGET_MS = 9
/** This many frames in a row over it, and there is less chalk. One pause is not a slow phone. */
const SLOW_FRAMES = 4

/** Drags here play with the picture, so the browser must not scroll the page with them. */
const NO_SCROLL = Platform.OS === 'web' ? ({ touchAction: 'none' } as ViewStyle) : null

/**
 * The picture at the end of a workout: two fists meet, a stuck jar opens, a
 * loaded bar breaks the floor, or a cooler of drink goes over. It plays once, buzzes on the hit and
 * comes to rest. Tapping plays it again and a finger wipes the chalk, turns the
 * lid, lifts the bar or sloshes the drink; nothing on screen says so. Where the
 * athlete can't be drawn, the Jar is the Bump.
 *
 * It fills its parent. `words` is where the words under it start and how much
 * of the bottom they take, or null until that is known.
 */
export function FinishPicture({
  kind: chosen,
  scheme,
  athlete = 'standard',
  words,
  hold = false,
  accessibilityLabel,
  onReady,
  testID,
}: {
  kind: FinishKind
  scheme: Scheme
  /** `athleteForGender` of the athlete's gender. It goes to the figure and nowhere else. */
  athlete?: Athlete
  words: { left: number; height: number } | null
  /** Now is not the time to celebrate: unless it has hit, it waits to start until it is. */
  hold?: boolean
  /** Left out, screen readers skip the picture. */
  accessibilityLabel?: string
  /** The words can show. False when it can't play, and there is no picture behind them. */
  onReady?: (drawn: boolean) => void
  testID?: string
}) {
  // The live setting once it answers; until then the one the app started with
  const startupStill = useStartupReducedMotion()
  const still = useReducedMotion() ?? startupStill
  const tone = useActiveSkinTone()
  // Done can leave before the hit, and the workout can stay mounted under Today
  const focused = useScreenFocused()
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [broken, setBroken] = useState(false)
  const [noAthlete, setNoAthlete] = useState(() => loadWebGPU() === null)
  const kind = chosen === 'jar' && noAthlete ? 'bump' : chosen
  const [figure, setFigure] = useState<FinishFigure | null>(null)
  /** Whether the athlete moves, and how often a still one changed. */
  const [live, setLive] = useState(false)
  const [version, setVersion] = useState(0)
  const play = useRef<FinishPlay | null>(null)
  const playing = useRef(kind)
  const drawRef = useRef<((play: FinishPlay) => void) | null>(null)
  /** Asks for frames again after a touch. Null while it isn't playing. */
  const wake = useRef<(() => void) | null>(null)
  const ready = useRef(onReady)
  const held = useRef(hold)
  useEffect(() => {
    ready.current = onReady
    held.current = hold
  }, [onReady, hold])

  useEffect(() => {
    if (!size?.width || !size.height || !words || broken) return
    const room = {
      width: size.width,
      height: Math.max(1, size.height - words.height),
      wordsHeight: words.height,
      wordsLeft: words.left,
    }
    if (playing.current !== kind) play.current = null
    playing.current = kind
    const scene = (play.current ??= PLAYS[kind](
      room,
      {
        // One already on its way when it is held still lands, but quietly
        onHit: () => {
          if (!held.current) hitFeedback()
        },
        onTouch: () => {
          if (!held.current) selectionFeedback()
        },
        onReady: () => ready.current?.(true),
      },
      athlete
    ))
    setFigure(scene.figure ?? null)
    let frame = 0
    let last = 0
    let failed = false
    let slow = 0

    /** The words and Done matter more than the picture, so a failed drawing only goes away. */
    const safely = (work: () => void) => {
      if (failed) return
      try {
        work()
      } catch (error) {
        failed = true
        setBroken(true)
        captureBoundaryError(error instanceof Error ? error : new Error(String(error)), {
          boundary: 'finish-picture',
        })
        ready.current?.(false)
      }
    }
    const tick = (at: number) =>
      safely(() => {
        frame = 0
        const began = performance.now()
        const longest = scene.waiting
          ? LONGEST_WAITING_FRAME
          : scene.dust
            ? LONGEST_FRAME
            : LONGEST_CATCH_UP
        const dt = last ? Math.min(longest, Math.max(0, at - last) / 1000) : 0
        last = at
        const steps = scene.dust ? 1 : Math.max(1, Math.ceil(dt / LONGEST_FRAME))
        let moving = true
        for (let i = 0; i < steps; i++) moving = scene.advance(dt / steps)
        drawRef.current?.(scene)
        // Only the frames with chalk in them say how the phone copes with it
        if (scene.dust?.moving) {
          slow = performance.now() - began > FRAME_BUDGET_MS ? slow + 1 : 0
          if (slow === SLOW_FRAMES) {
            scene.dust.thin()
            slow = 0
          }
        }
        setLive(moving)
        if (moving) frame = requestAnimationFrame(tick)
      })
    /** Draws the picture as it is, for as long as it holds still. */
    const holdStill = () => {
      drawRef.current?.(scene)
      setLive(false)
      setVersion((n) => n + 1)
    }

    safely(() => {
      scene.resize(room)
      if (!still) return
      scene.finish()
      holdStill()
      ready.current?.(true)
    })
    if (still) return
    if (!focused || (hold && scene.putOff())) {
      // In the colors of now, and without the finger it may never see lifted
      safely(holdStill)
      scene.cancel()
      return
    }
    const start = () => {
      if (frame || failed) return
      last = 0
      frame = requestAnimationFrame(tick)
    }
    wake.current = start
    start()
    return () => {
      wake.current = null
      cancelAnimationFrame(frame)
    }
  }, [broken, kind, size, words, still, focused, hold, scheme, tone, athlete])

  // A canvas that never comes must not leave the end of a workout empty
  const drawn = useRef(false)
  const waits = figure !== null
  useEffect(() => {
    if (!waits) return
    const timer = setTimeout(() => {
      if (!drawn.current) setNoAthlete(true)
    }, ATHLETE_WAIT_MS)
    return () => clearTimeout(timer)
  }, [waits])

  const touches = useCallback(
    (event: GestureResponderEvent, use: (on: FinishPlay, touch: NativeTouchEvent) => void) => {
      const on = play.current
      if (!on) return
      // Chalk in the air may still settle while it is held, but nothing plays again
      if (!wake.current || held.current) return on.cancel()
      for (const touch of event.nativeEvent.changedTouches) use(on, touch)
      wake.current()
    },
    []
  )
  const onDown = (event: GestureResponderEvent) =>
    touches(event, (on, t) => on.down(t.identifier, t.locationX, t.locationY, t.timestamp))
  const onUp = (event: GestureResponderEvent) => touches(event, (on, t) => on.up(t.identifier))

  const athleteOf = (canvas: { width: number; height: number }, of: FinishFigure) => {
    const { FinishAthlete } = require('./FinishAthlete') as typeof import('./FinishAthlete')
    return (
      <FinishAthlete
        {...canvas}
        figure={of}
        scheme={scheme}
        live={live}
        version={version}
        onShown={() => {
          drawn.current = true
          of.shown()
        }}
        onFailed={() => setNoAthlete(true)}
      />
    )
  }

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
        touches(event, (on, t) => on.move(t.identifier, t.locationX, t.locationY, t.timestamp))
      }
      onResponderEnd={onUp}
      onResponderRelease={onUp}
      onResponderTerminate={() => play.current?.cancel()}
    >
      {/* The fist is in the athlete's skin tone, which a replay never shows */}
      <ReplayMask style={StyleSheet.absoluteFill} pointerEvents="none">
        {size && !broken ? (
          <FinishCanvas {...size} scheme={scheme} tone={tone} drawRef={drawRef} />
        ) : null}
        {size && figure && kind === 'jar' && !broken ? athleteOf(size, figure) : null}
      </ReplayMask>
    </View>
  )
}
