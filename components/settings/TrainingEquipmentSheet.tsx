import { useState } from 'react'
import { YStack } from 'tamagui'
import type { Scheme, Sport } from '../../lib/sportTokens'
import type { EquipmentSetup } from '../../lib/trainingEquipment'
import { ReplayExcludedSurface } from '../ReplayExcludedSurface'
import { TrainingEquipment } from '../TrainingEquipment'
import { FeedbackError } from '../feedback/FeedbackParts'
import { ActionButton, SystemSheet, TextAction } from '../system'

interface TrainingEquipmentSheetProps {
  open: boolean
  value: EquipmentSetup
  onClose: () => void
  onSave: (next: EquipmentSetup) => Promise<unknown>
  sport: Sport | string
  scheme: Scheme
}

export function TrainingEquipmentSheet({
  open,
  value,
  onClose,
  onSave,
  sport,
  scheme,
}: TrainingEquipmentSheetProps) {
  const [draft, setDraft] = useState<EquipmentSetup | null>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const changed =
    draft &&
    (draft.mode !== value.mode ||
      draft.gear.length !== value.gear.length ||
      draft.gear.some((item) => !value.gear.includes(item)))

  const close = () => {
    setDraft(null)
    setFailed(false)
    onClose()
  }

  const save = async () => {
    if (saving || !changed) return
    setSaving(true)
    setFailed(false)
    try {
      await onSave(draft)
      close()
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <SystemSheet
      sport={sport}
      scheme={scheme}
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      title="Training equipment"
      snapPoints={[68]}
      testID="settings-equipment-sheet"
      headerAction={
        <TextAction
          label={saving ? 'Close' : 'Cancel'}
          onPress={close}
          testID="settings-equipment-cancel"
        />
      }
    >
      <ReplayExcludedSurface>
        <YStack gap="$4">
          <TrainingEquipment
            value={draft ?? value}
            onChange={(next) => {
              setFailed(false)
              setDraft(next)
            }}
            disabled={saving}
            testID="settings-equipment"
          />
          {failed && draft ? (
            <FeedbackError testID="settings-equipment-error">
              We couldn’t save your equipment. Try again.
            </FeedbackError>
          ) : null}
          <ActionButton
            label="Save changes"
            onPress={save}
            disabled={!changed}
            loading={saving}
            loadingLabel="Saving…"
            testID="settings-equipment-save"
          />
        </YStack>
      </ReplayExcludedSurface>
    </SystemSheet>
  )
}
