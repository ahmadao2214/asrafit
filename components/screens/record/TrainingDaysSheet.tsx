import React, { useEffect, useRef } from 'react'
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { XStack, YStack } from 'tamagui'
import type { TrainingDaysSheetState } from '../../../hooks/useTrainingDays'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { DAY_SHORT } from '../../../lib/firstRunStory'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { rowCaption, type ConflictChoice, type DayRow } from '../../../lib/trainingDaysSheet'
import { FeedbackError } from '../../feedback/FeedbackParts'
import {
  ActionButton,
  Body,
  Caption,
  ChoiceRow,
  MAX_FONT_SCALE,
  MUTED_OPACITY,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useFontScale,
  useSystemRoles,
} from '../../system'

const SLIDE_MS = 220
/** How long after the last tap the sheet scrolls to a question. */
export const SCROLL_AFTER_MS = 1000
const EASE = Easing.bezier(0.23, 1, 0.32, 1)

/** Row and tile sizes for a text size and the height the sheet has. */
export function weekLayout(sheetHeight: number, fontScale: number) {
  const scale = Math.min(Math.max(fontScale, 1), MAX_FONT_SCALE.running)
  // Taller rows on a tall phone, as long as a question still fits under them
  const roomy = Math.min(56, Math.floor((sheetHeight - 430 * scale) / 7))
  const row = Math.max(48, Math.ceil(40 * scale) + 8, roomy)
  return {
    row,
    tile: Math.max(52, Math.ceil(38 * scale) + 14),
    /** Too little room for the totals: one sentence takes their place. */
    tight: sheetHeight < 7 * row + 300 * scale,
  }
}

/** A workout in the list. It slides to its new day, so the athlete sees where it went. */
function Workout({
  workout,
  top,
  height,
  left,
  still,
  testID,
}: {
  workout: NonNullable<DayRow['workout']>
  top: number
  height: number
  left: number
  still: boolean
  testID: string
}) {
  const y = useSharedValue(top)
  useEffect(() => {
    y.set(still ? top : withTiming(top, { duration: SLIDE_MS, easing: EASE }))
  }, [top, still, y])
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }))
  const caption = rowCaption(workout)
  return (
    <Animated.View
      // The row's button says it
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden
      style={[
        {
          position: 'absolute',
          left,
          right: 0,
          top: 0,
          height,
          justifyContent: 'center',
          pointerEvents: 'none',
        },
        style,
      ]}
    >
      <Body fontWeight="500" numberOfLines={1} testID={testID}>
        {workout.name}
      </Body>
      {caption ? (
        <Caption numeric numberOfLines={1} testID={`${testID}-when`}>
          {caption}
        </Caption>
      ) : null}
    </Animated.View>
  )
}

function Week({
  rows,
  row,
  tile,
  onToggle,
  testID,
}: {
  rows: readonly DayRow[]
  row: number
  tile: number
  onToggle: (day: number) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const still = useReducedMotion() !== false
  const muted = String(hexWithAlpha(roles.words, MUTED_OPACITY))
  const chosen = rows.filter((r) => r.selected).length
  return (
    <YStack role="group" aria-label="Training days" testID={`${testID}-week`}>
      {rows.map(({ day, selected, spoken }) => (
        <Pressable
          key={day}
          testID={`${testID}-day-${day}`}
          accessibilityRole="button"
          accessibilityLabel={spoken}
          accessibilityState={{ selected }}
          accessibilityHint={selected && chosen === 1 ? 'Keep at least one day' : undefined}
          aria-pressed={selected}
          onPress={() => onToggle(day)}
          style={({ pressed }) => ({
            height: row,
            justifyContent: 'center',
            opacity: pressed ? 0.78 : 1,
            cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
          })}
        >
          <YStack
            width={tile}
            height={row - 4}
            rounded={RADIUS_ROLES.container}
            borderWidth={selected ? 2 : 1}
            borderColor={selected ? roles.marker : (muted as never)}
            items="center"
            justify="center"
            pointerEvents="none"
          >
            <Body
              fontWeight={selected ? '700' : '500'}
              color={selected ? roles.marker : roles.words}
              selectable={false}
            >
              {DAY_SHORT[day]}
            </Body>
          </YStack>
        </Pressable>
      ))}
      {rows.map(({ day, workout }, index) =>
        workout ? (
          <Workout
            key={workout.slot}
            workout={workout}
            top={index * row}
            height={row}
            left={tile + SPACE[3]}
            still={still}
            testID={`${testID}-workout-${day}`}
          />
        ) : null
      )}
    </YStack>
  )
}

export interface TrainingDaysSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  state: TrainingDaysSheetState
  onToggle: (day: number) => void
  onAnswer: (answer: ConflictChoice) => void
  onReask: (week: number) => void
  onSave: () => void
  testID?: string
}

/**
 * Change training days (#266): seven days in the order the first new week runs
 * through them, each chosen one with its workout and date, updated on every
 * tap. What a choice means comes from the server (hooks/useTrainingDays.ts).
 */
