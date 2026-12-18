import React from 'react'
import { Platform, Pressable } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { DAY_FULL, DAY_SHORT, WEEK_ORDER, daysSummary } from '../../../lib/firstRunStory'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import { Body, MUTED_OPACITY, Supporting, hexWithAlpha, systemRoles } from '../../system'
import type { EquipmentSetup } from '../../../lib/trainingEquipment'
import { TrainingEquipment } from '../../TrainingEquipment'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

/** Weekdays in Monday-first order mapped to `0 = Sunday … 6 = Saturday` (`completeIntake`). */
export const TRAINING_WEEKDAYS = WEEK_ORDER.map((day) => ({
  day,
  short: DAY_SHORT[day].slice(0, 1),
  full: DAY_FULL[day],
}))

export interface FirstRunDaysScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** Selected weekdays (`0 = Sunday … 6 = Saturday`). */
  trainingDays: readonly number[]
  onChangeTrainingDays: (next: number[]) => void
  equipmentSetup: EquipmentSetup
  onChangeEquipmentSetup: (next: EquipmentSetup) => void
  onContinue: () => void
  onBack?: () => void
  testID?: string
}

/**
 * First Run Step 3 of 5. Monday, Wednesday, and Friday start on.
 * A selected day is a marker outline, never a filled marker.
 * The last selected day stays on.
 */
export function FirstRunDaysScreen({
  sport,
  scheme,
  scorebug,
  trainingDays,
  onChangeTrainingDays,
  equipmentSetup,
  onChangeEquipmentSetup,
  onContinue,
  onBack,
  testID = 'first-run-days-screen',
}: FirstRunDaysScreenProps) {
  const slug = resolveSportSlug(sport)
  const roles = systemRoles(slug, scheme)
  const mutedColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const selectedSet = new Set(trainingDays)
  const summary = daysSummary(trainingDays)

  const toggleDay = (day: number) => {
    if (selectedSet.has(day)) {
      if (trainingDays.length === 1) return
      onChangeTrainingDays(trainingDays.filter((d) => d !== day))
      return
    }
    onChangeTrainingDays([...trainingDays, day].sort((a, b) => a - b))
  }

  return (
    <FirstRunShell
      sport={slug}
      scheme={scheme}
      step={3}
      scorebug={{ ...scorebug, trainingDays }}
      boardVariant="stage3"
      dayMarks={trainingDays}
      title="Which days can you train?"
      primaryLabel="Continue"
      onPrimaryPress={onContinue}
      primaryDisabled={trainingDays.length === 0}
      onBack={onBack}
      testID={testID}
    >
      <YStack gap="$4" items="center">
        <XStack gap="$1" width="100%" flexWrap="wrap" justify="center" testID="training-days-grid">
          {TRAINING_WEEKDAYS.map((item) => {
            const selected = selectedSet.has(item.day)
            const borderColor = selected ? roles.marker : mutedColor
            const labelColor = selected ? roles.marker : roles.words
            const lastDay = selected && trainingDays.length === 1

            return (
              <Pressable
                key={item.day}
                testID={`day-toggle-${item.day}`}
                accessibilityRole="button"
                accessibilityLabel={item.full}
                accessibilityState={{ selected }}
                accessibilityHint={lastDay ? 'Keep at least one day' : undefined}
                aria-pressed={selected}
                onPress={() => toggleDay(item.day)}
                style={({ pressed }) => ({
                  flexGrow: 1,
                  flexBasis: 44,
                  minWidth: 44,
                  minHeight: 88,
                  height: 88,
                  borderRadius: RADIUS_ROLES.container,
                  borderWidth: selected ? 2 : 1,
                  borderColor: String(borderColor),
                  backgroundColor: 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.78 : 1,
                  cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
                })}
              >
                <YStack items="center" justify="center" pointerEvents="none">
                  <Text
                    testID={`day-toggle-${item.day}-label`}
                    fontFamily="$body"
                    fontSize={TYPE_SCALE.section.size}
                    lineHeight={TYPE_SCALE.section.lineHeight}
                    fontWeight={selected ? '700' : '500'}
                    color={labelColor}
                    selectable={false}
                  >
                    {item.short}
                  </Text>
                </YStack>
              </Pressable>
            )
          })}
        </XStack>

        <YStack items="center" gap="$1">
          <Body numeric fontWeight="600" testID="training-days-summary">
            {summary.count}
          </Body>
          <Supporting testID="training-days-list">{summary.list}</Supporting>
        </YStack>
      </YStack>

      <YStack gap="$2">
        <YStack gap="$0.5">
          <Body fontWeight="600">Where do you usually train?</Body>
          <Supporting>You can change it for any workout.</Supporting>
        </YStack>
        <TrainingEquipment
          value={equipmentSetup}
          onChange={onChangeEquipmentSetup}
          testID="first-run-equipment"
        />
      </YStack>
    </FirstRunShell>
  )
}
