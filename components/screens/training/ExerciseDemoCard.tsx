import React, { useState, type ReactNode } from 'react'
import { View, type LayoutChangeEvent } from 'react-native'
import { YStack, type ColorTokens } from 'tamagui'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { resolveSportSlug, sportTheme, type Scheme, type Sport } from '../../../lib/sportTokens'
import { ExerciseDemoFigure } from '../../exercise-figure/ExerciseDemoFigure'
import { useLiveDemo } from '../../exercise-figure/figureSwitch'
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

/**
 * True while this lift's live demo can be shown (`useLiveDemo`) and has not stopped on a GPU
 * error. `fail` records the error; moving to another lift forgets it, so the next lift, and
 * this one on a return visit, try again.
 */
function useDrawableDemo(slug: string | null | undefined): { live: boolean; fail: () => void } {
  const available = useLiveDemo(slug)
  const [failedSlug, setFailedSlug] = useState<string | null>(null)
  if (failedSlug !== null && failedSlug !== slug) setFailedSlug(null)
  return {
    live: available && failedSlug !== slug,
    fail: () => setFailedSlug(slug ?? null),
  }
}

/**
 * The live figure in a rounded tile on the athlete's board colour, as wide as the room it
 * is given and `maxWidth` at most. A narrow phone gets a narrower figure.
 */
function DemoFigureTile({
  slug,
  sport,
  scheme,
  athlete,
  maxWidth,
  turnLabel,
  onUnavailable,
  testID,
}: {
  slug: string | null | undefined
  sport: Sport | string
  scheme: Scheme
  athlete?: Athlete
  maxWidth: number
  turnLabel?: string
  onUnavailable: () => void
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
            // A figure that turns takes the drag across the whole row
            alignSelf: turnLabel === undefined ? 'auto' : 'stretch',
            backgroundColor: figureBoardHex(sport, scheme),
          }}
          testID={`${testID}-tile`}
        >
          <ExerciseDemoFigure
            slug={slug}
            sport={sport}
            scheme={scheme}
            athlete={athlete}
            width={Math.min(maxWidth, room)}
            fallback={null}
            turnLabel={turnLabel}
            onUnavailable={onUnavailable}
          />
        </View>
      ) : null}
    </YStack>
  )
}

export interface ExerciseDemoCardProps {
  onUnavailable?: () => void
  /** The exercise's slug. Exercises without a figure motion get no card. */
  slug: string | null | undefined
  sport: Sport | string
  scheme: Scheme
  /** Which athlete the figure draws (`athleteForGender`). Default `standard`. */
  athlete?: Athlete
  testID?: string
}

/**
 * The form demo on Exercise detail, drawn live: the runtime exercise figure
 * (`docs/exercise-figure/README.md`). It appears whenever the exercise has a motion and the
 * device can draw it (`useLiveDemo`). An unknown exercise, a device without WebGPU, or a GPU
 * error leaves no card at all, so the screen reads as it does without the demo.
 */
export function ExerciseDemoCard({
  slug,
  sport,
  scheme,
  athlete,
  turnLabel,
  testID = 'exercise-demo',
  onUnavailable,
}: ExerciseDemoCardProps & {
  /** The exercise's name. With it, a sideways drag turns the figure to see it from any side. */
  turnLabel?: string
}) {
  const { live, fail } = useDrawableDemo(slug)
  if (!live) return null
  return (
    <ListCard testID={testID}>
      {/* No caption: the figure says what it is, and the room keeps it whole on a phone */}
      <YStack p="$4">
        <DemoFigureTile
          slug={slug}
          sport={sport}
          scheme={scheme}
          athlete={athlete}
          maxWidth={CARD_FIGURE_WIDTH}
          turnLabel={turnLabel}
          onUnavailable={onUnavailable ?? fail}
          testID={testID}
        />
      </YStack>
    </ListCard>
  )
}

/**
 * The live form demo on Execute, under the lift's name: the figure on a stage of the athlete's
 * board colour, as wide as the set rows and always `EXECUTE_STAGE_HEIGHT` tall. Like the card, it
 * appears whenever the exercise has a motion and the device can draw it. Where the figure
 * cannot be drawn (no motion, no WebGPU, or a GPU error on this lift) it renders nothing at
 * all, not an empty stage: Execute stays the instrument it was, spacing included.
 */
export function ExecuteDemoFigure({
  slug,
  sport,
  scheme,
  athlete,
  testID = 'execute-demo',
  onUnavailable,
}: ExerciseDemoCardProps) {
  const { live, fail } = useDrawableDemo(slug)
  // the stage's width, known after the first layout
  const [room, setRoom] = useState<number | null>(null)
  if (!live) return null
  return (
    <YStack
      height={EXECUTE_STAGE_HEIGHT}
      rounded={RADIUS_ROLES.container}
      overflow="hidden"
      items="center"
      justify="center"
      bg={figureBoardHex(sport, scheme) as ColorTokens}
      onLayout={(event: LayoutChangeEvent) => setRoom(Math.floor(event.nativeEvent.layout.width))}
      testID={`${testID}-room`}
    >
      {room !== null && room > 0 ? (
        <ExerciseDemoFigure
          slug={slug}
          sport={sport}
          scheme={scheme}
          athlete={athlete}
          width={room}
          maxHeight={EXECUTE_STAGE_HEIGHT}
          hideCanvasFromAccessibility
          fallback={null}
          onUnavailable={onUnavailable ?? fail}
        />
      ) : null}
    </YStack>
  )
}

/**
 * The lift's live form demo for Execute's `figure` slot, or undefined while the lift has none
 * (no motion, no WebGPU on this device, or a developer turned the switch off). With undefined
 * Execute is exactly the screen it is without this feature.
 */
export function useExecuteDemoFigure(
  slug: string | null | undefined,
  sport: Sport | string,
  scheme: Scheme,
  onUnavailable?: () => void,
  athlete?: Athlete
): ReactNode | undefined {
  return useLiveDemo(slug) ? (
    <ExecuteDemoFigure
      slug={slug}
      sport={sport}
      scheme={scheme}
      athlete={athlete}
      onUnavailable={onUnavailable}
    />
  ) : undefined
}
