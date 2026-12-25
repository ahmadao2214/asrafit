import React, { useState } from 'react'
import { Platform, Pressable, TextInput, type ViewStyle } from 'react-native'
import { Minus, Plus } from '@tamagui/lucide-icons'
import { Text, XStack, YStack } from 'tamagui'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import { countPhrase, type ExecuteData, type SetEditData } from '../../../lib/workoutScreens'
import {
  ActionButton,
  Body,
  DIVIDER_OPACITY,
  MUTED_OPACITY,
  Overline,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  Title,
  hexWithAlpha,
  spaceActivates,
  useSystemRoles,
} from '../../system'
import { ExecuteView } from './ExecuteView'
import { ListCard, MIN_TOUCH } from './TrainingParts'

const LOAD_STEP = 5
const RPE_OPTIONS = [5, 6, 7, 8, 9, 10] as const

/** A − or + inside a value square: no box of its own, the square is the control. */
function StepButton({
  label,
  disabled,
  onPress,
  children,
  testID,
}: {
  label: string
  disabled?: boolean
  onPress: () => void
  children: React.ReactNode
  testID: string
}) {
  return (
    <Pressable
      testID={testID}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      aria-disabled={Boolean(disabled) || undefined}
      style={({ pressed }): ViewStyle => ({
        flex: 1,
        minHeight: MIN_TOUCH + 4,
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.5 : pressed ? MUTED_OPACITY : 1,
        cursor: Platform.OS === 'web' && !disabled ? 'pointer' : 'auto',
      })}
    >
      <YStack aria-hidden pointerEvents="none">
        {children}
      </YStack>
    </Pressable>
  )
}

/**
 * A value square with its − and + inside it, along the bottom, split by a
 * hairline. When `editable` is true, the value also takes direct numeric input.
 */
function Stepper({
  value,
  unit,
  label,
  note,
  min,
  step,
  editable = false,
  onChange,
  testID,
}: {
  value: number
  unit?: string
  label: string
  /** Said after the label, under the value: "load · each hand". */
  note?: string
  min: number
  step: number
  editable?: boolean
  onChange: (next: number) => void
  testID: string
}) {
  const roles = useSystemRoles()
  const hairline = hexWithAlpha(roles.words, DIVIDER_OPACITY)
  const [text, setText] = useState(String(value))

  const applyValue = (next: number) => {
    const clamped = Math.max(min, next)
    onChange(clamped)
    setText(String(clamped))
  }

  const handleChangeText = (raw: string) => {
    // Allow digits and at most one decimal point (e.g. 62.5), or the comma many regions type for it
    const cleaned = raw
      .replace(/,/g, '.')
      .replace(/[^0-9.]/g, '')
      .replace(/(\..*)\./g, '$1')
    setText(cleaned)
    if (cleaned === '' || cleaned === '.') {
      onChange(min)
      return
    }
    const parsed = Number.parseFloat(cleaned)
    if (Number.isFinite(parsed) && parsed >= min) {
      onChange(parsed)
    }
  }

  return (
    <YStack flex={1} minW={0} style={{ flexBasis: 0 }} testID={testID}>
      <ListCard>
        <YStack px="$3.5" pt="$3" pb="$2" gap="$1">
          <XStack items="baseline" gap="$1">
            {editable ? (
              <TextInput
                testID={`${testID}-value`}
                value={text}
                onChangeText={handleChangeText}
                onBlur={() => setText(String(value))}
                keyboardType="decimal-pad"
                // None on iPhone: for a number pad, React Native turns it into a
                // see-through bar above the keys, which took Log Set's taps (#390)
                returnKeyType={Platform.OS === 'ios' ? undefined : 'done'}
                selectTextOnFocus
                accessibilityLabel={`${label}${unit ? ` in ${unit}` : ''}${note ? `, ${note}` : ''}`}
                style={{
                  minWidth: 0,
                  width: Platform.OS === 'web' ? 0 : undefined,
                  flex: 1,
                  padding: 0,
                  margin: 0,
                  color: String(roles.words),
                  // What Title draws the reps in: phones have a bold face, the web thickens the regular
                  ...(Platform.OS === 'web'
                    ? { fontFamily: 'PlusJakartaSans', fontWeight: '700' as const }
                    : { fontFamily: 'PlusJakartaSansBold' }),
                  fontSize: TYPE_SCALE.title.size,
                  lineHeight: TYPE_SCALE.title.lineHeight,
                  fontVariant: ['tabular-nums'],
                }}
              />
            ) : (
              <Title numeric testID={`${testID}-value`}>
                {String(value)}
              </Title>
            )}
            {unit ? <Body>{unit}</Body> : null}
          </XStack>
          <Supporting testID={`${testID}-label`}>{note ? `${label} · ${note}` : label}</Supporting>
        </YStack>
        <XStack borderTopWidth={1} borderTopColor={hairline} testID={`${testID}-steps`}>
          <StepButton
            label={`Fewer ${label}`}
            disabled={value <= min}
            onPress={() => applyValue(Math.max(min, value - step))}
            testID={`${testID}-decrement`}
          >
            <Minus size={20} color={roles.words} />
          </StepButton>
          <YStack aria-hidden width={1} bg={hairline} />
          <StepButton
            label={`More ${label}`}
            onPress={() => applyValue(value + step)}
            testID={`${testID}-increment`}
          >
            <Plus size={20} color={roles.words} />
          </StepButton>
        </XStack>
      </ListCard>
    </YStack>
  )
}

