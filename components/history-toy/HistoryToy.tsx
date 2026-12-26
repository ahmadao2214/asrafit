import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native'
import { useReducedMotion as useStartupReducedMotion } from 'react-native-reanimated'
import { useOutOfSight } from '../../hooks/useOutOfSight'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import { hitFeedback } from '../../lib/haptics'
import { toyId, toySport, toyWords } from '../../lib/historyToys/words'
import { captureBoundaryError } from '../../lib/sentry'
import type { Scheme } from '../../lib/sportTokens'
import { speaker } from '../../lib/toySound'
import { ExerciseFigure } from '../exercise-figure/ExerciseFigure'
import { loadWebGPU } from '../exercise-figure/loadWebGPU'
import { LanesMark } from '../loading/LanesMark'
import { NO_SCROLL, pictureTouches, type Fingers } from '../pictureTouches'
import { canUseWebgl, WebglToy } from './WebglToy'

type Toys = typeof import('../../lib/historyToys')
type ToyRenderer = typeof import('../../lib/historyToys/webgpuRenderer')
type Play = InstanceType<Toys['ToyPlay']>
type ToyPace = Play['pace']

/** The scenes load the first time one is shown: most athletes have a workout and never see them. */
const loadToys = () => require('../../lib/historyToys') as Toys
const loadRenderer = () => require('../../lib/historyToys/webgpuRenderer') as ToyRenderer

/** The renderer reads the scene itself, so the figure host's block of numbers stays empty. */
const NOTHING = new Float32Array(0)
/** The most of a wide or tall screen a scene fills, in points. */
const MAX_WIDTH = 480
const MAX_HEIGHT = 500
/** The still mark's share of the room it is in. */
const MARK_SHARE = 0.42

/**
 * Every frame runs on the thread that also hears taps, so a scene nobody plays with asks for half
 * as many. What moves in it then is slow.
 */
const MAX_FPS: Record<ToyPace, number | undefined> = { playing: 60, waiting: 30, still: undefined }

const report = (error: unknown) =>
  captureBoundaryError(error instanceof Error ? error : new Error(String(error)), {
    boundary: 'history-toy',
  })

/** `still`: there is no scene, only the sport's mark. `landed`: its joke has, until it is put back. */
export type ToyState = 'waiting' | 'landed' | 'still'

export interface HistoryToyProps {
  sport: string
  /** The athlete's position, event or style (an id in lib/positions). */
  position?: string | null
  scheme: Scheme
  onState: (state: ToyState) => void
  /** A finger has hold of the scene, so the page must not scroll with it. */
  onHeld: (held: boolean) => void
  testID: string
}

interface Size {
  width: number
  height: number
}

/** The athlete's playable scene, as large as the room it is given. */
export function HistoryToy(props: HistoryToyProps) {
  const { sport, position, scheme, testID } = props
  const [size, setSize] = useState<Size | null>(null)
  const measure = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    const width = Math.min(MAX_WIDTH, Math.round(layout.width))
    const height = Math.min(MAX_HEIGHT, Math.round(layout.height))
    if (!width || !height) return
    setSize((was) => (was?.width === width && was.height === height ? was : { width, height }))
  }
  return (
    <View style={styles.room} onLayout={measure} testID={testID}>
      {size ? (
        <View style={size}>
          <PlayedToy key={`${toyId(sport, position)} ${scheme}`} {...props} size={size} />
        </View>
      ) : null}
    </View>
  )
}

