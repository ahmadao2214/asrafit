import React, { useEffect } from 'react'
import { YStack } from 'tamagui'
import type { RackView } from '../../../hooks/useRackSaving'
import { WEIGHT_KINDS, ownedWords, type WeightKind } from '../../../lib/homeRack'
import { SPACE } from '../../../lib/spaceScale'
import { presetOf, type EquipmentPreset, type EquipmentSetup } from '../../../lib/trainingEquipment'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { Divider, SystemSheet, TextAction } from '../../system'
import { KIND_NAMES, useRackPages } from '../../equipment/useRackPages'
import { WeightArtPreload } from '../../equipment/WeightArt'
import { FeedbackError } from '../../feedback/FeedbackParts'
import { ReplayExcludedSurface } from '../../ReplayExcludedSurface'
import { TrainingEquipment } from '../../TrainingEquipment'
import { StepIn } from '../onboarding/SavePlanParts'
import { RecordRow } from '../record/RecordRow'

const PLACES: Record<EquipmentPreset, string> = {
  gym: 'At the gym',
  home: 'At home',
  bodyweight: 'Bodyweight',
}
export const placeText = (place: EquipmentSetup) => PLACES[presetOf(place)]

/**
 * Where this workout happens, and the weights they own. The rows behind it change on every tap,
 * and with other weights once their rack closes.
 */
export function PlaceSheet({
  sport,
  scheme,
  open,
  place,
  homeGear,
  gear,
  rack,
  onChange,
  onClose,
}: {
  sport: Sport | string
  scheme: Scheme
  open: boolean
  place: EquipmentSetup
  /** What Home brings back, also after this sheet was closed. */
  homeGear?: readonly string[]
  /** The Home gear this workout can use. All of it when unknown. */
  gear?: readonly string[]
  /** Their weights. Undefined where the server doesn't send them. */
  rack?: RackView
  onChange: (place: EquipmentSetup, homeGear?: string[]) => void
  onClose: () => void
}) {
  const pages = useRackPages({
    value: rack?.value ?? {},
    onChange: (next) => rack?.onChange(next),
    testID: 'workout-weights',
  })
  const { page } = pages
  const isOnRack = page !== null
  const send = rack?.send
  // Leaving a rack saves it. `useRackSaving` does when the whole sheet goes
  useEffect(() => {
    if (!isOnRack) send?.()
  }, [isOnRack, send])
  // Leaving the screen closes the sheet from outside, whatever page it is on
  useEffect(() => {
    if (open || !isOnRack) return
    // Takes a weight still being typed along
    pages.back()
    pages.reset()
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const kinds = rack
    ? WEIGHT_KINDS.filter((kind) => place.mode === 'home' && place.gear.includes(kind))
    : []
  const row = (kind: WeightKind) => {
    const words = ownedWords(rack?.value[kind] ?? { fixed: [] })
    return (
      <RecordRow
        key={kind}
        label={`Your ${KIND_NAMES[kind].toLowerCase()}`}
        value={words || 'Add weights'}
        numericValue
        strongValue={!!words}
        onPress={() => pages.open(kind)}
        testID={`workout-weights-${kind}`}
      />
    )
  }
  return (
    <SystemSheet
      open={open}
      onOpenChange={(next) => {
        if (next) return
        // Escape and a tap outside leave a rack for this sheet's own page, like Back
        if (page) pages.back()
        else onClose()
      }}
      sport={sport}
      scheme={scheme}
      title="Where are you training?"
      titleRef={pages.titleRef}
      snapPoints={[46]}
      fitContentUpTo={92}
      // A slide on the rack that drifts down must not close it
      dismissOnSnapToBottom={!page}
      headerAction={
        <TextAction
          label="Close"
          accessibilityLabel="Close where you train"
          onPress={onClose}
          testID="workout-place-close"
        />
      }
      testID="workout-place"
      {...page?.sheet}
    >
      <ReplayExcludedSurface>
        {page?.content ?? (
          <StepIn key="place" from={pages.homeFrom}>
            <YStack gap="$2">
              <TrainingEquipment
                testID="workout-equipment"
                value={place}
                remembered={homeGear}
                gear={gear}
                onChange={onChange}
              />
              {kinds.length > 0 ? (
                // A row brings its own gutters, and its lines run the width of the text
                <YStack mx={-SPACE[4]}>
                  {kinds.map((kind) => [
                    <Divider key={`${kind}-line`} sport={sport} scheme={scheme} inset={SPACE[4]} />,
                    row(kind),
                  ])}
                </YStack>
              ) : null}
              {rack?.step === 'failed' ? (
                <YStack>
                  <FeedbackError testID="workout-weights-error">
                    We couldn’t save your weights.
                  </FeedbackError>
                  <TextAction
                    label="Try again"
                    onPress={rack.send}
                    testID="workout-weights-retry"
                  />
                </YStack>
              ) : null}
            </YStack>
            <WeightArtPreload scheme={scheme} />
          </StepIn>
        )}
      </ReplayExcludedSurface>
    </SystemSheet>
  )
}
