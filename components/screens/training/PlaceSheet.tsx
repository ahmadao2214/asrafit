import React from 'react'
import { presetOf, type EquipmentPreset, type EquipmentSetup } from '../../../lib/trainingEquipment'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { SystemSheet, TextAction } from '../../system'
import { TrainingEquipment } from '../../TrainingEquipment'

const PLACES: Record<EquipmentPreset, string> = {
  gym: 'At the gym',
  home: 'At home',
  bodyweight: 'Bodyweight',
}
export const placeText = (place: EquipmentSetup) => PLACES[presetOf(place)]

/** Where this workout happens. The rows behind it change on every tap. */
export function PlaceSheet({
  sport,
  scheme,
  open,
  place,
  gear,
  onChange,
  onClose,
}: {
  sport: Sport | string
  scheme: Scheme
  open: boolean
  place: EquipmentSetup
  /** The Home gear this workout can use. All of it when unknown. */
  gear?: readonly string[]
  onChange: (place: EquipmentSetup) => void
  onClose: () => void
}) {
  return (
    <SystemSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      sport={sport}
      scheme={scheme}
      title="Where are you training?"
      snapPoints={[46]}
      headerAction={
        <TextAction
          label="Close"
          accessibilityLabel="Close where you train"
          onPress={onClose}
          testID="workout-place-close"
        />
      }
      testID="workout-place"
    >
      <TrainingEquipment testID="workout-equipment" value={place} gear={gear} onChange={onChange} />
    </SystemSheet>
  )
}