function PlayedToy({
  sport,
  position,
  scheme,
  onState,
  onHeld,
  testID,
  size,
}: HistoryToyProps & { size: Size }) {
  // The live setting once it answers; until then the one the app started with
  const startupReduced = useStartupReducedMotion()
  const calm = useReducedMotion() ?? startupReduced
  const focused = useScreenFocused()
  // A canvas that has had one kind of context can't have another, so each way to draw has its own
  const [how, setHow] = useState<'webgpu' | 'webgl' | 'still'>(() =>
    loadWebGPU() ? 'webgpu' : canUseWebgl() ? 'webgl' : 'still'
  )
  const giveUpOn = useCallback((failed: 'webgpu' | 'webgl', error: unknown) => {
    report(error)
    setHow(failed === 'webgpu' && canUseWebgl() ? 'webgl' : 'still')
  }, [])

  const { width, height } = size
  const [pace, setPace] = useState<ToyPace>('waiting')
  const live = pace !== 'still'
  const tell = useRef({ onState, onHeld })
  useEffect(() => {
    tell.current = { onState, onHeld }
  })

  const drawn = how !== 'still'
  const firstSize = useRef(size)
  // Reduce Motion turned on or off starts the scene over
  const play = useMemo<Play | null>(() => {
    if (!drawn) return null
    try {
      const { ToyPlay, toyFor } = loadToys()
      return new ToyPlay(toyFor(sport, position), firstSize.current, scheme, calm, {
        onPayoff: () => {
          hitFeedback()
          tell.current.onState('landed')
        },
        onRest: () => tell.current.onState('waiting'),
        onSound: speaker.play,
      })
    } catch (error) {
      report(error)
      return null
    }
  }, [drawn, sport, position, scheme, calm])
  // The offline line or a turned phone changes the room, and the scene goes on in it. Before the
  // canvas is set up again, which reads the new size
  useLayoutEffect(() => play?.resize(width, height), [play, width, height])
  useEffect(() => {
    if (play) setPace(play.pace)
    tell.current.onState(play ? 'waiting' : 'still')
    return () => tell.current.onHeld(false)
  }, [play])
  // A finger that lifts on another screen is never heard here
  useEffect(() => {
    if (focused) return
    play?.cancel()
    tell.current.onHeld(false)
  }, [focused, play])
  // Heard only while it is seen: not from another screen, and not from the background
  useOutOfSight(
    useCallback(() => {
      play?.hush()
      speaker.stop()
    }, [play])
  )

  /** Moves the scene on to `seconds` on the host's clock, which starts again after each rest. */
  const hostTime = useRef(0)
  const advanceTo = useCallback(
    (seconds: number) => {
      play?.advance(seconds - hostTime.current)
      hostTime.current = seconds
      if (play) setPace(play.pace)
      return NOTHING
    },
    [play]
  )
  const createRenderer = useMemo(
    () => (play && how === 'webgpu' ? loadRenderer().createToyRenderer(play.stage) : null),
    [play, how]
  )

  if (!play) return <StillMark sport={sport} scheme={scheme} size={size} testID={testID} />

  // An error in a touch would close the app on a phone: the still mark takes over instead
  const safely = (touch: () => void) => {
    try {
      touch()
    } catch (error) {
      report(error)
      setHow('still')
    }
  }
  const fingers: Fingers = {
    down: (id, x, y) => {
      speaker.touch()
      safely(() => play.down(id, x, y))
    },
    move: (id, x, y) => safely(() => play.move(id, x, y)),
    up: (id) => {
      // A browser counts a touch only once it lifts
      speaker.touch()
      safely(() => play.up(id))
    },
    cancel: () => safely(() => play.cancel()),
  }
  const touched = () => {
    tell.current.onHeld(play.held)
    setPace(play.pace)
  }
  return (
    <View
      style={[size, NO_SCROLL]}
      pointerEvents="box-only"
      {...pictureTouches(() => fingers, touched)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={toyWords(sport, position).picture}
      testID={`${testID}-play`}
    >
      {how === 'webgpu' && createRenderer ? (
        <ExerciseFigure
          createRenderer={createRenderer}
          getPacked={advanceTo}
          palette={null}
          width={width}
          height={height}
          paused={!live}
          maxFps={MAX_FPS[pace]}
          fallback={null}
          decorative
          onError={(error) => giveUpOn('webgpu', error)}
          testID={`${testID}-webgpu`}
        />
      ) : (
        <WebglToy
          stage={play.stage}
          width={width}
          height={height}
          running={live && focused}
          shown={focused}
          maxFps={MAX_FPS[pace]}
          advanceTo={advanceTo}
          onError={(error) => giveUpOn('webgl', error)}
        />
      )}
    </View>
  )
}

/** Where nothing can draw a scene: the sport's own mark, standing still. */
function StillMark({
  sport,
  scheme,
  size: { width, height },
  testID,
}: Pick<HistoryToyProps, 'sport' | 'scheme' | 'testID'> & { size: Size }) {
  return (
    <View style={{ width, height }} pointerEvents="none" testID={`${testID}-still`}>
      <LanesMark
        sport={toySport(sport)}
        scheme={scheme}
        width={width}
        height={height}
        size={Math.min(width, height) * MARK_SHARE}
        centerY={height / 2}
        still
      />
    </View>
  )
}

const styles = StyleSheet.create({
  room: { position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' },
})
