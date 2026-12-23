import React, { useRef, useState } from 'react'
import { TextInput, useWindowDimensions } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { estimateProfileMax, maxSheetDraft } from '../../../lib/profileScreen'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../../lib/typeScale'
import {
  ActionButton,
  Body,
  useFontScale,
  MUTED_OPACITY,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { formatPounds, type CoreMax } from './maxes'
import type { ProfileMax } from './ProfileScreen'

/** A max the athlete confirmed in the sheet. */
export interface MaxEntry {
  slug: CoreMax['slug']
  oneRepMax: number
}

export interface MaxSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  /**
   * The lifts this visit edits, as saved. One lift opens it on that lift; more
   * than one is "Add your maxes", where any lift can stay blank.
   */
  lifts: readonly ProfileMax[]
  /** Called with every lift that has a new, valid max, only on the confirm press. */
  onSave?: (entries: MaxEntry[]) => void
  /** e.g. `Sep 28`, for a single saved lift. */
  lastTestedLabel?: string | null
  /** The entries of a save that is in flight or failed, for a sheet opened again. */
  submitted?: readonly MaxEntry[]
  /** Save is in flight: the button shows it is loading and takes no second press. */
  saving?: boolean
  /** Why the last save failed, in words. */
  error?: string | null
  testID?: string
}

function SetField({
  label,
  compact,
  ...input
}: React.ComponentPropsWithRef<typeof TextInput> & { label: string; compact: boolean }) {
  const roles = useSystemRoles()
  const [focused, setFocused] = useState(false)
  return (
    <YStack flex={1} minW={0} gap="$1" justify="flex-end">
      {compact ? null : <Supporting>{label}</Supporting>}
      <TextInput
        {...input}
        nativeID={input.testID}
        aria-label={input.accessibilityLabel}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        maxFontSizeMultiplier={MAX_FONT_SCALE.display}
        style={{
          minHeight: compact ? 48 : 52,
          minWidth: 0,
          width: '100%',
          paddingHorizontal: focused ? SPACE[3] - 1 : SPACE[3],
          paddingVertical: SPACE[1],
          color: String(roles.words),
          fontFamily: 'BarlowCondensedBold',
          fontSize: compact ? TYPE_SCALE.title.size : TYPE_SCALE.display.size,
          fontVariant: ['tabular-nums'],
          backgroundColor: 'transparent',
          borderRadius: RADIUS_ROLES.container,
          borderWidth: focused ? 2 : 1,
          borderColor: String(focused ? roles.marker : hexWithAlpha(roles.words, MUTED_OPACITY)),
        }}
      />
    </YStack>
  )
}

function estimateEffect(estimate: number, current: number | null) {
  if (current === null) return 'Your working weights will scale from this max.'
  if (estimate === current) return 'This matches your current max.'
  return estimate < current
    ? 'A lower max may reduce your working weights.'
    : 'A higher max may increase your working weights.'
}

type Draft = { weight: string; reps: string }

/** Where one lift's set stands: blank, still being typed, invalid, or a max. */
function readDraft(lift: ProfileMax, draft: Draft) {
  const blank = !draft.weight.trim() && !draft.reps.trim()
  const { value, error } = estimateProfileMax(draft.weight, draft.reps)
  const estimated = value !== null && Number(draft.reps) > 1
  return {
    blank,
    value,
    error,
    estimated,
    /** A max to write: valid, and not the one already saved. */
    changed: value !== null && value !== lift.value,
  }
}

/**
 * One lift's set: weight and reps side by side. One rep is the max itself, so a
 * known number needs no mode; more reps estimate it, and the estimate shows
 * only once the set is valid.
 */
function LiftSet({
  lift,
  draft,
  onChange,
  saving,
  heading,
  compact,
  testID,
}: {
  lift: ProfileMax
  draft: Draft
  onChange: (draft: Draft) => void
  saving?: boolean
  heading: boolean
  compact: boolean
  testID: string
}) {
  const repsRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const read = readDraft(lift, draft)
  const roles = useSystemRoles()
  return (
    <YStack gap="$2" testID={testID}>
      <YStack
        flexDirection={compact ? 'row' : 'column'}
        items={compact ? 'center' : 'stretch'}
        gap="$2"
      >
        {heading ? (
          <Body width={compact ? '36%' : undefined} fontWeight="600" testID={`${testID}-name`}>
            {lift.name}
          </Body>
        ) : null}
        <XStack gap="$2" flex={compact ? 1 : undefined}>
          <SetField
            compact={compact}
            label="Weight (lb)"
            accessibilityLabel={
              heading ? `${lift.name} weight in pounds` : 'Weight lifted in pounds'
            }
            value={draft.weight}
            onChangeText={(weight) => onChange({ ...draft, weight })}
            editable={!saving}
            keyboardType="decimal-pad"
            inputMode="decimal"
            returnKeyType="next"
            onSubmitEditing={() => repsRef.current?.focus()}
            testID={`${testID}-weight`}
          />
          <SetField
            compact={compact}
            label="Reps (1–10)"
            accessibilityLabel={heading ? `${lift.name} reps, 1 to 10` : 'Reps, 1 to 10'}
            value={draft.reps}
            onChangeText={(reps) => onChange({ ...draft, reps })}
            editable={!saving}
            keyboardType="number-pad"
            inputMode="numeric"
            returnKeyType="done"
            testID={`${testID}-reps`}
            ref={repsRef}
          />
        </XStack>
      </YStack>
      {read.error ? (
        <Supporting accessibilityLiveRegion="polite" opacity={1} testID={`${testID}-invalid`}>
          {read.error}
        </Supporting>
      ) : read.value !== null && read.estimated ? (
        <YStack gap="$0.5">
          <Body
            color={roles.marker}
            fontWeight="600"
            numeric
            accessibilityRole="text"
            accessibilityLiveRegion="polite"
            testID={`${testID}-estimate`}
          >
            {`Estimated max ${formatPounds(read.value)}`}
          </Body>
          {!heading ? (
            <Supporting numeric testID={`${testID}-effect`}>
              {estimateEffect(read.value, lift.value)}
            </Supporting>
          ) : null}
        </YStack>
      ) : null}
    </YStack>
  )
}