/** What Save (or Log Set) hands back. A load of 0 is no load, a null RPE is none chosen. */
export interface SetEditValue {
  reps: number
  load: number
  rpe: number | null
}

/** "3 reps left": reps in reserve at an RPE. */
function repsLeft(rpe: number): string {
  const left = Math.max(0, 10 - rpe)
  if (left >= 5) return '5 or more reps left'
  return `${left} ${left === 1 ? 'rep' : 'reps'} left`
}

function SetEditFields({
  sport,
  scheme,
  data,
  onSave,
  onSaveWithoutLogging,
  onUnlog,
  onSkip,
  testID,
}: {
  sport: Sport | string
  scheme: Scheme
  data: SetEditData
  onSave?: (set: SetEditValue) => void
  onSaveWithoutLogging?: (set: SetEditValue) => void
  onUnlog?: () => void
  onSkip?: () => void
  testID: string
}) {
  const roles = useSystemRoles()
  const hairline = hexWithAlpha(roles.words, DIVIDER_OPACITY)
  const [reps, setReps] = useState(data.reps)
  const [load, setLoad] = useState(data.load)
  const [rpe, setRpe] = useState(data.rpe)
  const [rpeChosen, setRpeChosen] = useState(!data.rpeNotChosen)
  const chooseRpe = (option: number) => {
    setRpe(option)
    setRpeChosen(true)
  }
  const value: SetEditValue = { reps, load, rpe: rpeChosen ? rpe : null }

  const describeRpe = (value: number) => {
    if (!data.usesConditioningRpe) return repsLeft(value)
    if (value === 6 || value === 7) return 'Can say a short phrase'
    if (value === 8) return 'Can say only a few words'
    return 'Effort out of 10'
  }

  const showUnlog = Boolean(data.isLogged && onUnlog)
  const showPlan = Boolean(!data.isLogged && data.canSaveWithoutLogging && onSaveWithoutLogging)
  const showSkip = Boolean(!data.isSkipped && onSkip)

  return (
    <YStack gap="$3">
      <XStack gap="$3">
        <Stepper
          value={reps}
          label={data.countLabel ?? 'reps'}
          min={1}
          step={1}
          onChange={setReps}
          testID={`${testID}-reps`}
        />
        <Stepper
          value={load}
          unit={data.loadUnit}
          label="load"
          note={data.loadEachHand ? 'each hand' : undefined}
          min={0}
          step={LOAD_STEP}
          editable
          onChange={setLoad}
          testID={`${testID}-load`}
        />
      </XStack>

      {data.loadHint ? (
        <Supporting numeric testID={`${testID}-load-hint`}>
          {data.loadHint}
        </Supporting>
      ) : null}

      {rpe !== null ? (
        <ListCard testID={`${testID}-rpe`}>
          <YStack px="$3.5" py="$3" gap="$2">
            <XStack items="baseline" justify="space-between" gap="$2">
              <XStack items="baseline" gap="$2">
                <Overline>RPE</Overline>
                <Body numeric fontWeight="700" testID={`${testID}-rpe-value`}>
                  {String(rpe)}
                </Body>
              </XStack>
              <Supporting>{describeRpe(rpe)}</Supporting>
            </XStack>
            <XStack gap="$1.5" role="radiogroup" accessibilityLabel="Rate of perceived exertion">
              {RPE_OPTIONS.map((option) => {
                const selected = rpe === option
                return (
                  <Pressable
                    key={option}
                    testID={`${testID}-rpe-${option}`}
                    role="radio"
                    accessibilityRole="radio"
                    accessibilityLabel={`RPE ${option}, ${describeRpe(option)}`}
                    accessibilityState={{ selected }}
                    aria-checked={selected}
                    onPress={() => chooseRpe(option)}
                    {...spaceActivates(() => chooseRpe(option))}
                    style={({ pressed }): ViewStyle => ({
                      flex: 1,
                      minHeight: MIN_TOUCH,
                      borderRadius: RADIUS_ROLES.control,
                      borderWidth: selected ? 2 : 1,
                      borderColor: String(selected ? roles.marker : hairline),
                      backgroundColor: 'transparent',
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: pressed ? MUTED_OPACITY : 1,
                      cursor: Platform.OS === 'web' ? 'pointer' : 'auto',
                    })}
                  >
                    <Text
                      fontFamily="$body"
                      fontSize={TYPE_SCALE.body.size}
                      fontWeight={selected ? '700' : '500'}
                      color={selected ? roles.marker : roles.words}
                      fontVariant="tabular-nums"
                      selectable={false}
                    >
                      {String(option)}
                    </Text>
                  </Pressable>
                )
              })}
            </XStack>
          </YStack>
        </ListCard>
      ) : null}

      <ActionButton
        label={data.primaryLabel ?? 'Save'}
        accessibilityLabel={
          data.primaryLabel === 'Log Set'
            ? `Log Set, ${countPhrase(reps, data.countLabel)}`
            : undefined
        }
        onPress={() => onSave?.(value)}
        sport={sport}
        scheme={scheme}
        testID={`${testID}-primary`}
      />

      {showUnlog || showPlan || showSkip ? (
        <XStack items="center" justify="space-between" gap="$3">
          {showUnlog ? (
            <TextAction label="Un-log set" onPress={onUnlog} testID={`${testID}-unlog`} />
          ) : showPlan ? (
            // The set in hand, planned before lifting (a load added): kept, not logged
            <TextAction
              label="Save without logging"
              onPress={() => onSaveWithoutLogging?.(value)}
              testID={`${testID}-save-without-logging`}
            />
          ) : (
            <YStack />
          )}
          {showSkip ? (
            <TextAction label="Skip set" onPress={onSkip} testID={`${testID}-skip`} />
          ) : null}
        </XStack>
      ) : null}
    </YStack>
  )
}

