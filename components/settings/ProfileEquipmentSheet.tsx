import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { useOptionalQuery } from '../../hooks/useOptionalQuery'
import type { Scheme, Sport } from '../../lib/sportTokens'
import type { EquipmentSetup } from '../../lib/trainingEquipment'
import { TrainingEquipmentSheet, type EquipmentChanges } from './TrainingEquipmentSheet'

export interface ProfileEquipmentSheetProps {
  open: boolean
  equipment: EquipmentSetup
  onClose: () => void
  sport: Sport | string
  scheme: Scheme
}

/** Profile's Training equipment with the weights they own, and both saves. */
export function ProfileEquipmentSheet({ equipment, ...sheet }: ProfileEquipmentSheetProps) {
  const saveSetup = useMutation(api.userPrograms.setEquipmentSetup)
  const saveWeights = useMutation(api.userPrograms.setHomeWeights)
  // Profile and the equipment itself work without the weights
  const program = useOptionalQuery(api.userPrograms.getCurrentUserProgram, {}, 'home-weights')

  const save = async ({ homeWeights, equipmentSetup }: EquipmentChanges) => {
    // If the second fails, what is left to change is the setup alone, and Save sends that again
    if (homeWeights) await saveWeights({ homeWeights })
    if (equipmentSetup) await saveSetup({ equipmentSetup })
  }
  return (
    <TrainingEquipmentSheet
      {...sheet}
      value={equipment}
      weights={program === undefined ? undefined : (program?.homeWeights ?? {})}
      onSave={save}
    />
  )
}