function MaxEditor({
  lifts,
  submitted,
  onSave,
  lastTestedLabel,
  saving,
  error,
  testID,
}: Omit<MaxSheetProps, 'open' | 'onOpenChange' | 'scheme' | 'sport'> & {
  testID: string
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(
      lifts.map((lift) => {
        const sent = submitted?.find((entry) => entry.slug === lift.slug)
        return [lift.slug, maxSheetDraft(sent ? { ...lift, value: sent.oneRepMax } : lift)]
      })
    )
  )
  const several = lifts.length > 1
  const { width } = useWindowDimensions()
  const fontScale = useFontScale()
  const compact = several && width >= 360 && fontScale <= 1.1
  const single = lifts[0]
  const reads = lifts.map((lift) => ({
    lift,
    ...readDraft(lift, drafts[lift.slug]),
  }))
  // Every lift is blank or valid, and at least one would change
  const ready = reads.every((r) => r.blank || r.value !== null) && reads.some((r) => r.changed)
  const entries: MaxEntry[] = reads.flatMap((r) =>
    r.changed && r.value !== null ? [{ slug: r.lift.slug, oneRepMax: r.value }] : []
  )
  const singleRead = reads[0]

  const label = several
    ? entries.length > 1
      ? `Save ${entries.length} maxes`
      : 'Save max'
    : singleRead?.estimated && singleRead.value !== null && singleRead.changed
      ? `Use ${formatPounds(singleRead.value)} as my max`
      : 'Save max'

  const intro = several
    ? 'Enter a recent set or use 1 rep for a known max. Skip any lift.'
    : single?.value !== null && lastTestedLabel
      ? `Current max ${formatPounds(single.value)}, last tested ${lastTestedLabel}. Change it, or enter a recent set.`
      : single?.value !== null && single
        ? `Current max ${formatPounds(single.value)}. Change it, or enter a recent set.`
        : 'Enter a recent set or use 1 rep for a known max.'

  return (
    <>
      <Supporting numeric testID={`${testID}-intro`}>
        {intro}
      </Supporting>
      <YStack gap="$3">
        {compact ? (
          <XStack gap="$2">
            <Supporting width="36%">Lift</Supporting>
            <Supporting flex={1}>Weight (lb)</Supporting>
            <Supporting flex={1}>Reps (1–10)</Supporting>
          </XStack>
        ) : null}
        {lifts.map((lift) => (
          <LiftSet
            key={lift.slug}
            lift={lift}
            draft={drafts[lift.slug]}
            onChange={(draft) => setDrafts((all) => ({ ...all, [lift.slug]: draft }))}
            saving={saving}
            heading={several}
            compact={compact}
            testID={several ? `${testID}-${lift.slug}` : testID}
          />
        ))}
      </YStack>
      {error ? (
        <Supporting accessibilityLiveRegion="polite" opacity={1} testID={`${testID}-error`}>
          {error}
        </Supporting>
      ) : null}
      <ActionButton
        label={label}
        onPress={ready && !saving ? () => onSave?.(entries) : undefined}
        disabled={!ready}
        loading={saving}
        loadingLabel="Saving…"
        testID={`${testID}-save`}
      />
    </>
  )
}

export function MaxSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  testID = 'max-sheet',
  ...editor
}: MaxSheetProps) {
  const { height } = useWindowDimensions()
  const several = editor.lifts.length > 1
  if (editor.lifts.length === 0) return null
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SystemSheet
        open={open}
        onOpenChange={onOpenChange}
        sport={sport}
        scheme={scheme}
        title={several ? 'Add your maxes' : `${editor.lifts[0].name} 1RM`}
        keyboardSnapPoints={several ? [92] : undefined}
        snapPoints={height < 760 ? [85] : several ? [74] : [66]}
        testID={testID}
        headerAction={
          <TextAction
            label="Close"
            onPress={() => onOpenChange(false)}
            testID={`${testID}-close`}
          />
        }
      >
        <MaxEditor key={editor.lifts.map((lift) => lift.slug).join()} {...editor} testID={testID} />
      </SystemSheet>
    </SystemThemeProvider>
  )
}
