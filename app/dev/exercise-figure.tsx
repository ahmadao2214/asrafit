import { useMemo, useRef, useState } from 'react'
import { PanResponder, ScrollView, View } from 'react-native'
import { Redirect, Stack } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, XStack, YStack } from 'tamagui'
import { MOTION_BASE64 } from '../../assets/exercise-figure'
import {
  ExerciseFigure,
  type ExerciseFigureInfo,
} from '../../components/exercise-figure/ExerciseFigure'
import { FrameTimeMeter } from '../../components/exercise-figure/FrameTimeMeter'
import { createFrameMeter } from '../../components/exercise-figure/frameMeter'
import {
  setFigureInWorkout,
  useFigureInWorkout,
} from '../../components/exercise-figure/figureSwitch'
import { Body, Caption, numeric } from '../../components/Typography'
import { createFigurePlayer } from '../../lib/exerciseFigure/figurePlayer'
import { base64ToBytes } from '../../lib/exerciseFigure/motion'
import { loadPropSdf } from '../../lib/exerciseFigure/props'
import { createFigureRenderer } from '../../lib/exerciseFigure/renderer/createFigureRenderer'

/** Exercise-card width, points. */
const FIGURE_SIZE = 330
const CLIPS = [
  { id: 'goblet', label: 'Goblet squat' },
  { id: 'lunge', label: 'Reverse lunge' },
  { id: 'rdl', label: 'RDL' },
  { id: 'plank', label: 'Plank' },
  { id: 'wgs', label: 'Stretch' },
] as const
type ClipId = (typeof CLIPS)[number]['id']
/** Degrees the camera turns per point of horizontal drag. */
const TURN_PER_POINT = 0.6

/**
 * Development only: the runtime exercise figure, drawn live from a motion file, with a
 * frame-time readout. Drag sideways to turn the camera. It sits outside the route groups, so
 * no auth guard applies; release builds send it to the root.
 */
export default function ExerciseFigureDevRoute() {
  if (!__DEV__) return <Redirect href="/" />
  return <ExerciseFigureDevScreen />
}

function ExerciseFigureDevScreen() {
  const insets = useSafeAreaInsets()
  const [meter] = useState(() => createFrameMeter(120))
  const [info, setInfo] = useState<ExerciseFigureInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [clip, setClip] = useState<ClipId>('goblet')
  const inWorkout = useFigureInWorkout()

  const player = useMemo(() => createFigurePlayer(base64ToBytes(MOTION_BASE64[clip])), [clip])
  const propSdf = useMemo(() => loadPropSdf(player.motion.consts.prop), [player])
  const bytes = useMemo(() => base64ToBytes(MOTION_BASE64[clip]).length, [clip])
  // the approved frame's shape: square, except the plank's 2:1
  const figureHeight = Math.round(FIGURE_SIZE / player.motion.consts.camera.aspect)

  // The camera angle lives outside React state: the draw loop reads it every frame.
  const azimuth = useRef(0)
  const dragFrom = useRef(0)
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) =>
          Math.abs(g.dx) > 4 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          dragFrom.current = azimuth.current
        },
        onPanResponderMove: (_e, g) => {
          azimuth.current = dragFrom.current + g.dx * TURN_PER_POINT
        },
        onPanResponderTerminationRequest: () => false,
      }),
    []
  )
  const getPacked = useMemo(() => (t: number) => player.packed(t, azimuth.current), [player])

  return (
    <>
      {/* no back-swipe here: a sideways drag turns the camera */}
      <Stack.Screen
        options={{ title: 'Exercise figure (dev)', headerShown: true, gestureEnabled: false }}
      />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        <YStack
          flex={1}
          items="center"
          gap="$4"
          px="$4"
          pt="$4"
          pb={insets.bottom + 16}
          bg="$background"
        >
          <View {...pan.panHandlers} testID="exercise-figure-drag">
            <ExerciseFigure
              createRenderer={createFigureRenderer}
              getPacked={getPacked}
              propSdf={propSdf}
              width={FIGURE_SIZE}
              height={figureHeight}
              meter={meter}
              onReady={setInfo}
              onError={(e) => setError(e.message)}
            />
          </View>
          <XStack gap="$2" flexWrap="wrap" justify="center">
            {CLIPS.map((c) => (
              <Button
                key={c.id}
                size="$3"
                opacity={c.id === clip ? 1 : 0.55}
                onPress={() => {
                  azimuth.current = 0
                  setClip(c.id)
                }}
                testID={`exercise-figure-clip-${c.id}`}
              >
                {c.label}
              </Button>
            ))}
            <Button
              size="$3"
              onPress={() => {
                azimuth.current = 0
              }}
              testID="exercise-figure-reset"
            >
              Reset view
            </Button>
          </XStack>
          <Button
            size="$3"
            onPress={() => setFigureInWorkout(!inWorkout)}
            testID="exercise-figure-in-workout"
            accessibilityRole="switch"
            accessibilityState={{ checked: inWorkout }}
          >
            {inWorkout ? 'In workouts: on' : 'In workouts: off'}
          </Button>
          <YStack width={FIGURE_SIZE} gap="$2">
            <Caption style={numeric} testID="exercise-figure-motion">
              Motion file {bytes} bytes · loop {player.period.toFixed(2)} s · drag to turn
            </Caption>
            <FrameTimeMeter meter={meter} />
            {info ? (
              <Caption style={numeric} testID="exercise-figure-info">
                {info.pixelWidth}×{info.pixelHeight} px @{info.pixelRatio}x · {info.format} ·{' '}
                {info.adapter}
              </Caption>
            ) : null}
            {error ? <Body color="$red10">{error}</Body> : null}
          </YStack>
        </YStack>
      </ScrollView>
    </>
  )
}
