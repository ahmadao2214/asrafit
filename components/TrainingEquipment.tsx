import React, { useState } from 'react'
import { Platform, Pressable } from 'react-native'
import { Check, ChevronDown, ChevronUp } from '@tamagui/lucide-icons'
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
  onChange: (next: EquipmentSetup) => void
  /** Limits the Home checkboxes to these options (a single workout's). Default: all. */
  gear?: readonly string[]
  /**
   * Fold the Home checkboxes behind a "Home gear" row that names what is
   * ticked, for a screen whose subject is something else (a workout).
   */
  collapseGear?: boolean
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
  gear,
  collapseGear = false,
  disabled = false,
  testID,
}: TrainingEquipmentProps) {
  const roles = useSystemRoles()
  const fontScale = useFontScale()
  const scale = Math.min(fontScale, MAX_FONT_SCALE.running)
  const options = gear ? HOME_GEAR.filter((item) => gear.includes(item)) : HOME_GEAR
  const [homeGear, setHomeGear] = useState(value.mode === 'home' ? value.gear : [])
  // Home picked with nothing ticked yet stays Home on screen while the athlete ticks
  const [choosingHome, setChoosingHome] = useState(false)
  const [open, setOpen] = useState(false)
  const preset = presetOf(value)
  const shown: EquipmentPreset = preset === 'bodyweight' && choosingHome ? 'home' : preset
  const gearOpen = !collapseGear || open

  const setGear = (next: string[]) => {
    setChoosingHome(true)
    // Unticking everything clears what Home brings back, too
    setHomeGear(next)
    onChange({ mode: 'home', gear: next })
  }
  const pick = (next: EquipmentPreset) => {
    if (next === shown) return
    if (next !== 'home') {
      setChoosingHome(false)
      onChange(next === 'gym' ? GYM_SETUP : BODYWEIGHT_SETUP)
      return
    }
    if (homeGear.length > 0) {
      onChange({ mode: 'home', gear: homeGear })
      return
    }
    // Nothing to restore: open the list so the athlete can tick what they have
    setChoosingHome(true)
    setOpen(true)
    if (value.mode !== 'home') onChange(BODYWEIGHT_SETUP)
  }

  const toggleOpen = () => {
    // Home with nothing ticked is Bodyweight: say so once the list closes
    if (open && value.gear.length === 0) setChoosingHome(false)
    setOpen(!open)
  }

  const ticked = options.filter((item) => value.gear.includes(item))
  // Nothing ticked at all closes to Bodyweight, so an empty summary means
  // the saved gear is for other workouts
  const summary =
    ticked.length > 0 ? ticked.map((item) => GEAR_LABELS[item]).join(', ') : 'None for this workout'
  const Chevron = open ? ChevronUp : ChevronDown

  return (
    <YStack gap="$2" testID={`${testID}-selector`}>
      <Segmented
        options={PRESETS}
        value={shown}
        onChange={pick}
        label="Training equipment"
        // Equal thirds keep Home centred; large text sizes each segment to its word
        fitContent={fontScale > 1}
        disabled={disabled}
        testID={testID}
      />
      {shown === 'home' && options.length > 0 ? (
        <YStack>
          {collapseGear ? (
            <Pressable
              testID={`${testID}-gear`}
              accessibilityRole="button"
              // Open, the row names no summary: the checkboxes below say it
              accessibilityLabel={open ? 'Home gear' : `Home gear: ${summary}`}
              aria-expanded={open}
              accessibilityState={{ expanded: open, disabled }}
              // React Native's iOS renderer only speaks the expanded state when true.
              accessibilityValue={
                Platform.OS === 'ios' && !open ? { text: 'collapsed' } : undefined
              }
              disabled={disabled}
              onPress={toggleOpen}
              style={({ pressed }) => ({ opacity: pressed || disabled ? MUTED_OPACITY : 1 })}
            >
              <XStack minH={MIN_TOUCH} items="center" gap="$2">
                {/* text="left": RNW renders role="button" with the UA's centred text. */}
                <Body flex={1} text="left">
                  Home gear
                </Body>
                {!open ? (
                  <Body fontWeight="600" shrink={1} numberOfLines={1}>
                    {summary}
                  </Body>
                ) : null}
                <Chevron size={18} color={roles.words} />
              </XStack>
            </Pressable>
          ) : null}
          {gearOpen ? (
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
      ) : null}
    </YStack>
  )
}
