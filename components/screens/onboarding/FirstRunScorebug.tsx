import React from 'react'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { contrastRatio } from '../../../lib/contrast'
import { seasonCellLabel, seasonCellValue, shortSportName } from '../../../lib/firstRunScorebug'
import { resolveSportSlug, sportTheme, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { AgeGroup } from '../../../types'
import { DIVIDER_OPACITY, MUTED_OPACITY, hexWithAlpha, useSystemRoles } from '../../system'

const TABULAR_NUMS = { fontVariant: ['tabular-nums' as const] }

export interface FirstRunScorebugSummary {
  /** Local ISO YYYY-MM-DD when a season date is picked, `null` for open season, `undefined` before Step 2. */
  seasonStart?: string | null
  /** Selected weekday indexes (`0 = Sun … 6 = Sat`) once Step 3 is reached. */
  trainingDays?: readonly number[]
  /** Selected age group once Step 4 is answered. */
  ageGroup?: AgeGroup | null
  /** Reference date for computing weeks/days until `seasonStart`. */
  now?: Date
}

export interface FirstRunScorebugProps extends FirstRunScorebugSummary {
  sport: Sport | string
  scheme: Scheme
  step: 1 | 2 | 3 | 4 | 5
  totalSteps?: number
  testID?: string
  stepTestID?: string
}

/**
 * Broadcast Scorebug header for First Run Steps 1–5 (play-final.html).
 * 44pt persistent bar: [1/5 → FINAL] | SPORT | 1ST GAME | DAYS | AGE.
 * Fills live as each answer is locked, with a 3px marker underline on the active step.
 */
export function FirstRunScorebug({
  sport,
  scheme,
  step,
  totalSteps = 5,
  seasonStart,
  trainingDays,
  ageGroup,
  now,
  testID = 'first-run-progress',
  stepTestID = 'first-run-step',
}: FirstRunScorebugProps) {
  const slug = resolveSportSlug(sport)
  const roles = useSystemRoles({ sport: slug, scheme })
  const theme = sportTheme(slug, scheme)

  // Pick chalk vs ink on the marker tile by highest contrast ratio across all 27 sports × 2 schemes.
  const tileInk = (
    contrastRatio(theme.marker.hex, theme.chalk.hex) >=
    contrastRatio(theme.marker.hex, theme.ink.hex)
      ? theme.chalk.hex
      : theme.ink.hex
  ) as ColorTokens

  const borderColor = hexWithAlpha(String(roles.words), DIVIDER_OPACITY)
  const referenceNow = now ?? new Date()

  const tileText = step >= totalSteps ? 'FINAL' : `${step}/${totalSteps}`
  const sportValue = shortSportName(slug)
  const seasonLabel = seasonCellLabel(slug)
  const seasonValue = seasonCellValue(seasonStart, step, referenceNow)
  const daysValue =
    step >= 3 && trainingDays && trainingDays.length > 0 ? `${trainingDays.length}/WK` : '—'
  const ageValue = ageGroup ? ageGroup : '—'

  const cells = [
    { key: 'sport', label: 'SPORT', value: sportValue, active: step === 1, done: true, flex: 1.35 },
    {
      key: 'season',
      label: seasonLabel,
      value: seasonValue,
      active: step === 2,
      done: seasonValue !== '—',
      flex: 1.1,
    },
    {
      key: 'days',
      label: 'DAYS',
      value: daysValue,
      active: step === 3,
      done: daysValue !== '—',
      flex: 0.85,
    },
    {
      key: 'age',
      label: 'AGE',
      value: ageValue,
      active: step === 4,
      done: ageValue !== '—',
      flex: 0.95,
    },
  ] as const

  const summary = `Step ${step} of ${totalSteps}. Sport ${sportValue}, ${seasonLabel} ${seasonValue}, Days ${daysValue}, Age ${ageValue}.`

  return (
    <XStack
      testID={testID}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={summary}
      width="100%"
      minH={44}
      height={44}
      rounded={8}
      overflow="hidden"
      bg={roles.instrumentBackground}
      borderWidth={1}
      borderColor={borderColor}
    >
      <YStack
        testID={`${testID}-tile`}
        width={48}
        shrink={0}
        items="center"
        justify="center"
        bg={roles.marker}
      >
        <Text
          testID={stepTestID}
          fontFamily="$display"
          fontWeight="700"
          fontSize={15}
          lineHeight={18}
          letterSpacing={0.4}
          color={tileInk}
          style={TABULAR_NUMS}
          numberOfLines={1}
        >
          {tileText}
        </Text>
      </YStack>

      {cells.map((cell) => (
        <YStack
          key={cell.key}
          testID={`${testID}-cell-${cell.key}`}
          flex={cell.flex}
          minW={0}
          borderLeftWidth={1}
          borderColor={borderColor}
          pl="$2"
          pr="$1.5"
          pt={4}
          pb={cell.active ? 5 : 4}
          justify="center"
          position="relative"
          overflow="hidden"
        >
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={12}
            lineHeight={14}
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
            fontSize={15}
            lineHeight={18}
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
            <YStack
              aria-hidden
              position="absolute"
              l={0}
              r={0}
              b={0}
              height={3}
              bg={roles.marker}
            />
          ) : null}
        </YStack>
      ))}
    </XStack>
  )
}
