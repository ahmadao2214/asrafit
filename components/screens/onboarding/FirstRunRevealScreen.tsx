import React from 'react'
import { XStack, YStack } from 'tamagui'
import { intakeRings, type YearsChoice } from '../../../lib/firstRun'
import {
  EQUIPMENT_CHOICES,
  FIRST_RUN_TOTAL_STEPS,
  type EquipmentAnswer,
} from '../../../lib/firstRunScreens'
import { daysSummary } from '../../../lib/firstRunStory'
import { boardSpecFor } from '../../../lib/sportBoards'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { GEAR_LABELS } from '../../TrainingEquipment'
import { Body, Divider, Supporting } from '../../system'
import { ChoicePressable } from './FirstRunChoice'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

export interface FirstRunRevealScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** Selected training days (0 = Sun … 6 = Sat). */
  trainingDays: readonly number[]
  equipment: EquipmentAnswer
  years?: YearsChoice
  onSavePlan: () => void
  onEditSport: () => void
  onEditDays: () => void
  onEditEquipment: () => void
  onBack?: () => void
  testID?: string
}

/** "Dumbbells, Bands", or the choice's own name. */
export function equipmentSummary({ preset, gear }: EquipmentAnswer): string {
  if (preset === 'home' && gear.length > 0) {
    return gear.map((item) => GEAR_LABELS[item as keyof typeof GEAR_LABELS] ?? item).join(', ')
  }
  return EQUIPMENT_CHOICES.find((choice) => choice.value === preset)?.label ?? ''
}

/** One answer. The whole row opens its question. */
function AnswerRow({
  label,
  value,
  onPress,
  testID,
}: {
  label: string
  value: string
  onPress: () => void
  testID: string
}) {
  return (
    <ChoicePressable
      testID={testID}
      role="button"
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}. Edit`}
      onPress={onPress}
      style={{ minHeight: 56, justifyContent: 'center', paddingVertical: 8 }}
    >
      <XStack items="center" gap="$3" pointerEvents="none">
        <Supporting width={84} text="left">
          {label}
        </Supporting>
        <Body flex={1} text="left" fontWeight="600" testID={`${testID}-value`}>
          {value}
        </Body>
        <Supporting opacity={1} color="words" fontWeight="600" textDecorationLine="underline">
          Edit
        </Supporting>
      </XStack>
    </ChoicePressable>
  )
}

/**
 * The First Run's finish. The athlete reaches the end of the route and the
 * play finishes by itself, above the three answers the plan is built from and
 * Save. Each answer opens its question and comes straight back.
 */
export function FirstRunRevealScreen({
  sport,
  scheme,
  scorebug,
  trainingDays,
  equipment,
  years,
  onSavePlan,
  onEditSport,
  onEditDays,
  onEditEquipment,
  onBack,
  testID = 'first-run-reveal',
}: FirstRunRevealScreenProps) {
  const slug = resolveSportSlug(sport)
  const { name } = boardSpecFor(slug)
  return (
    <FirstRunShell
      sport={slug}
      scheme={scheme}
      step={FIRST_RUN_TOTAL_STEPS}
      scorebug={{ ...scorebug, trainingDays, equipmentPreset: equipment.preset }}
      play={{ years }}
      rings={intakeRings(scorebug?.ageGroup, years)}
      title={`Your ${name.toLowerCase()} plan`}
      primaryLabel="Save my plan"
      onPrimaryPress={onSavePlan}
      primaryTestID={`${testID}-save-plan`}
      onBack={onBack}
      testID={testID}
    >
      <YStack>
        <AnswerRow label="Sport" value={name} onPress={onEditSport} testID={`${testID}-sport`} />
        <Divider sport={slug} scheme={scheme} />
        <AnswerRow
          label="Days"
          value={daysSummary(trainingDays).list}
          onPress={onEditDays}
          testID={`${testID}-days`}
        />
        <Divider sport={slug} scheme={scheme} />
        <AnswerRow
          label="Equipment"
          value={equipmentSummary(equipment)}
          onPress={onEditEquipment}
          testID={`${testID}-equipment`}
        />
      </YStack>
    </FirstRunShell>
  )
}
