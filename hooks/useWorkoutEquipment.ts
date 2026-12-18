import { useEffect, useState } from 'react'
import { useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import type { EquipmentSetup } from '../lib/trainingEquipment'
import { isWarmupExercise } from '../lib/executionOrder'
import { athleteDayOf } from '../lib/trainingScreens'
import { useScaledWorkout } from './useScaledWorkout'

type Selection = {
  id: string
  setup: EquipmentSetup
  restore: number[]
  skip: number[]
}

function toggle(indices: number[], index: number) {
  return indices.includes(index) ? indices.filter((i) => i !== index) : [...indices, index]
}

/** A draft belongs to one visit to an unstarted workout. Only Start persists it. */
export function useWorkoutEquipment(
  id: Id<'program_templates'> | undefined,
  now: Date,
  locked: boolean
) {
  const base = useScaledWorkout(id, now)
  const [draft, setDraft] = useState<Selection>()
  const selection = !locked && draft?.id === id ? draft : undefined
  const preview = useQuery(
    api.programTemplates.getWorkoutWithScaling,
    id && selection && base?.equipmentSetup
      ? {
          templateId: id,
          ...athleteDayOf(now),
          equipmentSetup: selection.setup,
          restoreIndices: selection.restore,
        }
      : 'skip'
  )
  const [previous, setPrevious] = useState<typeof base>()
  useEffect(() => {
    if (preview) setPrevious(preview)
  }, [preview])
  useEffect(() => {
    setDraft(undefined)
    setPrevious(undefined)
  }, [id, locked])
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
  if (!template || !setup || !id) return { template, updating }

  const current = selection ?? { id, setup, restore: [], skip: [] }
  const changes = template.exercises.flatMap((row, index) => {
    if (!('equipmentChange' in row) || !row.equipmentChange) return []
    const change = row.equipmentChange
    const skipped = current.skip.includes(index)
    return [
      {
        ...change,
        index,
        name: row.exercise?.name ?? change.sourceName,
        warmup: isWarmupExercise(row),
        skipped,
        onToggle: () =>
          setDraft(
            change.replacementName
              ? { ...current, restore: toggle(current.restore, index) }
              : { ...current, skip: toggle(current.skip, index) }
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
      onChange: (next: EquipmentSetup) => setDraft({ id, setup: next, restore: [], skip: [] }),
    },
    startArgs: locked
      ? undefined
      : {
          equipmentSetup: setup,
          previewExerciseIds: template.exercises.map((row) => row.exerciseId),
          restoreIndices: current.restore,
          skipEquipmentIndices: changes
            .filter((c) => c.skipped && !c.replacementName)
            .map((c) => c.index),
        },
  }
}
