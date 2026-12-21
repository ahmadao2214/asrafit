import React from 'react'
import { XStack, YStack } from 'tamagui'
import { formatSeasonDate, intakeRings, type YearsChoice } from '../../../lib/firstRun'
import {
  EQUIPMENT_CHOICES,
  FIRST_RUN_TOTAL_STEPS,
  type EquipmentAnswer,
} from '../../../lib/firstRunScreens'
import { daysSummary } from '../../../lib/firstRunStory'
import { boardSpecFor } from '../../../lib/sportBoards'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { GEAR_LABELS } from '../../TrainingEquipment'
import { Body, Divider, Supporting, useFontScale } from '../../system'
import { ChoicePressable } from './FirstRunChoice'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'

export interface FirstRunRevealScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** Local ISO date of the first game, or null for no set season. */
  seasonStart: string | null
  /** Selected training days (0 = Sun … 6 = Sat). */
  trainingDays: readonly number[]
  equipment: EquipmentAnswer
  years?: YearsChoice
  onSavePlan: () => void
  onEditSport: () => void
  onEditSeason: () => void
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

/** Room for the longest label, "First game" or "Equipment", at the standard text size. */
const LABEL_WIDTH = 84

/**
 * One answer. The whole row opens its question. At large text the answer goes
 * under its label, so neither has to break inside a word.
 */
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
  const fontScale = useFontScale()
  const stacked = fontScale >= 1.3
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
        <YStack
          testID={`${testID}-answer`}
          flex={1}
          flexDirection={stacked ? 'column' : 'row'}
          items={stacked ? 'stretch' : 'center'}
          gap={stacked ? '$1' : '$3'}
        >
          <Supporting
            width={stacked ? undefined : Math.ceil(LABEL_WIDTH * Math.max(1, fontScale))}
            text="left"
          >
            {label}
          </Supporting>
          <Body
            flex={stacked ? undefined : 1}
            text="left"
            fontWeight="600"
            testID={`${testID}-value`}
          >
            {value}
          </Body>
        </YStack>
        <Supporting opacity={1} color="words" fontWeight="600" textDecorationLine="underline">
          Edit
        </Supporting>
      </XStack>
    </ChoicePressable>
  )
}

/**
 * The First Run's finish. The athlete reaches the end of the route and the
 * play finishes by itself, above the four answers the plan is built from and
 * Save. Each answer opens its question and comes straight back.
 */
export function FirstRunRevealScreen({
  sport,
  scheme,
  scorebug,
  seasonStart,
  trainingDays,
  equipment,
  years,
  onSavePlan,
  onEditSport,
  onEditSeason,
  onEditDays,
  onEditEquipment,
  onBack,
  testID = 'first-run-reveal',
}: FirstRunRevealScreenProps) {
  const slug = resolveSportSlug(sport)
  const { name, firstEvent } = boardSpecFor(slug)
  return (
    <FirstRunShell
      sport={slug}
      scheme={scheme}
      step={FIRST_RUN_TOTAL_STEPS}
      scorebug={{ ...scorebug, seasonStart, trainingDays, equipmentPreset: equipment.preset }}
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
          label={firstEvent}
          value={seasonStart === null ? 'No set season' : formatSeasonDate(seasonStart)}
          onPress={onEditSeason}
          testID={`${testID}-season`}
        />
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
