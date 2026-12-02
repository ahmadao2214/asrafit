import React, { useState, type ReactNode } from 'react'
import { Pressable, View, type LayoutChangeEvent } from 'react-native'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import { figureClipForSlug } from '../../../lib/exerciseFigure/clips'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { resolveSportSlug, sportTheme, type Scheme, type Sport } from '../../../lib/sportTokens'
import { ExerciseDemoFigure } from '../../exercise-figure/ExerciseDemoFigure'
import {
  setFigureTiming,
  useFigureInWorkout,
  useFigureTiming,
} from '../../exercise-figure/figureSwitch'
import { loadWebGPU } from '../../exercise-figure/loadWebGPU'
import { Caption, Divider, Supporting } from '../../system'
import { ListCard } from './TrainingParts'

/** Widest the live figure is drawn on Exercise detail, points. */
const CARD_FIGURE_WIDTH = 280
/**
 * Height of the figure's stage on Execute, points. Every lift gets the same stage, as wide as
 * the set rows, so the sets start at the same place whichever lift is showing. At 200 a
 * six-set lift keeps its sets and "Add set" above the button on a 390 x 844 pt phone.
 */
export const EXECUTE_STAGE_HEIGHT = 200

/**
 * The board the figure is drawn on: the scheme's instrument background (#110c08 on the
 * Chalkboard, #fdf7f1 on the Whiteboard). The figure's palette clears to the same colour, so
 * the stage and the canvas read as one surface.
 */
export function figureBoardHex(sport: Sport | string, scheme: Scheme): string {
  return sportTheme(resolveSportSlug(sport), scheme).instrumentBackground.hex
}

/** True while an exercise's live form demo can be shown: the development switch is on and the exercise has a motion. */
function useHasLiveDemo(slug: string | null | undefined): boolean {
  const enabled = useFigureInWorkout()
  return enabled && figureClipForSlug(slug) !== null
}

/**
 * The live figure in a rounded tile on the athlete's board colour, as wide as the room it
 * is given and `maxWidth` at most. A narrow phone gets a narrower figure.
 */
function DemoFigureTile({
  slug,
  sport,
  scheme,
  maxWidth,
  fallback,
  showMeter,
  testID,
}: {
  slug: string | null | undefined
  sport: Sport | string
  scheme: Scheme
  maxWidth: number
  fallback: ReactNode
  showMeter?: boolean
  testID: string
}) {
  // the room on offer, known after the first layout
  const [room, setRoom] = useState<number | null>(null)
  const onLayout = (event: LayoutChangeEvent) => setRoom(Math.floor(event.nativeEvent.layout.width))
  return (
    <YStack items="center" onLayout={onLayout} testID={`${testID}-room`}>
      {room !== null && room > 0 ? (
        <View
          style={{
            borderRadius: 12,
            overflow: 'hidden',
            backgroundColor: figureBoardHex(sport, scheme),
          }}
          testID={`${testID}-tile`}
        >
          <ExerciseDemoFigure
            slug={slug}
            sport={sport}
            scheme={scheme}
            width={Math.min(maxWidth, room)}
            showMeter={showMeter}
            fallback={fallback}
          />
        </View>
      ) : null}
    </YStack>
  )
}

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
  if (!useHasLiveDemo(slug)) return null
  return (
    <ListCard testID={testID}>
      <YStack p="$4" gap="$2">
        <XStack justify="space-between" items="center">
          <Caption>Form demo</Caption>
        </XStack>
        <Divider sport={sport} scheme={scheme} />
        <YStack pt="$2">
          <DemoFigureTile
            slug={slug}
            sport={sport}
            scheme={scheme}
            maxWidth={CARD_FIGURE_WIDTH}
            showMeter={__DEV__}
            fallback={<Supporting>This device cannot draw the demo.</Supporting>}
            testID={testID}
          />
        </YStack>
      </YStack>
    </ListCard>
  )
}

/**
 * The live form demo on Execute, under the lift's name: the figure on a stage of the athlete's
 * board colour, as wide as the set rows and always `EXECUTE_STAGE_HEIGHT` tall. Like the card, it
 * appears only while the development switch is on and the exercise has a motion. Where the
 * figure cannot be drawn (no WebGPU, or a GPU error on this lift) it renders nothing at all,
 * not an empty stage: Execute stays the instrument it was, spacing included.
 */
export function ExecuteDemoFigure({
  slug,
  sport,
  scheme,
  testID = 'execute-demo',
}: {
  slug: string | null | undefined
  sport: Sport | string
  scheme: Scheme
  testID?: string
}) {
  const live = useHasLiveDemo(slug)
  // development: the GPU timing switch also shows the frame-time readout here, under the
  // figure (the stage grows to hold it)
  const timing = useFigureTiming()
  // the lift whose figure stopped on a GPU error. Moving to another lift forgets it, so the
  // next lift, and this one on a return visit, try again
  const [failedSlug, setFailedSlug] = useState<string | null>(null)
  if (failedSlug !== null && failedSlug !== slug) setFailedSlug(null)
  // the stage's width, known after the first layout
  const [room, setRoom] = useState<number | null>(null)
  if (!live || failedSlug === slug || !loadWebGPU()) return null
  return (
    <YStack
      height={timing ? undefined : EXECUTE_STAGE_HEIGHT}
      minH={EXECUTE_STAGE_HEIGHT}
      rounded={RADIUS_ROLES.container}
      overflow="hidden"
      items="center"
      justify="center"
      bg={figureBoardHex(sport, scheme) as ColorTokens}
      onLayout={(event: LayoutChangeEvent) => setRoom(Math.floor(event.nativeEvent.layout.width))}
      testID={`${testID}-room`}
    >
      {room !== null && room > 0 ? (
        <>
          <ExerciseDemoFigure
            slug={slug}
            sport={sport}
            scheme={scheme}
            width={room}
            maxHeight={EXECUTE_STAGE_HEIGHT}
            showMeter={timing}
            hideCanvasFromAccessibility
            fallback={null}
            onUnavailable={() => setFailedSlug(slug ?? null)}
          />
          {__DEV__ ? (
            <Pressable
              onPress={() => setFigureTiming(!timing)}
              hitSlop={8}
              style={{ position: 'absolute', top: 6, right: 8, opacity: 0.7 }}
              testID={`${testID}-timing`}
              accessibilityRole="switch"
              accessibilityState={{ checked: timing }}
            >
              <Caption>{timing ? 'GPU timing: on' : 'GPU timing: off'}</Caption>
            </Pressable>
          ) : null}
        </>
      ) : null}
    </YStack>
  )
}

/**
 * The lift's live form demo for Execute's `figure` slot, or undefined while the lift has none
 * (the development switch is off, or the exercise has no motion). With undefined Execute is
 * exactly the screen it is without this feature, as in every release build.
 */
export function useExecuteDemoFigure(
  slug: string | null | undefined,
  sport: Sport | string,
  scheme: Scheme
): ReactNode | undefined {
  return useHasLiveDemo(slug) ? (
    <ExecuteDemoFigure slug={slug} sport={sport} scheme={scheme} />
  ) : undefined
}
