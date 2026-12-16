import React from 'react'
import { XStack, YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { Body, Divider, Overline, Supporting, SurfaceCard, Title } from '../../system'
import { primaryLiftExample } from '../../../lib/intensityScaling'
import { formatPounds } from './maxes'
import { RecordShell } from './RecordShell'

/** Rounds a working weight down to the nearest 5 lb plate jump. */
export function workingLoad(oneRepMax: number, percent: number): number {
  return Math.floor((oneRepMax * percent) / 100 / 5) * 5
}

/** The worked example's max when the athlete has not set one. */
export const EXAMPLE_ONE_REP_MAX = 135

/** A Build-phase main lift as the scaler prescribes it, so the example can't drift. */
const BUILD_EXAMPLE = primaryLiftExample('GPP')

export const RPE_ROWS = [
  { rpe: 7, reserve: '3 reps in reserve' },
  { rpe: 8, reserve: '2 reps in reserve' },
  { rpe: 9, reserve: '1 rep in reserve' },
] as const

export interface UnderstandingNumbersScreenProps {
  sport: Sport | string
  scheme: Scheme
  /** Lift used for the worked example. */
  liftName?: string
  /**
   * That lift's one-rep max, in pounds. Null before the athlete sets one:
   * the worked example then uses an example max and says so.
   */
  oneRepMax?: number | null
  /** Build working percentage for the example. */
  percent?: number
  sets?: number
  reps?: number
  onBack?: () => void
  testID?: string
}

function KeyRow({ figure, label, testID }: { figure: string; label: string; testID: string }) {
  return (
    <XStack minH={32} items="center" gap="$3" testID={testID}>
      <Body numeric fontWeight="700" width={84} shrink={0}>
        {figure}
      </Body>
      <Body flex={1} shrink={1}>
        {label}
      </Body>
    </XStack>
  )
}

/**
 * Understanding your numbers (DESIGN.md: Instrument, the expanded section
 * of Training Science; not its own route). 1RM and a worked example in
 * words. No play.
 */
export function UnderstandingNumbersBody({
  sport,
  scheme,
  liftName = 'back squat',
  oneRepMax = EXAMPLE_ONE_REP_MAX,
  percent = Math.round(BUILD_EXAMPLE.percent * 100),
  sets = BUILD_EXAMPLE.sets,
  reps = BUILD_EXAMPLE.reps,
  testID = 'understanding-numbers',
}: Omit<UnderstandingNumbersScreenProps, 'onBack'>) {
  const ownMax = oneRepMax !== null
  const max = oneRepMax ?? EXAMPLE_ONE_REP_MAX
  const load = workingLoad(max, percent)

  return (
    <>
      <SurfaceCard sport={sport} scheme={scheme} testID={`${testID}-one-rep-max`}>
        <YStack gap="$2">
          <Overline>1RM · One-rep max</Overline>
          <Body>The most weight you can lift once, with good form.</Body>
          <Body numeric testID={`${testID}-worked`}>
            {`${ownMax ? 'Your' : 'Say your'} ${liftName} 1RM is ${formatPounds(max)}. A Build set at ${percent}% of it is ${formatPounds(load)}, rounded down to the nearest 5 lb.`}
          </Body>
        </YStack>
      </SurfaceCard>

      <SurfaceCard sport={sport} scheme={scheme} testID={`${testID}-example`}>
        <YStack gap="$2">
          <Overline>Example</Overline>
          <Title numeric testID={`${testID}-prescription`}>
            {`${sets} × ${reps} @ ${formatPounds(load)}`}
          </Title>
          <Divider sport={sport} scheme={scheme} />
          <YStack>
            <KeyRow figure={String(sets)} label="Sets" testID={`${testID}-sets`} />
            <KeyRow figure={String(reps)} label="Reps per set" testID={`${testID}-reps`} />
            <KeyRow
              figure={formatPounds(load)}
              label={`Target load · ${percent}% of 1RM`}
              testID={`${testID}-load`}
            />
          </YStack>
        </YStack>
      </SurfaceCard>

      <SurfaceCard sport={sport} scheme={scheme} testID={`${testID}-rpe`}>
        <YStack gap="$2">
          <YStack gap="$0.5">
            <Overline>RPE · Effort</Overline>
            <Supporting>How hard a set felt, out of 10</Supporting>
          </YStack>
          {RPE_ROWS.map((row) => (
            <YStack key={row.rpe} gap="$1">
              <Divider sport={sport} scheme={scheme} />
              <KeyRow
                figure={`RPE ${row.rpe}`}
                label={row.reserve}
                testID={`${testID}-rpe-${row.rpe}`}
              />
            </YStack>
          ))}
        </YStack>
      </SurfaceCard>

      <Supporting>Most Build sets land at RPE 7: you finish with three good reps left.</Supporting>
    </>
  )
}

export function UnderstandingNumbersScreen({
  onBack,
  testID = 'understanding-numbers',
  ...rest
}: UnderstandingNumbersScreenProps) {
  return (
    <RecordShell
      sport={rest.sport}
      scheme={rest.scheme}
      title="Understanding your numbers"
      supporting="How to read a prescription"
      onBack={onBack}
      contextLabel="Training Science"
      testID={testID}
    >
      <UnderstandingNumbersBody {...rest} testID={testID} />
    </RecordShell>
  )
}
