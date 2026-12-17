import React, { useRef, useState } from 'react'
import { Platform, Pressable, TextInput, useWindowDimensions } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { estimateProfileMax } from '../../../lib/profileScreen'
import { RADIUS_ROLES, SPACE } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { MAX_FONT_SCALE, TYPE_SCALE } from '../../../lib/typeScale'
import {
  ActionButton,
  Body,
  Display,
  MUTED_OPACITY,
  Overline,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { Segmented } from '../training/TrainingParts'
import { formatPounds, isSavableMax, MAX_STEP_LB } from './maxes'
import type { ProfileMax } from './ProfileScreen'

export interface MaxSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  /** The saved lift. Its value stays independent of either draft. */
  lift: ProfileMax
  /** The value being edited, in pounds. */
  value: number
  onChangeValue: (value: number) => void
  onSave?: (oneRepMax: number) => void
  /** e.g. `Sep 28`. Leave it off when the lift has no max yet. */
  lastTestedLabel?: string | null
  /** Save is in flight: the button shows its spinner and takes no second press. */
  saving?: boolean
  /** Why the last save failed, in words. */
  error?: string | null
  testID?: string
}

function StepperButton({
  label,
  accessibilityLabel,
  onPress,
  disabled,
  borderColor,
  testID,
}: {
  label: string
  accessibilityLabel: string
  onPress: () => void
  disabled?: boolean
  borderColor: string
  testID: string
}) {
  return (
    <Pressable
      testID={testID}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 48,
        borderRadius: RADIUS_ROLES.container,
        borderWidth: 1,
        borderColor,
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.5 : pressed ? MUTED_OPACITY : 1,
        cursor: Platform.OS === 'web' && !disabled ? 'pointer' : 'auto',
      })}
    >
      <Body numeric fontWeight="600" pointerEvents="none" selectable={false}>
        {label}
      </Body>
    </Pressable>
  )
}

type EditorProps = Omit<MaxSheetProps, 'open' | 'onOpenChange' | 'scheme' | 'sport'> & {
  testID: string
}

function ManualMax({ lift, value, onChangeValue, saving, lastTestedLabel, testID }: EditorProps) {
  const roles = useSystemRoles()
  const mutedColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const nextLower = value - MAX_STEP_LB

  return (
    <>
      <Supporting numeric testID={`${testID}-tested`}>
        {lastTestedLabel
          ? `One-rep max · last tested ${lastTestedLabel}`
          : 'One-rep max · not set yet'}
      </Supporting>

      <XStack
        minH={96}
        items="center"
        gap="$2"
        px="$4"
        rounded={RADIUS_ROLES.container}
        borderWidth={1}
        borderColor={mutedColor}
        accessibilityRole="text"
        accessibilityLabel={`${lift.name} one-rep max, ${value} pounds`}
        testID={`${testID}-value-box`}
      >
        <Display
          numeric
          accessibilityRole="text"
          fontSize={52}
          lineHeight={60}
          testID={`${testID}-value`}
        >
          {String(value)}
        </Display>
        <Body fontWeight="600" opacity={MUTED_OPACITY} fontSize={TYPE_SCALE.section.size}>
          lb
        </Body>
        <YStack flex={1} />
        <Overline>1RM</Overline>
      </XStack>

      <XStack gap="$2">
        <StepperButton
          label={`− ${MAX_STEP_LB} lb`}
          accessibilityLabel={`Decrease by ${MAX_STEP_LB} pounds`}
          onPress={() => onChangeValue(nextLower)}
          disabled={saving || nextLower <= 0}
          borderColor={String(mutedColor)}
          testID={`${testID}-decrease`}
        />
        <StepperButton
          label={`+ ${MAX_STEP_LB} lb`}
          accessibilityLabel={`Increase by ${MAX_STEP_LB} pounds`}
          onPress={() => onChangeValue(value + MAX_STEP_LB)}
          disabled={saving}
          borderColor={String(mutedColor)}
          testID={`${testID}-increase`}
        />
      </XStack>
    </>
  )
}

