import { useRef } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { useOptionalQuery } from '../../hooks/useOptionalQuery'
import type { Scheme, Sport } from '../../lib/sportTokens'
import type { EquipmentSetup } from '../../lib/trainingEquipment'
import { TrainingEquipmentSheet } from './TrainingEquipmentSheet'

export interface ProfileEquipmentSheetProps {
  /** The account both saves are for. The server refuses one that lands after another signed in. */
  userId: Id<'users'>
  open: boolean
  equipment: EquipmentSetup
  onClose: () => void
  sport: Sport | string
  scheme: Scheme
}

/** Profile's Training equipment with the weights they own, and both saves. */
export function ProfileEquipmentSheet({ userId, equipment, ...sheet }: ProfileEquipmentSheetProps) {
  const saveSetup = useMutation(api.userPrograms.setEquipmentSetup)
  const saveWeights = useMutation(api.userPrograms.setHomeWeights)
  // Profile and the equipment itself work without the weights. Closed without an answer it stops
  // asking, so opening it again asks anew. With one it keeps listening, and opens on what is saved.
  const answered = useRef(false)
  const program = useOptionalQuery(
    api.userPrograms.getCurrentUserProgram,
    sheet.open || answered.current ? {} : 'skip',
    'home-weights'
  )
  answered.current = program !== undefined

  return (
    <TrainingEquipmentSheet
      {...sheet}
      value={equipment}
      weights={program === undefined ? undefined : (program?.homeWeights ?? {})}
      onSaveWeights={(homeWeights) => saveWeights({ homeWeights, expectedUserId: userId })}
      onSaveSetup={(equipmentSetup) => saveSetup({ equipmentSetup, expectedUserId: userId })}
    />
  )
}