export interface SetEditSheetProps {
  sport: Sport | string
  scheme: Scheme
  open: boolean
  onOpenChange?: (open: boolean) => void
  /** The set being edited. The steppers start from it each time the sheet opens. */
  data: SetEditData
  /** The button: Log Set (the set in hand), or Save (a logged set, or a later one: plans it). */
  onSave?: (set: SetEditValue) => void
  /**
   * The set in hand's quiet second action: keep the reps and load as its plan
   * without logging it. Shown when `data.canSaveWithoutLogging`.
   */
  onSaveWithoutLogging?: (set: SetEditValue) => void
  /** Clear a logged set back to unlogged. */
  onUnlog?: () => void
  /** Mark this set as skipped. */
  onSkip?: () => void
  testID: string
}

/**
 * The Set edit sheet (a `SystemSheet`), to open over Execute. Steppers + direct
 * numeric weight input, inline RPE selector, Log Set or Save, and quiet
 * Save without logging / Un-log / Skip actions.
 */
export function SetEditSheet({
  sport,
  scheme,
  open,
  onOpenChange,
  data,
  onSave,
  onSaveWithoutLogging,
  onUnlog,
  onSkip,
  testID,
}: SetEditSheetProps) {
  const close = () => onOpenChange?.(false)
  return (
    <SystemSheet
      open={open}
      onOpenChange={(next) => onOpenChange?.(next)}
      sport={sport}
      scheme={scheme}
      title={data.title}
      snapPoints={[56]}
      // Tall enough on iPhone that the actions clear the number pad (#390)
      keyboardSnapPoints={Platform.OS === 'ios' ? [92] : [82]}
      headerAction={
        <TextAction
          label="Close"
          accessibilityLabel="Close set edit"
          onPress={close}
          testID={`${testID}-close`}
        />
      }
      testID={`${testID}-sheet`}
    >
      {/* Keyed by the set, so a different set starts from its own values */}
      <SetEditFields
        key={`${data.title}:${data.reps}:${data.load}:${data.rpe}:${data.rpeNotChosen ? 0 : 1}:${data.isLogged ? 1 : 0}:${data.isSkipped ? 1 : 0}`}
        sport={sport}
        scheme={scheme}
        data={data}
        onSave={onSave}
        onSaveWithoutLogging={onSaveWithoutLogging}
        onUnlog={onUnlog}
        onSkip={onSkip}
        testID={testID}
      />
    </SystemSheet>
  )
}

export interface SetEditScreenProps extends Omit<
  SetEditSheetProps,
  'sport' | 'scheme' | 'open' | 'testID'
> {
  sport?: Sport | string
  scheme?: Scheme
  /** Whether the sheet is open. Default true: this is the Set edit state. */
  open?: boolean
  /** Execute, beneath the sheet. */
  execute: ExecuteData
  testID?: string
}

/**
 * Set edit (Instrument). A `SystemSheet` on Execute. No court.
 */
export function SetEditScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  open = true,
  execute,
  testID = 'set-edit',
  ...sheet
}: SetEditScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <YStack flex={1}>
        <ExecuteView
          sport={sport}
          scheme={scheme}
          data={execute}
          testID={`${testID}-execute`}
          hiddenFromAccessibility={open}
        />
        <SetEditSheet sport={sport} scheme={scheme} open={open} testID={testID} {...sheet} />
      </YStack>
    </SystemThemeProvider>
  )
}
