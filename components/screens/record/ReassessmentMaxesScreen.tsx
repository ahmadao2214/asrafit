import React, { useState } from 'react'
import { TextInput } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { MAX_FONT_SCALE } from '../../../lib/typeScale'
import {
  ActionButton,
  Body,
  MUTED_OPACITY,
  Supporting,
  SurfaceCard,
  TextAction,
  hexWithAlpha,
  systemRoles,
} from '../../system'
import { maxesReady, type CheckInMax } from '../../../lib/reassessmentFlow'
import type { PhaseName } from '../../../lib/todayScorebug'
import { formatPounds, parsePounds, sanitizePoundsDraft } from './maxes'
import { RecordShell } from './RecordShell'

export interface ReassessmentMaxesScreenProps {
  sport: Sport | string
  scheme: Scheme
  /** The phase whose block just ended. Default Build. */
  phase?: PhaseName
  /** The phase the athlete moves on to. Default Train. */
  nextPhase?: PhaseName
  /** A null value is a lift the athlete has never set: its field starts empty and may stay empty. */
  maxes: readonly CheckInMax[]
  /** Called with the lift and its new value (null while the field is empty). */
  onChangeMax: (slug: CheckInMax['slug'], value: number | null) => void
  /** The values the athlete started this step with, shown as `Current … · 1RM`. */
  currentMaxes?: readonly CheckInMax[]
  /** The maxes are saving: Continue shows it is loading and Skip waits. */
  saving?: boolean
  /** The maxes in the fields are on their way, so they can't change until that settles. */
  locked?: boolean
  /** Shown above the buttons when the save failed, or is slow. */
  error?: string | null
  onContinue?: () => void
  onSkip?: () => void
  onBack?: () => void
  testID?: string
}

/**
 * Reassessment, step 2 of 3 (DESIGN.md: Instrument). Update the core-lift
 * maxes. The focused field takes a `marker` stroke. One filled button and a
 * text second action. No play.
 */
export function ReassessmentMaxesScreen({
  sport,
  scheme,
  phase = 'Build',
  nextPhase = 'Train',
  maxes,
  onChangeMax,
  currentMaxes = maxes,
  saving = false,
  locked = false,
  error = null,
  onContinue,
  onSkip,
  onBack,
  testID = 'reassessment-maxes',
}: ReassessmentMaxesScreenProps) {
  const roles = systemRoles(sport, scheme)
  const mutedColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const [focused, setFocused] = useState<CheckInMax['slug'] | null>(null)
  const [drafts, setDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(maxes.map((max) => [max.slug, max.value === null ? '' : String(max.value)]))
  )
  const edits = Object.fromEntries(
    maxes.map((max) => [max.slug, parsePounds(drafts[max.slug] ?? '')])
  )
  const canContinue = maxesReady(
    maxes.map((max) => currentMaxes.find((m) => m.slug === max.slug) ?? max),
    edits
  )

  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      title="Update your maxes"
      supporting="Adjust any core lift before starting your next phase."
      onBack={onBack}
      contextLabel={`${phase} · Step 2 of 3`}
      testID={testID}
      footer={
        <>
          {error ? (
            <Body accessibilityLiveRegion="polite" testID={`${testID}-error`}>
              {error}
            </Body>
          ) : null}
          <ActionButton
            label="Continue"
            onPress={onContinue}
            disabled={!canContinue}
            loading={saving}
            loadingLabel="Saving…"
            testID={`${testID}-continue`}
          />
          <TextAction
            label="Skip, keep current maxes"
            onPress={onSkip}
            disabled={saving || !onSkip}
            testID={`${testID}-skip`}
          />
        </>
      }
    >
      <YStack gap="$3" testID={`${testID}-list`}>
        {maxes.map((max) => {
          const current = currentMaxes.find((m) => m.slug === max.slug) ?? max
          const isFocused = focused === max.slug
          return (
            <SurfaceCard
              key={max.slug}
              sport={sport}
              scheme={scheme}
              testID={`${testID}-${max.slug}`}
            >
              <XStack items="center" gap="$3">
                <YStack flex={1} shrink={1} gap="$1">
                  <Body fontWeight="600" testID={`${testID}-${max.slug}-name`}>
                    {max.name}
                  </Body>
                  <Supporting numeric testID={`${testID}-${max.slug}-current`}>
                    {current.value === null
                      ? 'No max yet · 1RM'
                      : `Current ${formatPounds(current.value)} · 1RM`}
                  </Supporting>
                </YStack>
                <XStack
                  width={128}
                  minH={56}
                  items="center"
                  gap="$2"
                  px="$3"
                  rounded={RADIUS_ROLES.container}
                  borderWidth={isFocused ? 2 : 1}
                  borderColor={isFocused ? roles.marker : mutedColor}
                  bg="transparent"
                  testID={`${testID}-${max.slug}-field`}
                >
                  <TextInput
                    testID={`${testID}-${max.slug}-input`}
                    value={drafts[max.slug] ?? ''}
                    onChangeText={(raw) => {
                      const draft = sanitizePoundsDraft(raw)
                      setDrafts((prev) => ({ ...prev, [max.slug]: draft }))
                      onChangeMax(max.slug, parsePounds(draft))
                    }}
                    editable={!locked}
                    onFocus={() => setFocused(max.slug)}
                    onBlur={() => setFocused((prev) => (prev === max.slug ? null : prev))}
                    keyboardType="decimal-pad"
                    inputMode="decimal"
                    accessibilityLabel={`${max.name} one-rep max in pounds`}
                    aria-label={`${max.name} one-rep max in pounds`}
                    selectTextOnFocus
                    // A Display-face number in a fixed 128pt field: the Display cap
                    maxFontSizeMultiplier={MAX_FONT_SCALE.display}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      minHeight: 44,
                      paddingVertical: SPACE[1],
                      color: String(roles.words),
                      fontFamily: 'BarlowCondensedBold',
                      fontWeight: '700',
                      fontSize: 32,
                      lineHeight: 40,
                      fontVariant: ['tabular-nums'],
                      backgroundColor: 'transparent',
                      borderWidth: 0,
                      // Not while the button spins: a quick save would blink
                      opacity: locked && !saving ? MUTED_OPACITY : 1,
                    }}
                  />
                  <Supporting fontWeight="600">lb</Supporting>
                </XStack>
              </XStack>
            </SurfaceCard>
          )
        })}
      </YStack>
      <Supporting testID={`${testID}-note`}>
        {`Working weights for ${nextPhase} scale from these numbers. Change one only if you tested it.`}
      </Supporting>
    </RecordShell>
  )
}
