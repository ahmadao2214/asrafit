import React, { useEffect } from 'react'
import { AccessibilityInfo, Platform, Pressable, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Text, XStack, YStack } from 'tamagui'
import type { TrainingDaysSheetState } from '../../../hooks/useTrainingDays'
import { DAY_FULL, DAY_SHORT, WEEK_ORDER } from '../../../lib/firstRunStory'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../../lib/typeScale'
import { FeedbackError } from '../../feedback/FeedbackParts'
import {
  ActionButton,
  Body,
  MUTED_OPACITY,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useFontScale,
  useSystemRoles,
} from '../../system'

const TILE_HEIGHT = 64

/** The First Run's days question: seven tiles, Monday first, the chosen ones outlined. */
function DayTiles({
  days,
  disabled,
  onToggle,
  testID,
}: {
  days: readonly number[]
  /** A save is under way. */
  disabled: boolean
  onToggle: (day: number) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const muted = String(hexWithAlpha(roles.words, MUTED_OPACITY))
  return (
    <XStack gap="$1" role="group" aria-label="Training days" testID={`${testID}-days`}>
      {WEEK_ORDER.map((day) => {
        const selected = days.includes(day)
        return (
          <Pressable
            key={day}
            testID={`${testID}-day-${day}`}
            accessibilityRole="button"
            accessibilityLabel={DAY_FULL[day]}
            accessibilityState={{ selected, disabled }}
            accessibilityHint={selected && days.length === 1 ? 'Keep at least one day' : undefined}
            aria-pressed={selected}
            disabled={disabled}
            // Half the gap on each side, so a narrow phone's tiles are still 44 wide to a finger
            hitSlop={2}
            onPress={() => onToggle(day)}
            style={({ pressed }) => ({
              flex: 1,
              height: TILE_HEIGHT,
              borderRadius: RADIUS_ROLES.container,
              borderWidth: selected ? 2 : 1,
              // Makes up for the thinner border, so no tile changes width on a tap
              padding: selected ? 0 : 1,
              borderColor: selected ? String(roles.marker) : muted,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.78 : 1,
              cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
            })}
          >
            <Text
              fontFamily="$body"
              fontSize={TYPE_SCALE.section.size}
              lineHeight={TYPE_SCALE.section.lineHeight}
              fontWeight={selected ? '700' : '500'}
              color={selected ? roles.marker : roles.words}
              maxFontSizeMultiplier={MAX_FONT_SCALE.control}
              selectable={false}
              pointerEvents="none"
            >
              {DAY_SHORT[day].slice(0, 1)}
            </Text>
          </Pressable>
        )
      })}
    </XStack>
  )
}

export interface TrainingDaysSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  state: TrainingDaysSheetState
  onToggle: (day: number) => void
  onSave: () => void
  testID?: string
}

/**
 * Change training days (#266): the days, when they start, and Save. The
 * workouts are Program's to show (owner, 2026-12-22).
 */
export function TrainingDaysSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  state,
  onToggle,
  onSave,
  testID = 'training-days-sheet',
}: TrainingDaysSheetProps) {
  const { days, line, canSave, saving, note } = state
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const fontScale = useFontScale()
  // As tall as what is in it: the header, the tiles, the line and Save
  const scale = Math.min(Math.max(1, fontScale), MAX_FONT_SCALE.running)
  const content = 170 + 106 * scale + insets.bottom
  const snap = Math.min(90, Math.ceil((100 * content) / height))

  // iOS has no live regions, so it is told; Android and web hear the ones below
  const heard = note ?? line
  useEffect(() => {
    if (open && heard && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(heard)
  }, [open, heard])

  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SystemSheet
        open={open}
        onOpenChange={onOpenChange}
        sport={sport}
        scheme={scheme}
        title="Training days"
        snapPoints={[snap]}
        testID={testID}
        headerAction={
          <TextAction
            label="Close"
            onPress={() => onOpenChange(false)}
            testID={`${testID}-close`}
          />
        }
      >
        <DayTiles days={days} disabled={saving} onToggle={onToggle} testID={testID} />
        {/* On web the note is an alert, which speaks for itself. The line is there while
            empty, because a live region only says what changes in it. */}
        <YStack
          // The line's room, so Save doesn't move when it shows
          minH={24}
          accessibilityLiveRegion={Platform.OS === 'web' ? undefined : 'polite'}
          testID={`${testID}-status`}
        >
          {note ? (
            <FeedbackError testID={`${testID}-note`}>{note}</FeedbackError>
          ) : (
            <Body
              numeric
              fontWeight="600"
              text="center"
              aria-live={Platform.OS === 'web' ? 'polite' : undefined}
              testID={`${testID}-line`}
            >
              {line}
            </Body>
          )}
        </YStack>
        <ActionButton
          label="Save"
          onPress={onSave}
          disabled={!canSave}
          loading={saving}
          loadingLabel="Saving…"
          testID={`${testID}-save`}
        />
      </SystemSheet>
    </SystemThemeProvider>
  )
}
