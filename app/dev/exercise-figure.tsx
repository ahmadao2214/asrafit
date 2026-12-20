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
  useFigureInWorkout,
} from '../../components/exercise-figure/figureSwitch'
import { figureBoardHex } from '../../components/screens/training/ExerciseDemoCard'
import { Body, Caption, numeric } from '../../components/Typography'
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import { FIGURE_CLIP_BY_SLUG, FIGURE_KEY_PHASE } from '../../lib/exerciseFigure/clips'
import { createChalkPlayer } from '../../lib/exerciseFigure/chalk/player'
import { base64ToBytes } from '../../lib/exerciseFigure/motion'
import { chalkPalette } from '../../lib/exerciseFigure/chalk/palette'
import { loadPropSdf } from '../../lib/exerciseFigure/props'
import { ALL_SPORTS, type Scheme, type SportSlug } from '../../lib/sportTokens'

/** Exercise-card width, points. */
const FIGURE_SIZE = 330
const CLIPS = Object.keys(MOTION_BASE64).map((id) => ({
  id,
  label: id
    .replace(/^adapt_/, '')
    .replace(/_clean$/, '')
    .replace(/_/g, ' '),
}))
type ClipId = string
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
  // the app picks this from the athlete's gender; here it is a switch, to compare the two
  const [athlete, setAthlete] = useState<Athlete>('standard')
  const [targetHz, setTargetHz] = useState<'auto' | 60 | 120>('auto')
  const inWorkout = useFigureInWorkout()
  useEffect(() => {
    meter.setTargetMs(targetHz === 'auto' ? null : 1000 / targetHz)
  }, [targetHz, meter])
  const slug =
    Object.keys(FIGURE_CLIP_BY_SLUG).find((key) => FIGURE_CLIP_BY_SLUG[key] === clip) ?? clip
  const palette = useMemo(() => chalkPalette(slug, sport, scheme), [slug, sport, scheme])

  const player = useMemo(
    () => createChalkPlayer(clip, MOTION_BASE64[clip], { athlete }),
    [clip, athlete]
  )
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
              createRenderer={player.createRenderer}
              getPacked={getPacked}
              propSdf={propSdf}
              palette={palette}
              initialTime={initialTime}
              width={FIGURE_SIZE}
              height={figureHeight}
              meter={meter}
              timing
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
              onPress={() => setAthlete(athlete === 'standard' ? 'female' : 'standard')}
              testID="exercise-figure-athlete"
            >
              {`Athlete: ${athlete}`}
            </Button>
            <Button
              size="$3"
              onPress={() => setTargetHz(targetHz === 'auto' ? 60 : targetHz === 60 ? 120 : 'auto')}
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
