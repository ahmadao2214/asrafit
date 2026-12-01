import React from 'react'
import { View } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { figureClipForSlug } from '../../../lib/exerciseFigure/clips'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { ExerciseDemoFigure } from '../../exercise-figure/ExerciseDemoFigure'
import { useFigureInWorkout } from '../../exercise-figure/figureSwitch'
import { Caption, Divider, Supporting } from '../../system'
import { ListCard } from './TrainingParts'

/** Width of the live figure in the card, points. */
const FIGURE_WIDTH = 280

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
  if (!enabled || !figureClipForSlug(slug)) return null
  return (
    <ListCard testID={testID}>
      <YStack p="$4" gap="$2">
        <XStack justify="space-between" items="center">
          <Caption>Form demo</Caption>
          <Caption>Live</Caption>
        </XStack>
        <Divider sport={sport} scheme={scheme} />
        {/* the figure is drawn on its own paper, so it sits in a rounded tile */}
        <YStack items="center" pt="$2">
          <View style={{ borderRadius: 12, overflow: 'hidden' }}>
            <ExerciseDemoFigure
              slug={slug}
              width={FIGURE_WIDTH}
              showMeter={__DEV__}
              fallback={<Supporting>This device cannot draw the demo.</Supporting>}
            />
          </View>
        </YStack>
      </YStack>
    </ListCard>
  )
}
