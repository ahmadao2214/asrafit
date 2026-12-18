import { Lock } from '@tamagui/lucide-icons'
import { XStack } from 'tamagui'
import { setupLabel, type EquipmentSetup } from '../../../lib/trainingEquipment'
import { Body, Supporting, TextAction, useSystemRoles } from '../../system'
import { TrainingEquipment } from '../../TrainingEquipment'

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
  /** Starts the picker afresh, with its remembered Home gear, for each workout. */
  workoutId?: string
  setup: EquipmentSetup
  locked: boolean
  changes: Change[]
  /** The Home options this workout can use; all of them when unknown. */
  gear?: readonly string[]
  onChange: (setup: EquipmentSetup) => void
}

/**
 * Gym, Home or Bodyweight for this workout, shown straight away: one tap
 * changes the lifts below. A started workout shows its setup on the meta line
 * instead (LockedSetup).
 */
export function WorkoutEquipment({
  equipment,
  disabled,
}: {
  equipment: WorkoutEquipmentProps
  disabled: boolean
}) {
  if (equipment.locked) return null
  return (
    <TrainingEquipment
      key={equipment.workoutId}
      testID="workout-equipment"
      value={equipment.setup}
      gear={equipment.gear}
      collapseGear
      disabled={disabled}
      onChange={equipment.onChange}
    />
  )
}

/** A started workout's setup, read-only, set beside the time and exercise count. */
export function LockedSetup({ setup }: { setup: EquipmentSetup }) {
  const roles = useSystemRoles()
  const label = setupLabel(setup)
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
 * lift row's own line already names the gear, so the note adds no caption. A
 * lift with no substitute can be skipped. Inside the Warm-up row, which lists
 * no drills, the note names the drill and what it is missing.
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
  const info = warmup
    ? [name, !replacementName && !skipped ? `Needs ${change.missing.join(', ')}` : '']
        .filter(Boolean)
        .join(' · ')
    : ''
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