export function TrainingDaysSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  state,
  onToggle,
  onAnswer,
  onReask,
  onSave,
  testID = 'training-days-sheet',
}: TrainingDaysSheetProps) {
  const { words, question, locked, earlier, saving, note, retry } = state
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const fontScale = useFontScale()
  const snap = Math.min(94, Math.floor(100 * (1 - (insets.top + 8) / height)))
  const layout = weekLayout((height * snap) / 100 - insets.bottom, fontScale)
  const scroll = useRef<ScrollViewInstance | null>(null)

  // A question opens under the list, which can be below the fold. The sheet goes
  // to it once the taps stop, so no day moves away under a finger.
  const asked = question?.answer === null ? question.text : null
  const chosen = words.rows.map((row) => Number(row.selected)).join('')
  const still = useReducedMotion() !== false
  useEffect(() => {
    if (!asked) return
    const timer = setTimeout(
      () => scroll.current?.scrollToEnd({ animated: !still }),
      SCROLL_AFTER_MS
    )
    return () => clearTimeout(timer)
  }, [asked, chosen, still])

  // iOS has no live regions, so it is told; Android and web hear the ones below
  const heard = note ?? asked ?? words.gist
  useEffect(() => {
    if (open && heard && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(heard)
  }, [open, heard])

  // An open question comes before the totals, which depend on its answer
  const oneSentence = layout.tight || asked !== null
  const footer = (
    <>
      {/* Android reads both out from here. On web the note is an alert, which speaks
          for itself, so only the rest is in a live region. */}
      <YStack
        accessibilityLiveRegion={Platform.OS === 'web' ? undefined : 'polite'}
        testID={`${testID}-status`}
      >
        {note ? <FeedbackError testID={`${testID}-note`}>{note}</FeedbackError> : null}
        <YStack gap="$0.5" aria-live={Platform.OS === 'web' ? 'polite' : undefined}>
          {note ? null : oneSentence && words.gist ? (
            <Supporting numeric opacity={1} fontWeight="600" testID={`${testID}-gist`}>
              {words.gist}
            </Supporting>
          ) : layout.tight ? null : (
            words.totals.map(({ label, value }, i) => (
              <XStack key={i} justify="space-between" flexWrap="wrap" columnGap="$3">
                <Supporting numeric>{label}</Supporting>
                <Supporting
                  numeric
                  opacity={1}
                  fontWeight="600"
                  testID={`${testID}-total-${i === 0 ? 'week' : 'phase'}`}
                >
                  {value}
                </Supporting>
              </XStack>
            ))
          )}
        </YStack>
      </YStack>
      <ActionButton
        label={retry ? 'Try again' : words.save}
        onPress={onSave}
        disabled={!words.canSave}
        loading={saving}
        loadingLabel="Saving…"
        testID={`${testID}-save`}
      />
    </>
  )

  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SystemSheet
        open={open}
        onOpenChange={onOpenChange}
        sport={sport}
        scheme={scheme}
        title="Training days"
        snapPoints={[snap]}
        footer={footer}
        scrollViewRef={scroll}
        testID={testID}
        headerAction={
          <TextAction
            // A save under way goes on, so there is nothing left to cancel
            label={saving ? 'Close' : 'Cancel'}
            onPress={() => onOpenChange(false)}
            testID={`${testID}-cancel`}
          />
        }
      >
        <Supporting numeric testID={`${testID}-intro`}>
          {words.intro || ' '}
        </Supporting>
        <Week
          rows={words.rows}
          row={layout.row}
          tile={layout.tile}
          onToggle={onToggle}
          testID={testID}
        />
        {words.leaving ? (
          <YStack testID={`${testID}-leaving`}>
            <Body textDecorationLine="line-through" opacity={MUTED_OPACITY}>
              {words.leaving.names.join(', ')}
            </Body>
            <Caption numeric>{words.leaving.line}</Caption>
          </YStack>
        ) : null}
        {earlier.map((week) => (
          <TextAction
            key={week}
            label={`Change your answer for week ${week}`}
            onPress={() => onReask(week)}
            disabled={locked}
            testID={`${testID}-reask-${week}`}
          />
        ))}
        {question ? (
          <YStack
            gap="$2"
            role="radiogroup"
            aria-label={question.text}
            testID={`${testID}-question`}
          >
            <Supporting numeric opacity={1} fontWeight="600">
              {question.text}
            </Supporting>
            {question.options.map(({ answer, label, detail }) => (
              <ChoiceRow
                key={answer}
                label={label}
                supporting={detail}
                selected={question.answer === answer}
                onPress={() => onAnswer(answer)}
                disabled={locked}
                sport={sport}
                scheme={scheme}
                testID={`${testID}-answer-${answer}`}
              />
            ))}
          </YStack>
        ) : null}
        <YStack gap="$2">
          {words.notes.map((line) => (
            <Supporting key={line} numeric>
              {line}
            </Supporting>
          ))}
        </YStack>
      </SystemSheet>
    </SystemThemeProvider>
  )
}
