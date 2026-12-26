import React, { useState } from 'react'
import { Pressable } from 'react-native'
import { Check } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import {
  BODYWEIGHT_SETUP,
  GYM_SETUP,
  HOME_GEAR,
  PRESET_LABELS,
  presetOf,
  type EquipmentPreset,
  type EquipmentSetup,
} from '../lib/trainingEquipment'
import {
  Body,
  MAX_FONT_SCALE,
  MUTED_OPACITY,
  spaceActivates,
  useFontScale,
  useSystemRoles,
} from './system'
import { MIN_TOUCH, Segmented } from './screens/training/TrainingParts'

export const GEAR_LABELS: Record<(typeof HOME_GEAR)[number], string> = {
  dumbbell: 'Dumbbells',
  band: 'Bands',
  bench: 'Bench',
  kettlebell: 'Kettlebells',
  pull_up_bar: 'Pull-up bar',
  box: 'Box',
  medicine_ball: 'Medicine ball',
  suspension_trainer: 'Suspension straps',
}

const PRESETS = (['gym', 'home', 'bodyweight'] as const).map((value) => ({
  value,
  label: PRESET_LABELS[value],
}))

export interface TrainingEquipmentProps {
  value: EquipmentSetup
  /** `homeGear`: what Home brings back from now on. Empty: they unticked everything. Undefined: never chosen. */
  onChange: (next: EquipmentSetup, homeGear?: string[]) => void
  /** The same, kept from before this was on screen, for when `value` has no gear. */
  remembered?: readonly string[]
  /** Limits the Home checkboxes to these options (a single workout's). Default: all. */
  gear?: readonly string[]
  disabled?: boolean
  testID: string
}

/**
 * Gym, Home or Bodyweight, as one segmented choice. Bodyweight is Home with
 * nothing ticked, so the stored setup keeps its two modes. Home remembers its
 * gear: leaving it and coming back restores the ticks.
 */
export function TrainingEquipment({
  value,
  onChange,
  remembered,
  gear,
  disabled = false,
  testID,
}: TrainingEquipmentProps) {
  const roles = useSystemRoles()
  const fontScale = useFontScale()
  const scale = Math.min(fontScale, MAX_FONT_SCALE.running)
  const options = gear ? HOME_GEAR.filter((item) => gear.includes(item)) : HOME_GEAR
  const [homeGear, setHomeGear] = useState(
    value.mode === 'home' && value.gear.length > 0 ? value.gear : remembered && [...remembered]
  )
  // Home picked with nothing ticked yet stays Home on screen while the athlete ticks
  const [choosingHome, setChoosingHome] = useState(false)
  const preset = presetOf(value)
  const shown: EquipmentPreset = preset === 'bodyweight' && choosingHome ? 'home' : preset

  const setGear = (next: string[]) => {
    setChoosingHome(true)
    // Unticking everything clears what Home brings back, too
    setHomeGear(next)
    onChange({ mode: 'home', gear: next }, next)
  }
  const pick = (next: EquipmentPreset) => {
    if (next === shown) return
    if (next !== 'home') {
      setChoosingHome(false)
      onChange(next === 'gym' ? GYM_SETUP : BODYWEIGHT_SETUP, homeGear)
      return
    }
    if (homeGear?.length) {
      onChange({ mode: 'home', gear: homeGear }, homeGear)
      return
    }
    // Nothing to restore: the athlete ticks what they have
    setChoosingHome(true)
    if (value.mode !== 'home') onChange(BODYWEIGHT_SETUP, homeGear)
  }

  return (
    <YStack gap="$2" testID={`${testID}-selector`}>
      <Segmented
        options={PRESETS}
        value={shown}
        onChange={pick}
        label="Training equipment"
        // Equal thirds keep Home centred; large text sizes each segment to its word, and one
        // that doesn't fit goes on a line of its own
        fitContent={fontScale > 1}
        wraps={fontScale > 1}
        disabled={disabled}
        testID={testID}
      />
      {shown === 'home' && options.length > 0 ? (
        <XStack flexWrap="wrap" columnGap="$2" role="group" accessibilityLabel="Home gear">
          {options.map((item) => {
            const checked = value.gear.includes(item)
            const toggle = () =>
              setGear(
                checked ? value.gear.filter((entry) => entry !== item) : [...value.gear, item]
              )
            return (
              <Pressable
                key={item}
                testID={`${testID}-gear-${item}`}
                accessibilityRole="checkbox"
                accessibilityLabel={GEAR_LABELS[item]}
                accessibilityState={{ checked, disabled }}
                aria-checked={checked}
                disabled={disabled}
                onPress={disabled ? undefined : toggle}
                {...spaceActivates(disabled ? undefined : toggle)}
                style={({ pressed }) => ({
                  // One fixed width, no grow: every line, the last included,
                  // starts its columns at the same x. Large text fits fewer;
                  // a cell never outgrows a narrow screen, and its label wraps.
                  width: 140 * scale,
                  maxWidth: '100%',
                  minHeight: MIN_TOUCH,
                  justifyContent: 'center',
                  opacity: pressed || disabled ? MUTED_OPACITY : 1,
                })}
              >
                <XStack items="center" gap="$2" pointerEvents="none">
                  <YStack
                    width={20}
                    height={20}
                    rounded="$1"
                    borderWidth={1.5}
                    borderColor={checked ? roles.marker : roles.words}
                    // Unchecked matches an unselected segment's outline, so the gear stays secondary
                    opacity={checked ? 1 : MUTED_OPACITY}
                    items="center"
                    justify="center"
                    shrink={0}
                  >
                    {checked ? <Check size={16} color={roles.marker} /> : null}
                  </YStack>
                  <Body shrink={1}>{GEAR_LABELS[item]}</Body>
                </XStack>
              </Pressable>
            )
          })}
        </XStack>
      ) : null}
    </YStack>
  )
}
