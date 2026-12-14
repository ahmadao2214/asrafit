import React from 'react'
import { Platform, Pressable } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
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
  systemRoles,
} from '../../system'
import { isSavableMax, MAX_STEP_LB, type CoreMax } from './maxes'

export interface MaxSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  lift: CoreMax
  /** The value being edited, in pounds. */
  value: number
  onChangeValue: (value: number) => void
  onSave?: () => void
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

/**
 * Max sheet (DESIGN.md: Instrument, a sheet on Profile). Edit one core-lift
 * one-rep max with ±5 lb steps. Sheet ground is `instrumentBackground`.
 * One filled button. No court.
 */
export function MaxSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  lift,
  value,
  onChangeValue,
  onSave,
  lastTestedLabel,
  saving = false,
  error,
  testID = 'max-sheet',
}: MaxSheetProps) {
  const roles = systemRoles(sport, scheme)
  const mutedColor = hexWithAlpha(roles.words, MUTED_OPACITY)
  const canSave = isSavableMax(value)
  const nextLower = value - MAX_STEP_LB

  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SystemSheet
        open={open}
        onOpenChange={onOpenChange}
        sport={sport}
        scheme={scheme}
        title={`${lift.name} 1RM`}
        snapPoints={[56]}
        testID={testID}
        headerAction={
          <TextAction
            label="Close"
            onPress={() => onOpenChange(false)}
            testID={`${testID}-close`}
          />
        }
      >
        <Supporting numeric sport={sport} scheme={scheme} testID={`${testID}-tested`}>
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
            sport={sport}
            scheme={scheme}
            accessibilityRole="text"
            fontSize={52}
            lineHeight={60}
            testID={`${testID}-value`}
          >
            {String(value)}
          </Display>
          <Body
            sport={sport}
            scheme={scheme}
            fontWeight="600"
            opacity={MUTED_OPACITY}
            fontSize={TYPE_SCALE.section.size}
          >
            lb
          </Body>
          <YStack flex={1} />
          <Overline sport={sport} scheme={scheme}>
            1RM
          </Overline>
        </XStack>

        <XStack gap="$2">
          <StepperButton
            label={`− ${MAX_STEP_LB} lb`}
            accessibilityLabel={`Decrease by ${MAX_STEP_LB} pounds`}
            onPress={() => onChangeValue(nextLower)}
            disabled={nextLower <= 0}
            borderColor={String(mutedColor)}
            testID={`${testID}-decrease`}
          />
          <StepperButton
            label={`+ ${MAX_STEP_LB} lb`}
            accessibilityLabel={`Increase by ${MAX_STEP_LB} pounds`}
            onPress={() => onChangeValue(value + MAX_STEP_LB)}
            borderColor={String(mutedColor)}
            testID={`${testID}-increase`}
          />
        </XStack>

        <Supporting sport={sport} scheme={scheme}>
          Working weights scale automatically from your 1RM.
        </Supporting>

        {error ? (
          <Supporting sport={sport} scheme={scheme} opacity={1} testID={`${testID}-error`}>
            {error}
          </Supporting>
        ) : null}

        <ActionButton
          label="Save max"
          onPress={canSave && !saving ? onSave : undefined}
          disabled={!canSave}
          loading={saving}
          loadingLabel="Saving..."
          sport={sport}
          scheme={scheme}
          testID={`${testID}-save`}
        />
      </SystemSheet>
    </SystemThemeProvider>
  )
}
