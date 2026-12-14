import React from 'react'
import { Platform, Pressable, TextInput } from 'react-native'
import { Text, XStack, YStack } from 'tamagui'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../../lib/typeScale'
import {
  EFFORT_LABELS,
  ENERGY_LABELS,
  type EffortLabel,
  type EnergyLabel,
} from '../../../lib/reassessmentFlow'
import type { PhaseName } from '../../../lib/todayScorebug'
import {
  ActionButton,
  ChoiceRow,
  MUTED_OPACITY,
  Overline,
  hexWithAlpha,
  systemRoles,
} from '../../system'
import { RecordShell } from './RecordShell'

export const EFFORT_CHOICES = EFFORT_LABELS
export type EffortChoice = EffortLabel

export const ENERGY_CHOICES = ENERGY_LABELS
export type EnergyChoice = EnergyLabel

function slugOf(label: string): string {
  return label.toLowerCase().replace(/\s+/g, '-')
}

export interface CheckInScreenProps {
  sport: Sport | string
  scheme: Scheme
  /** The phase whose block just ended. Default Build. */
  phase?: PhaseName
  /** Weeks in that block, for `Week 4 of 4 is done.` Null leaves the week out. Default 4. */
  weeksInBlock?: number | null
  effort: EffortChoice | null
  energy: EnergyChoice | null
  notes?: string
  onChangeEffort: (effort: EffortChoice) => void
  onChangeEnergy: (energy: EnergyChoice) => void
  onChangeNotes?: (notes: string) => void
  onContinue?: () => void
  onBack?: () => void
  testID?: string
}

/** The line under the check-in title. */
export function checkInSupporting(weeksInBlock: number | null): string {
  if (weeksInBlock && weeksInBlock > 0) {
    return `Week ${weeksInBlock} of ${weeksInBlock} is done. Tell us how the phase went.`
  }
  return 'Tell us how the phase went.'
}

/**
 * Check-in (DESIGN.md: Instrument). How the phase felt and energy level.
 * A chosen item uses `marker` as its stroke and label, never a filled face.
 * One filled button to continue. No play.
 */
export function CheckInScreen({
  sport,
  scheme,
  phase = 'Build',
  weeksInBlock = 4,
  effort,
  energy,
  notes = '',
  onChangeEffort,
  onChangeEnergy,
  onChangeNotes,
  onContinue,
  onBack,
  testID = 'check-in',
}: CheckInScreenProps) {
  const roles = systemRoles(sport, scheme)
  const mutedColor = hexWithAlpha(roles.words, MUTED_OPACITY)

  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      title={`How did ${phase} feel?`}
      supporting={checkInSupporting(weeksInBlock)}
      onBack={onBack}
      contextLabel={`${phase} · Step 1 of 3`}
      testID={testID}
      footer={
        <ActionButton
          label="Continue"
          onPress={onContinue}
          disabled={effort === null || energy === null}
          testID={`${testID}-continue`}
        />
      }
    >
      <YStack gap="$2" role="radiogroup" accessibilityLabel="Effort" testID={`${testID}-effort`}>
        {EFFORT_CHOICES.map((choice) => (
          <ChoiceRow
            key={choice}
            label={choice}
            selected={effort === choice}
            onPress={() => onChangeEffort(choice)}
            sport={sport}
            scheme={scheme}
            testID={`${testID}-effort-${slugOf(choice)}`}
          />
        ))}
      </YStack>

      <YStack gap="$2">
        <Overline>Energy level</Overline>
        <XStack
          gap="$2"
          role="radiogroup"
          accessibilityLabel="Energy level"
          testID={`${testID}-energy`}
        >
          {ENERGY_CHOICES.map((choice) => {
            const selected = energy === choice
            const borderColor = selected ? roles.marker : mutedColor
            const labelColor = selected ? roles.marker : roles.words
            const webProps =
              Platform.OS === 'web'
                ? ({
                    tabIndex:
                      selected || (energy === null && choice === ENERGY_CHOICES[0]) ? 0 : -1,
                    onKeyDown: (event: { key: string; preventDefault: () => void }) => {
                      const index = ENERGY_CHOICES.indexOf(choice)
                      if (event.key === ' ') {
                        event.preventDefault()
                        onChangeEnergy(choice)
                        return
                      }
                      const isNext = event.key === 'ArrowRight' || event.key === 'ArrowDown'
                      const isPrev = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
                      if (!isNext && !isPrev) return
                      event.preventDefault()
                      const nextIndex =
                        (index + (isNext ? 1 : -1) + ENERGY_CHOICES.length) % ENERGY_CHOICES.length
                      onChangeEnergy(ENERGY_CHOICES[nextIndex])
                      if (typeof document !== 'undefined') {
                        const next = document.querySelector<HTMLElement>(
                          `[data-testid="${testID}-energy-${slugOf(ENERGY_CHOICES[nextIndex])}"]`
                        )
                        next?.focus()
                      }
                    },
                  } as Record<string, unknown>)
                : null

            return (
              <Pressable
                key={choice}
                testID={`${testID}-energy-${slugOf(choice)}`}
                role="radio"
                accessibilityRole="radio"
                accessibilityLabel={choice}
                accessibilityState={{ selected }}
                aria-checked={selected}
                {...webProps}
                onPress={() => onChangeEnergy(choice)}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 44,
                  borderRadius: RADIUS_ROLES.container,
                  borderWidth: selected ? 2 : 1,
                  borderColor: String(borderColor),
                  backgroundColor: 'transparent',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.82 : 1,
                  cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
                })}
              >
                <Text
                  testID={`${testID}-energy-${slugOf(choice)}-label`}
                  fontFamily="$body"
                  fontSize={TYPE_SCALE.body.size}
                  lineHeight={TYPE_SCALE.body.lineHeight}
                  maxFontSizeMultiplier={MAX_FONT_SCALE.running}
                  fontWeight={selected ? '700' : '500'}
                  color={labelColor}
                  selectable={false}
                  pointerEvents="none"
                >
                  {choice}
                </Text>
              </Pressable>
            )
          })}
        </XStack>
      </YStack>

      <YStack gap="$2">
        <Overline>Notes (optional)</Overline>
        <TextInput
          testID={`${testID}-notes`}
          value={notes}
          onChangeText={onChangeNotes}
          placeholder="Anything worth remembering…"
          placeholderTextColor={String(mutedColor)}
          accessibilityLabel="Notes"
          aria-label="Notes"
          multiline
          textAlignVertical="top"
          maxFontSizeMultiplier={MAX_FONT_SCALE.running}
          style={{
            minHeight: 72,
            paddingHorizontal: SPACE[4],
            paddingVertical: SPACE[3],
            borderRadius: RADIUS_ROLES.container,
            borderWidth: 1,
            borderColor: String(mutedColor),
            backgroundColor: 'transparent',
            color: String(roles.words),
            fontFamily: 'PlusJakartaSans',
            fontSize: TYPE_SCALE.body.size,
            lineHeight: TYPE_SCALE.body.lineHeight,
          }}
        />
      </YStack>
    </RecordShell>
  )
}
