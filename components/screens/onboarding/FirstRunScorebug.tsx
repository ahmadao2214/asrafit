import React from 'react'
import { useWindowDimensions } from 'react-native'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { contrastRatio } from '../../../lib/contrast'
import {
  gearCellValue,
  seasonCellLabel,
  seasonCellValue,
  shortSportName,
} from '../../../lib/firstRunScorebug'
import { FIRST_RUN_TOTAL_STEPS } from '../../../lib/firstRunScreens'
import {
  SCOREBUG_FONT_CAP,
  SCOREBUG_LABEL,
  SCOREBUG_VALUE,
  scorebugHeight,
  scorebugRows,
  scorebugTile,
} from '../../../lib/firstRunStage'
import { resolveSportSlug, sportTheme, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { EquipmentPreset } from '../../../lib/trainingEquipment'
import type { AgeGroup } from '../../../types'
import {
  DIVIDER_OPACITY,
  MUTED_OPACITY,
  hexWithAlpha,
  useFontScale,
  useScaledType,
  useSystemRoles,
} from '../../system'

const TABULAR_NUMS = { fontVariant: ['tabular-nums' as const] }

export interface FirstRunScorebugSummary {
  /** Local ISO YYYY-MM-DD when a season date is picked, `null` for open season, `undefined` before Step 2. */
  seasonStart?: string | null
  /** Selected weekday indexes (`0 = Sun … 6 = Sat`) once Step 3 is reached. */
  trainingDays?: readonly number[]
  /** The equipment choice once Step 4 is reached. */
  equipmentPreset?: EquipmentPreset | null
  /** Selected age group once Step 5 is answered. */
  ageGroup?: AgeGroup | null
  /** Every question is answered (an edit from the finish), so no cell waits for its step. */
  complete?: boolean
  /** Reference date for computing weeks/days until `seasonStart`. */
  now?: Date
}

export interface FirstRunScorebugProps extends FirstRunScorebugSummary {
  sport: Sport | string
  scheme: Scheme
  step: 1 | 2 | 3 | 4 | 5 | 6
  totalSteps?: number
  testID?: string
  stepTestID?: string
}

/**
 * Broadcast Scorebug header for the First Run (play-final.html).
 * Persistent bar, 44pt at standard text; larger text makes it taller, and two rows where one is too narrow: [1/6 → FINAL] | SPORT | 1ST GAME | DAYS | GEAR | AGE.
 * Fills live as each answer is locked, with a 3px marker underline on the active step.
 */
export function FirstRunScorebug({
  sport,
  scheme,
  step,
  totalSteps = FIRST_RUN_TOTAL_STEPS,
  seasonStart,
  trainingDays,
  equipmentPreset,
  ageGroup,
  complete = false,
  now,
  testID = 'first-run-progress',
  stepTestID = 'first-run-step',
}: FirstRunScorebugProps) {
  const fontScale = useFontScale()
  const { width } = useWindowDimensions()
  const height = scorebugHeight({ width, fontScale })
  const twoRows = scorebugRows({ width, fontScale }) === 2
  const labelType = useScaledType(SCOREBUG_LABEL, SCOREBUG_FONT_CAP)
  const valueType = useScaledType(SCOREBUG_VALUE, SCOREBUG_FONT_CAP)
  const slug = resolveSportSlug(sport)
  const roles = useSystemRoles({ sport: slug, scheme })
  const theme = sportTheme(slug, scheme)

  // Pick chalk vs ink on the marker tile by highest contrast ratio across all sports × 2 schemes.
  const tileInk = (
    contrastRatio(theme.marker.hex, theme.chalk.hex) >=
    contrastRatio(theme.marker.hex, theme.ink.hex)
      ? theme.chalk.hex
      : theme.ink.hex
  ) as ColorTokens

  const borderColor = hexWithAlpha(String(roles.words), DIVIDER_OPACITY)
  const referenceNow = now ?? new Date()

  const reached = complete ? totalSteps : step
  const tileText = step >= totalSteps ? 'FINAL' : `${step}/${totalSteps}`
  const sportValue = shortSportName(slug)
  const seasonLabel = seasonCellLabel(slug)
  const seasonValue = seasonCellValue(seasonStart, reached, referenceNow)
  const daysValue =
    reached >= 3 && trainingDays && trainingDays.length > 0 ? `${trainingDays.length}/WK` : '—'
  const gearValue = gearCellValue(equipmentPreset, reached)
  const ageValue = ageGroup ? ageGroup : '—'

  const cells = [
    // Each cell is as wide as its words; these share out what is left.
    {
      key: 'sport',
      label: 'SPORT',
      value: sportValue,
      active: step === 1,
      done: true,
      spare: 1.35,
    },
    {
      key: 'season',
      label: seasonLabel,
      value: seasonValue,
      active: step === 2,
      done: seasonValue !== '—',
      spare: 0.92,
    },
    {
      key: 'days',
      label: 'DAYS',
      value: daysValue,
      active: step === 3,
      done: daysValue !== '—',
      spare: 0.66,
    },
    {
      key: 'gear',
      label: 'GEAR',
      value: gearValue,
      active: step === 4,
      done: gearValue !== '—',
      spare: 0.68,
    },
    {
      key: 'age',
      label: 'AGE',
      value: ageValue,
      active: step === 5,
      done: ageValue !== '—',
      spare: 0.72,
    },
  ] as const

  const summary = `Step ${step} of ${totalSteps}. Sport ${sportValue}, ${seasonLabel} ${seasonValue}, Days ${daysValue}, Gear ${gearValue}, Age ${ageValue}.`

  const cellView = (cell: (typeof cells)[number]) => (
    <YStack
      key={cell.key}
      testID={`${testID}-cell-${cell.key}`}
      grow={cell.spare}
      shrink={1}
      flexBasis="auto"
      minW={0}
      borderLeftWidth={1}
      borderColor={borderColor}
      pl="$1.5"
      pr={3}
      pt={4}
      pb={cell.active ? 5 : 4}
      justify="center"
      position="relative"
      overflow="hidden"
    >
      <Text
        fontFamily="$display"
        fontWeight="700"
        {...labelType}
        maxFontSizeMultiplier={SCOREBUG_FONT_CAP}
        letterSpacing={0.5}
        color={cell.active ? roles.marker : roles.words}
        opacity={cell.active ? 1 : MUTED_OPACITY}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {cell.label}
      </Text>
      <Text
        testID={`${testID}-val-${cell.key}`}
        fontFamily="$display"
        fontWeight="700"
        {...valueType}
        maxFontSizeMultiplier={SCOREBUG_FONT_CAP}
        letterSpacing={0.3}
        color={roles.words}
        opacity={cell.done ? 1 : MUTED_OPACITY}
        style={TABULAR_NUMS}
        numberOfLines={1}
        ellipsizeMode="tail"
      >
        {cell.value}
      </Text>
      {cell.active ? (
        <YStack aria-hidden position="absolute" l={0} r={0} b={0} height={3} bg={roles.marker} />
      ) : null}
    </YStack>
  )

  return (
    <XStack
      testID={testID}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={summary}
      width="100%"
      minH={height}
      height={height}
      rounded={8}
      overflow="hidden"
      bg={roles.instrumentBackground}
      borderWidth={1}
      borderColor={borderColor}
    >
      <YStack
        testID={`${testID}-tile`}
        width={scorebugTile(fontScale)}
        shrink={0}
        items="center"
        justify="center"
        bg={roles.marker}
      >
        <Text
          testID={stepTestID}
          fontFamily="$display"
          fontWeight="700"
          {...valueType}
          maxFontSizeMultiplier={SCOREBUG_FONT_CAP}
          letterSpacing={0.4}
          color={tileInk}
          style={TABULAR_NUMS}
          numberOfLines={1}
        >
          {tileText}
        </Text>
      </YStack>

      {twoRows ? (
        <YStack flex={1} minW={0}>
          <XStack flex={1}>{cells.slice(0, 2).map(cellView)}</XStack>
          <XStack testID={`${testID}-row-2`} flex={1} borderTopWidth={1} borderColor={borderColor}>
            {cells.slice(2).map(cellView)}
          </XStack>
        </YStack>
      ) : (
        cells.map(cellView)
      )}
    </XStack>
  )
}
