import React from 'react'
import { Pressable } from 'react-native'
import { Check } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { GYM_SETUP, HOME_GEAR, type EquipmentSetup } from '../lib/trainingEquipment'
import {
  Body,
  ChoiceRow,
  MAX_FONT_SCALE,
  MUTED_OPACITY,
  spaceActivates,
  useFontScale,
  useSystemRoles,
} from './system'

const GEAR_LABELS: Record<(typeof HOME_GEAR)[number], string> = {
  dumbbell: 'Dumbbells',
  band: 'Bands',
  bench: 'Bench',
  kettlebell: 'Kettlebells',
  pull_up_bar: 'Pull-up bar',
  box: 'Box',
  medicine_ball: 'Medicine ball',
  suspension_trainer: 'Suspension straps',
}

export interface TrainingEquipmentProps {
  value: EquipmentSetup
  onChange: (next: EquipmentSetup) => void
  /** Limits the Home checkboxes to these options (a single workout's). Default: all. */
  gear?: readonly string[]
  disabled?: boolean
  testID: string
}

export function TrainingEquipment({
  value,
  onChange,
  gear,
  disabled = false,
  testID,
}: TrainingEquipmentProps) {
  const roles = useSystemRoles()
  const scale = Math.min(useFontScale(), MAX_FONT_SCALE.running)
  const options = gear ? HOME_GEAR.filter((item) => gear.includes(item)) : HOME_GEAR
  return (
    <YStack gap="$3" testID={`${testID}-selector`}>
      <XStack role="radiogroup" accessibilityLabel="Training equipment" gap="$2" flexWrap="wrap">
        {(['gym', 'home'] as const).map((mode) => (
          <YStack key={mode} flex={1} minW={140}>
            <ChoiceRow
              sport={roles.sport}
              scheme={roles.scheme}
              label={mode === 'gym' ? 'Gym' : 'Home'}
              selected={value.mode === mode}
              disabled={disabled}
              onPress={() => {
                if (value.mode !== mode) onChange(mode === 'gym' ? GYM_SETUP : { mode, gear: [] })
              }}
              testID={`${testID}-${mode}`}
            />
          </YStack>
        ))}
      </XStack>
      {value.mode === 'home' && options.length > 0 ? (
        <XStack flexWrap="wrap" columnGap="$2" role="group" accessibilityLabel="Home gear">
          {options.map((item) => {
            const checked = value.gear.includes(item)
            const toggle = () => {
              const gear = checked
                ? value.gear.filter((entry) => entry !== item)
                : [...value.gear, item]
              onChange({ mode: 'home', gear })
            }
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
                  flexBasis: 140 * scale,
                  flexGrow: 1,
                  minHeight: 44,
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
                    // Unchecked matches an unselected ChoiceRow's outline, so the gear stays secondary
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
