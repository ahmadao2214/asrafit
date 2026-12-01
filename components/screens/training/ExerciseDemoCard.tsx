import React, { useState } from 'react'
import { View, type LayoutChangeEvent } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { figureClipForSlug } from '../../../lib/exerciseFigure/clips'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { ExerciseDemoFigure } from '../../exercise-figure/ExerciseDemoFigure'
import { useFigureInWorkout } from '../../exercise-figure/figureSwitch'
import { Caption, Divider, Supporting } from '../../system'
import { ListCard } from './TrainingParts'

/** Widest the live figure is drawn in the card, points. A narrow card gets a narrower figure. */
const MAX_FIGURE_WIDTH = 280

export interface ExerciseDemoCardProps {
  /** The exercise's slug. Exercises without a figure motion get no card. */
  slug: string | null | undefined
  sport: Sport | string
  scheme: Scheme
  testID?: string
}

/**
 * The form demo on Exercise detail, drawn live: the runtime exercise figure
 * (`docs/exercise-figure/README.md`). It appears only while the figure's development switch is
 * on and the exercise has a motion, so the screen is unchanged for athletes.
 */
export function ExerciseDemoCard({
  slug,
  sport,
  scheme,
  testID = 'exercise-demo',
}: ExerciseDemoCardProps) {
  const enabled = useFigureInWorkout()
  // the room inside the card, known after its first layout
  const [room, setRoom] = useState<number | null>(null)
  if (!enabled || !figureClipForSlug(slug)) return null
  const onLayout = (event: LayoutChangeEvent) => setRoom(Math.floor(event.nativeEvent.layout.width))
  return (
    <ListCard testID={testID}>
      <YStack p="$4" gap="$2">
        <XStack justify="space-between" items="center">
          <Caption>Form demo</Caption>
        </XStack>
        <Divider sport={sport} scheme={scheme} />
        {/* the figure is drawn on its own paper, so it sits in a rounded tile */}
        <YStack items="center" pt="$2" onLayout={onLayout} testID={`${testID}-room`}>
          {room !== null && room > 0 ? (
            <View style={{ borderRadius: 12, overflow: 'hidden' }}>
              <ExerciseDemoFigure
                slug={slug}
                width={Math.min(MAX_FIGURE_WIDTH, room)}
                showMeter={__DEV__}
                fallback={<Supporting>This device cannot draw the demo.</Supporting>}
              />
            </View>
          ) : null}
        </YStack>
      </YStack>
    </ListCard>
  )
}