function SetField({
  label,
  ...input
}: React.ComponentPropsWithRef<typeof TextInput> & { label: string }) {
  const roles = useSystemRoles()
  const [focused, setFocused] = useState(false)
  return (
    <YStack flex={1} minW={0} gap="$1" justify="flex-end">
      <Supporting>{label}</Supporting>
      <TextInput
        {...input}
        nativeID={input.testID}
        aria-label={input.accessibilityLabel}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        maxFontSizeMultiplier={MAX_FONT_SCALE.display}
        style={{
          minHeight: 52,
          minWidth: 0,
          width: '100%',
          paddingHorizontal: focused ? SPACE[3] - 1 : SPACE[3],
          paddingVertical: SPACE[1],
          color: String(roles.words),
          fontFamily: 'BarlowCondensedBold',
          fontSize: TYPE_SCALE.display.size,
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

function estimateEffect(estimate: number | null, current: number | null) {
  if (estimate === null || current === null) {
    return 'Your working weights will scale from the max you save.'
  }
  if (estimate === current) {
    return 'This matches your current max. Your working weights stay the same.'
  }
  return estimate < current
    ? 'Using this lower max may reduce your working weights.'
    : 'Using this higher max may increase your working weights.'
}

function MaxEditor(props: EditorProps) {
  const { lift, value, onSave, saving, error, testID } = props
  const [mode, setMode] = useState<'manual' | 'estimate'>('manual')
  const [weight, setWeight] = useState('')
  const [reps, setReps] = useState('')
  const repsRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  const estimating = mode === 'estimate'
  const estimate = estimateProfileMax(weight, reps)
  const candidate = estimating ? estimate.value : value
  const canSave = isSavableMax(candidate) && (!estimating || candidate !== lift.value)

  return (
    <>
      <Segmented
        label="Set your one-rep max"
        options={[
          { value: 'manual', label: 'Manual' },
          { value: 'estimate', label: 'Estimate' },
        ]}
        value={mode}
        onChange={saving ? undefined : setMode}
        testID={`${testID}-mode`}
      />
      {estimating ? (
        <>
          <XStack gap="$3">
            <SetField
              label="Weight (lb)"
              accessibilityLabel="Weight lifted in pounds"
              value={weight}
              onChangeText={setWeight}
              editable={!saving}
              keyboardType="decimal-pad"
              inputMode="decimal"
              returnKeyType="next"
              onSubmitEditing={() => repsRef.current?.focus()}
              testID={`${testID}-weight`}
            />
            <SetField
              label="Reps (1–10)"
              accessibilityLabel="Reps, 1 to 10"
              value={reps}
              onChangeText={setReps}
              editable={!saving}
              keyboardType="number-pad"
              inputMode="numeric"
              returnKeyType="done"
              testID={`${testID}-reps`}
              ref={repsRef}
            />
          </XStack>
          <YStack gap="$1">
            <Display
              numeric
              accessibilityRole="text"
              accessibilityLiveRegion="polite"
              testID={`${testID}-estimate`}
            >
              {estimate.value === null
                ? 'Estimated max —'
                : `Estimated max ${formatPounds(estimate.value)}`}
            </Display>
            <Supporting numeric testID={`${testID}-current`}>
              {lift.value === null ? 'No max saved yet' : `Current max ${formatPounds(lift.value)}`}
            </Supporting>
          </YStack>
          <Supporting accessibilityLiveRegion="polite" opacity={estimate.error ? 1 : MUTED_OPACITY}>
            {estimate.error ?? estimateEffect(estimate.value, lift.value)}
          </Supporting>
        </>
      ) : (
        <>
          <ManualMax {...props} />
          <Supporting>Working weights scale automatically from your 1RM.</Supporting>
        </>
      )}

      {error ? (
        <Supporting accessibilityLiveRegion="polite" opacity={1} testID={`${testID}-error`}>
          {error}
        </Supporting>
      ) : null}
      <ActionButton
        label={estimating ? 'Use as my max' : 'Save max'}
        onPress={canSave && !saving ? () => onSave?.(candidate) : undefined}
        disabled={!canSave}
        loading={saving}
        loadingLabel="Saving…"
        testID={estimating ? `${testID}-confirm` : `${testID}-save`}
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
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SystemSheet
        open={open}
        onOpenChange={onOpenChange}
        sport={sport}
        scheme={scheme}
        title={`${editor.lift.name} 1RM`}
        snapPoints={height < 760 ? [80] : [66]}
        testID={testID}
        headerAction={
          <TextAction
            label="Close"
            disabled={editor.saving}
            onPress={() => onOpenChange(false)}
            testID={`${testID}-close`}
          />
        }
      >
        <MaxEditor key={editor.lift.slug} {...editor} testID={testID} />
      </SystemSheet>
    </SystemThemeProvider>
  )
}
