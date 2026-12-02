import { useEffect, useMemo, useRef, useState } from 'react'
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
  setFigureTiming,
  useFigureInWorkout,
  useFigureTiming,
} from '../../components/exercise-figure/figureSwitch'
import { figureBoardHex } from '../../components/screens/training/ExerciseDemoCard'
import { Body, Caption, numeric } from '../../components/Typography'
import { FIGURE_KEY_PHASE } from '../../lib/exerciseFigure/clips'
import { createFigurePlayer } from '../../lib/exerciseFigure/figurePlayer'
import { base64ToBytes } from '../../lib/exerciseFigure/motion'
import { deriveFigurePalette } from '../../lib/exerciseFigure/palette'
import { loadPropSdf } from '../../lib/exerciseFigure/props'
import { createFigureRenderer } from '../../lib/exerciseFigure/renderer/createFigureRenderer'
import { ALL_SPORTS, type Scheme, type SportSlug } from '../../lib/sportTokens'

/** Exercise-card width, points. */
const FIGURE_SIZE = 330
const CLIPS = [
  { id: 'goblet', label: 'Goblet squat' },
  { id: 'lunge', label: 'Reverse lunge' },
  { id: 'rdl', label: 'RDL' },
  { id: 'plank', label: 'Plank' },
  { id: 'wgs', label: 'Stretch' },
  { id: 'back_squat', label: 'Back squat' },
  { id: 'front_squat', label: 'Front squat' },
  { id: 'jump_squat', label: 'Jump squat' },
  { id: 'bench_press', label: 'Bench press' },
  { id: 'pull_up', label: 'Pull-up' },
  { id: 'inverted_row', label: 'Inverted row' },
  { id: 'hip_thrust', label: 'Hip thrust' },
  { id: 'trap_bar_deadlift', label: 'Trap bar DL' },
  { id: 'conventional_deadlift', label: 'Deadlift' },
  { id: 'kroc_row', label: 'Kroc row' },
  { id: 'push_press', label: 'Push press' },
  { id: 'overhead_press', label: 'Overhead press' },
  { id: 'db_shoulder_press', label: 'DB shoulder' },
  { id: 'single_leg_rdl', label: 'SL RDL' },
  { id: 'kickstand_rdl', label: 'Kickstand RDL' },
  { id: 'bulgarian_split_squat', label: 'Bulgarian SS' },
  { id: 'cossack_squat', label: 'Cossack squat' },
  { id: 'box_jump', label: 'Box jump' },
  { id: 'step_up', label: 'Step-up' },
  { id: 'kettlebell_swing', label: 'KB swing' },
  { id: 'woodchop', label: 'Woodchop' },
  { id: 'toes_to_bar', label: 'Toes to bar' },
  { id: 'hanging_leg_raise', label: 'Hanging leg raise' },
  { id: 'push_up', label: 'Push-up' },
  { id: 'dead_bug', label: 'Dead bug' },
  { id: 'glute_bridge', label: 'Glute bridge' },
  { id: 'single_leg_glute_bridge', label: 'SL glute bridge' },
  { id: 'hip_90_90', label: '90/90 hip' },
  { id: 'side_plank_hip_dip', label: 'Side plank dip' },
  { id: 'plank_shoulder_taps', label: 'Shoulder taps' },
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
  const [sport, setSport] = useState<SportSlug>('basketball')
  const [scheme, setScheme] = useState<Scheme>('chalkboard')
  const [targetHz, setTargetHz] = useState<'auto' | 60 | 120>('auto')
  const inWorkout = useFigureInWorkout()
  const timing = useFigureTiming()
  useEffect(() => {
    if (!timing) meter.clearPasses()
  }, [timing, meter])
  useEffect(() => {
    meter.setTargetMs(targetHz === 'auto' ? null : 1000 / targetHz)
  }, [targetHz, meter])
  const palette = useMemo(() => deriveFigurePalette(sport, scheme), [sport, scheme])

  const player = useMemo(() => createFigurePlayer(base64ToBytes(MOTION_BASE64[clip])), [clip])
  const propSdf = useMemo(
    () => loadPropSdf(player.motion.consts.prop) ?? loadPropSdf(player.motion.consts.prop2 ?? null),
    [player]
  )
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
  const initialTime = (FIGURE_KEY_PHASE[clip] ?? 0) * player.period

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
          <View
            {...pan.panHandlers}
            style={{
              backgroundColor: figureBoardHex(sport, scheme),
              borderRadius: 12,
              overflow: 'hidden',
            }}
            testID="exercise-figure-drag"
          >
            <ExerciseFigure
              createRenderer={createFigureRenderer}
              getPacked={getPacked}
              propSdf={propSdf}
              palette={palette}
              initialTime={initialTime}
              width={FIGURE_SIZE}
              height={figureHeight}
              meter={meter}
              timing={timing}
              onReady={setInfo}
              onError={(e) => setError(e.message)}
            />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 4 }}
            style={{ maxWidth: '100%' }}
          >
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
          </ScrollView>
          <XStack gap="$2" flexWrap="wrap" justify="center">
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
          <XStack gap="$2" flexWrap="wrap" justify="center">
            <Button
              size="$3"
              onPress={() =>
                setSport(ALL_SPORTS[(ALL_SPORTS.indexOf(sport) + 1) % ALL_SPORTS.length])
              }
              testID="exercise-figure-sport"
            >
              {`Sport: ${sport}`}
            </Button>
            <Button
              size="$3"
              onPress={() => setScheme(scheme === 'chalkboard' ? 'whiteboard' : 'chalkboard')}
              testID="exercise-figure-scheme"
            >
              {scheme === 'chalkboard' ? 'Chalkboard' : 'Whiteboard'}
            </Button>
            <Button
              size="$3"
              onPress={() => setFigureTiming(!timing)}
              testID="exercise-figure-timing"
              accessibilityRole="switch"
              accessibilityState={{ checked: timing }}
            >
              {timing ? 'GPU timing: on' : 'GPU timing: off'}
            </Button>
            <Button
              size="$3"
              onPress={() =>
                setTargetHz(targetHz === 'auto' ? 60 : targetHz === 60 ? 120 : 'auto')
              }
              testID="exercise-figure-target"
            >
              {targetHz === 'auto' ? 'Target: auto' : `Target: ${targetHz} Hz`}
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
