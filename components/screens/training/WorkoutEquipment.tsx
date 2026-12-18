import { useState } from 'react'
import { Pressable } from 'react-native'
import { ChevronDown, ChevronUp } from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import type { EquipmentSetup } from '../../../lib/trainingEquipment'
import { Body, MUTED_OPACITY, Supporting, TextAction, useSystemRoles } from '../../system'
import { TrainingEquipment } from '../../TrainingEquipment'
import { MIN_TOUCH } from './TrainingParts'

type Change = {
  name: string
  sourceName: string
  sourceSlug: string
  replacementName?: string
  missing: string[]
  restored: boolean
  warmup: boolean
  index: number
  skipped: boolean
  onToggle: () => void
}

export interface WorkoutEquipmentProps {
  setup: EquipmentSetup
  locked: boolean
  changes: Change[]
  /** The Home options this workout can use; all of them when unknown. */
  gear?: readonly string[]
  onChange: (setup: EquipmentSetup) => void
}

export function WorkoutEquipment({
  equipment,
  disabled,
}: {
  equipment: WorkoutEquipmentProps
  disabled: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const roles = useSystemRoles()
  const { setup, locked } = equipment
  const label = setup.mode === 'gym' ? 'Gym' : 'Home'
  if (locked) return <Supporting>{label} equipment · Locked for this workout</Supporting>
  const Chevron = expanded ? ChevronUp : ChevronDown
  return (
    <YStack>
      <Pressable
        testID="workout-equipment"
        accessibilityRole="button"
        accessibilityLabel={`Equipment for this workout, ${label}`}
        accessibilityState={{ expanded, disabled }}
        disabled={disabled}
        onPress={() => setExpanded((value) => !value)}
        style={({ pressed }) => ({ opacity: pressed || disabled ? MUTED_OPACITY : 1 })}
      >
        <XStack minH={MIN_TOUCH} items="center" gap="$2">
          {/* text="left": RNW renders role="button" with the UA's centred text. */}
          <Body flex={1} text="left">
            Equipment for this workout
          </Body>
          {!expanded ? <Body fontWeight="600">{label}</Body> : null}
          <Chevron size={18} color={roles.words} />
        </XStack>
      </Pressable>
      {expanded ? (
        <TrainingEquipment
          testID="workout-equipment"
          value={setup}
          gear={equipment.gear}
          disabled={disabled}
          onChange={equipment.onChange}
        />
      ) : null}
    </YStack>
  )
}

export function EquipmentNote({ change, disabled }: { change: Change; disabled: boolean }) {
  const { sourceName, sourceSlug, replacementName, restored, skipped, warmup } = change
  const info = skipped
    ? 'Skipped for this workout'
    : restored
      ? `Requires ${change.missing.join(', ')}`
      : replacementName
        ? `Replaces ${sourceName}`
        : `Requires ${change.missing.join(', ')}. No substitute available.`
  const action = restored
    ? `Use ${replacementName}`
    : replacementName
      ? 'Restore original'
      : skipped
        ? 'Undo skip'
        : 'Skip'
  const kind = replacementName ? 'swap' : 'gap'
  return (
    <XStack px="$4" pb="$2" gap="$2" items="center">
      <Supporting
        flex={1}
        testID={`equipment-${kind}-${sourceSlug}`}
        accessibilityLiveRegion="polite"
      >
        {warmup ? `${change.name} · ` : ''}
        {info}
      </Supporting>
      <TextAction
        testID={`equipment-${replacementName ? 'restore' : 'skip'}-${sourceSlug}`}
        disabled={disabled}
        onPress={change.onToggle}
        label={action}
        accessibilityLabel={`${action}, ${sourceName}`}
      />
    </XStack>
  )
}
