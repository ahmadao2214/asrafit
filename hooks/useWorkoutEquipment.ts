import { useEffect, useState } from 'react'
import { useScreenFocused } from './useScreenFocused'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import type { EquipmentSetup } from '../lib/trainingEquipment'
import { isWarmupExercise } from '../lib/executionOrder'
import { athleteDayOf } from '../lib/trainingScreens'
import { slotKey } from '../convex/blockCompletion'
import type { WorkoutSlot } from '../lib/workoutSlot'
import type { useScaledWorkout } from './useScaledWorkout'

type Choices = { restore: number[]; skip: number[] }

type Selection = {
  id: string
  setup: EquipmentSetup
  /** Restores and Skips per setup, so a round trip through another mode keeps them. */
  choices: Record<string, Choices>
}

const NO_CHOICES: Choices = { restore: [], skip: [] }

/** One key per setup the athlete can pick: Gym, Bodyweight, or Home with its gear in any order. */
function setupKey(setup: EquipmentSetup) {
  if (setup.mode === 'gym') return 'gym'
  if (setup.gear.length === 0) return 'bodyweight'
  return `home:${[...new Set(setup.gear)].sort().join(',')}`
}

function toggle(indices: number[], index: number) {
  return indices.includes(index) ? indices.filter((i) => i !== index) : [...indices, index]
}

/**
 * A draft belongs to one visit to an unstarted workout. Only Start persists it.
 * Leaving a setup and coming back in the same visit keeps its Restores and Skips.
 * `base` is the workout before any change (useScaledWorkout); `slot` its copy,
 * only for a backend that takes one.
 */
export function useWorkoutEquipment(
  id: Id<'program_templates'> | undefined,
  now: Date,
  locked: boolean,
  base: ReturnType<typeof useScaledWorkout>['workout'],
  slot?: WorkoutSlot
) {
  const focused = useScreenFocused()
  const [draft, setDraft] = useState<Selection>()
  const selection = !locked && draft?.id === id ? draft : undefined
  const chosen = selection
    ? (selection.choices[setupKey(selection.setup)] ?? NO_CHOICES)
    : NO_CHOICES
  const preview = useQuery(
    api.programTemplates.getWorkoutWithScaling,
    id && selection && base?.equipmentSetup
      ? {
          templateId: id,
          ...athleteDayOf(now),
          ...(slot && { slot }),
          equipmentSetup: selection.setup,
          restoreIndices: chosen.restore,
        }
      : 'skip'
  )
  const [previous, setPrevious] = useState<typeof base>()
  useEffect(() => {
    if (preview) setPrevious(preview)
  }, [preview])
  const copy = slot && slotKey(slot)
  // Back switches tabs without necessarily unmounting this workout.
  useEffect(() => {
    setDraft(undefined)
    setPrevious(undefined)
  }, [id, copy, locked, focused])
  const updating = !!selection && !!base?.equipmentSetup && preview === undefined
  const template =
    selection && base?.equipmentSetup
      ? preview === undefined
        ? previous?._id === id
          ? previous
          : base
        : preview
      : base
  const setup = selection?.setup ?? template?.equipmentSetup
  // Unmount the picker on blur so its local Home selection also ends with the visit.
  if (!focused || !template || !setup || !id) return { template, updating }

  const current: Selection = selection ?? { id, setup, choices: {} }
  const key = setupKey(current.setup)
  const update = (next: Choices) =>
    setDraft({ ...current, choices: { ...current.choices, [key]: next } })
  const changes = template.exercises.flatMap((row, index) => {
    if (!('equipmentChange' in row) || !row.equipmentChange) return []
    const change = row.equipmentChange
    const skipped = chosen.skip.includes(index)
    return [
      {
        ...change,
        index,
        name: row.exercise?.name ?? change.sourceName,
        warmup: isWarmupExercise(row),
        skipped,
        onToggle: () =>
          update(
            change.replacementName
              ? { ...chosen, restore: toggle(chosen.restore, index) }
              : { ...chosen, skip: toggle(chosen.skip, index) }
          ),
      },
    ]
  })
  return {
    template,
    updating,
    control: {
      workoutId: String(id),
      setup,
      locked,
      changes,
      // An older backend sends no list: offer every option
      gear: 'equipmentGear' in template ? template.equipmentGear : undefined,
      onChange: (next: EquipmentSetup) => setDraft({ ...current, setup: next }),
    },
    startArgs: locked
      ? undefined
      : {
          equipmentSetup: setup,
          previewExerciseIds: template.exercises.map((row) => row.exerciseId),
          restoreIndices: chosen.restore,
          skipEquipmentIndices: changes
            .filter((c) => c.skipped && !c.replacementName)
            .map((c) => c.index),
        },
  }
}
