import { useState } from 'react'
import { ScrollView } from 'react-native'
import { Redirect, Stack } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import { ExerciseFigure, type ExerciseFigureInfo } from '../../components/exercise-figure/ExerciseFigure'
import { FrameTimeMeter } from '../../components/exercise-figure/FrameTimeMeter'
import { createFrameMeter } from '../../components/exercise-figure/frameMeter'
import { Body, Caption, numeric } from '../../components/Typography'
import {
  createPlaceholderRenderer,
  placeholderPacked,
} from '../../lib/exerciseFigure/renderer/placeholderRenderer'

/** Exercise-card width, points. */
const FIGURE_SIZE = 330

/**
 * Development only: the runtime exercise figure on the placeholder renderer,
 * with a frame-time readout. Open with `wanderfit://dev/exercise-figure`. It
 * sits outside the route groups, so no auth guard applies; release builds
 * send it to the root.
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

  return (
    <>
      <Stack.Screen options={{ title: 'Exercise figure (dev)', headerShown: true }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        <YStack flex={1} items="center" gap="$4" px="$4" pt="$4" pb={insets.bottom + 16} bg="$background">
          <ExerciseFigure
            createRenderer={createPlaceholderRenderer}
            getPacked={placeholderPacked}
            width={FIGURE_SIZE}
            height={FIGURE_SIZE}
            meter={meter}
            onReady={setInfo}
            onError={(e) => setError(e.message)}
          />
          <YStack width={FIGURE_SIZE} gap="$2">
            <FrameTimeMeter meter={meter} />
            {info ? (
              <Caption style={numeric} testID="exercise-figure-info">
                {info.pixelWidth}×{info.pixelHeight} px @{info.pixelRatio}x · {info.format} · {info.adapter}
              </Caption>
            ) : null}
            {error ? <Body color="$red10">{error}</Body> : null}
          </YStack>
        </YStack>
      </ScrollView>
    </>
  )
}
