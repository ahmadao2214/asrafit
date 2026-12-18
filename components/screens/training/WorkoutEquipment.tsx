import { useState } from 'react'
import { Pressable } from 'react-native'
import { ChevronDown, ChevronUp, Lock } from '@tamagui/lucide-icons'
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
  // A started workout shows its setup on the meta line instead (LockedSetup)
  if (locked) return null
  const Chevron = expanded ? ChevronUp : ChevronDown
  return (
    <YStack>
      <Pressable
        testID="workout-equipment"
        accessibilityRole="button"
        accessibilityLabel={`Training at ${label}`}
        accessibilityState={{ expanded, disabled }}
        disabled={disabled}
        onPress={() => setExpanded((value) => !value)}
        style={({ pressed }) => ({ opacity: pressed || disabled ? MUTED_OPACITY : 1 })}
      >
        <XStack minH={MIN_TOUCH} items="center" gap="$2">
          {/* text="left": RNW renders role="button" with the UA's centred text. */}
          <Body flex={1} text="left">
            Training at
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

/** A started workout's setup, read-only, set beside the time and exercise count. */
export function LockedSetup({ setup }: { setup: EquipmentSetup }) {
  const roles = useSystemRoles()
  const label = setup.mode === 'gym' ? 'Gym' : 'Home'
  return (
    <XStack
      items="center"
      gap="$1.5"
      accessible
      accessibilityRole="text"
      accessibilityLabel={`Training at ${label}, locked for this workout`}
      testID="workout-equipment-locked-detail"
    >
      <Body aria-hidden>· {label}</Body>
      <Lock size={14} color={roles.words} />
    </XStack>
  )
}

/**
 * One control per change. A swap offers the other exercise both ways; the
 * Home setting already says why, so the row adds no caption. A lift with no
 * substitute names the missing gear and can be skipped.
 */
export function EquipmentNote({
  change,
  disabled,
  indent = 16,
}: {
  change: Change
  disabled: boolean
  /** Lines the action up with the row's title. */
  indent?: number
}) {
  const { name, sourceName, sourceSlug, replacementName, restored, skipped, warmup } = change
  const other = restored ? replacementName : sourceName
  const action = replacementName ? `Use ${other}` : skipped ? 'Undo skip' : 'Skip'
  const kind = replacementName ? 'swap' : 'gap'
  // Inside the Warm-up row the drill needs its name; a lift row already shows it
  const info = [
    warmup ? name : '',
    !replacementName && !skipped ? `Needs ${change.missing.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <XStack pl={indent} pr="$4" pb="$2" columnGap="$2" items="center" flexWrap="wrap">
      {info ? (
        <Supporting testID={`equipment-${kind}-${sourceSlug}`} accessibilityLiveRegion="polite">
          {info}
        </Supporting>
      ) : null}
      <TextAction
        testID={`equipment-${replacementName ? 'restore' : 'skip'}-${sourceSlug}`}
        disabled={disabled}
        onPress={change.onToggle}
        label={action}
        accessibilityLabel={
          replacementName ? `${action} instead of ${name}` : `${action}, ${sourceName}`
        }
      />
    </XStack>
  )
}
