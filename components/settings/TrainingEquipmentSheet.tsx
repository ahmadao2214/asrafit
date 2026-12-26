import { useEffect, useRef, useState } from 'react'
import { YStack } from 'tamagui'
import { useStillSaving } from '../../hooks/useStillSaving'
import {
  NO_WEIGHTS,
  WEIGHT_KINDS,
  changeSince,
  ownedWords,
  sameWeights,
  type HomeWeights,
  type WeightKind,
  type WeightsChange,
} from '../../lib/homeRack'
import { TRY_FROM_PROFILE, notSavedTitle } from '../../lib/saveMessages'
import { SPACE } from '../../lib/spaceScale'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { tellAthlete } from '../../lib/tellAthlete'
import type { EquipmentSetup } from '../../lib/trainingEquipment'
import { ReplayExcludedSurface } from '../ReplayExcludedSurface'
import { TrainingEquipment } from '../TrainingEquipment'
import { WeightArtPreload } from '../equipment/WeightArt'
import { KIND_NAMES, useRackPages } from '../equipment/useRackPages'
import { FeedbackError } from '../feedback/FeedbackParts'
import { StepIn } from '../screens/onboarding/SavePlanParts'
import { RecordRow } from '../screens/record/RecordRow'
import {
  ActionButton,
  Divider,
  MAX_FONT_SCALE,
  SystemSheet,
  TextAction,
  useFontScale,
} from '../system'

interface TrainingEquipmentSheetProps {
  open: boolean
  value: EquipmentSetup
  /** The weights they own. Undefined until they are known. */
  weights: HomeWeights | undefined
  onClose: () => void
  /** Save changes calls these in turn, each only when it has something that differs. */
  onSaveWeights: (change: WeightsChange) => Promise<unknown>
  onSaveSetup: (setup: EquipmentSetup) => Promise<unknown>
  sport: Sport | string
  scheme: Scheme
}

/** Home with a row for each kind of weight. The sheet keeps this height, so a tick moves no other. */
const TALLEST = 422

/** The kinds they changed here, each with what was saved when they began on it. */
interface WeightsEdit {
  draft: HomeWeights
  from: HomeWeights
}
/** The edit with the weights as they are now. Another phone may be saving a kind they left alone. */
function editWeights(edit: WeightsEdit | null, saved: HomeWeights, next: HomeWeights): WeightsEdit {
  const { draft, from } = { draft: { ...edit?.draft }, from: { ...edit?.from } }
  for (const kind of WEIGHT_KINDS) {
    if (!draft[kind] && sameWeights(saved[kind], next[kind])) continue
    draft[kind] = next[kind] ?? NO_WEIGHTS
    from[kind] ??= saved[kind] ?? NO_WEIGHTS
  }
  return { draft, from }
}

/**
 * Where the athlete trains and with what, and the weights they own. Each kind's rack is a page of
 * this sheet; nothing is saved before Save changes. It can be closed mid-save, since Convex holds a
 * save until the connection is back; opened again, it shows that save, or that it failed.
 */
export function TrainingEquipmentSheet({
  open,
  value,
  weights,
  onClose,
  onSaveWeights,
  onSaveSetup,
  sport,
  scheme,
}: TrainingEquipmentSheetProps) {
  const fontScale = Math.min(useFontScale(), MAX_FONT_SCALE.running)
  const [setupDraft, setSetupDraft] = useState<EquipmentSetup | null>(null)
  const [weightsEdit, setWeightsEdit] = useState<WeightsEdit | null>(null)
  // `setupFailed`: the weights went through, the place and its gear didn't
  const [step, setStep] = useState<'editing' | 'saving' | 'failed' | 'setupFailed'>('editing')
  const saving = step === 'saving'
  const stillSaving = useStillSaving(saving)

  const setup = setupDraft ?? value
  const owned = { ...weights, ...weightsEdit?.draft }
  const pages = useRackPages({
    value: owned,
    onChange: (next) => {
      setStep('editing')
      setWeightsEdit((edit) => editWeights(edit, weights ?? {}, next))
    },
    testID: 'profile-weights',
  })

  const kinds = WEIGHT_KINDS.filter((kind) => setup.mode === 'home' && setup.gear.includes(kind))
  const setupChanged =
    setup.mode !== value.mode ||
    setup.gear.length !== value.gear.length ||
    setup.gear.some((item) => !value.gear.includes(item))
  // Weights of a kind they no longer tick stay as they were saved
  const ticked = (all: HomeWeights | undefined): HomeWeights =>
    Object.fromEntries(kinds.map((kind) => [kind, all?.[kind]]))
  const weightsChange = changeSince([ticked(weightsEdit?.from)], ticked(weightsEdit?.draft))
  const changed = setupChanged || !!weightsChange

  const showing = useRef(open)
  showing.current = open
  const inFlight = useRef(false)
  // Another account's sheet is another component: this one's save has nobody left to tell
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const forget = () => {
    setSetupDraft(null)
    setWeightsEdit(null)
    setStep('editing')
  }
  const close = () => {
    if (!inFlight.current) forget()
    pages.reset()
    onClose()
  }

  const save = async () => {
    if (inFlight.current || !changed) return
    inFlight.current = true
    let areWeightsSaved = step === 'setupFailed'
    setStep('saving')
    try {
      if (weightsChange) {
        areWeightsSaved = false
        await onSaveWeights(weightsChange)
        areWeightsSaved = true
        setWeightsEdit(null)
      }
      // If this fails, only the setup still differs, and Save changes sends that again
      if (setupChanged) await onSaveSetup(setup)
      inFlight.current = false
      if (!mounted.current) return
      close()
    } catch {
      inFlight.current = false
      if (!mounted.current) return
      setStep(areWeightsSaved ? 'setupFailed' : 'failed')
      if (showing.current) return
      tellAthlete(
        notSavedTitle('Your equipment'),
        areWeightsSaved ? `Your weights are saved. ${TRY_FROM_PROFILE}` : TRY_FROM_PROFILE
      )
    }
  }

  const row = (kind: WeightKind) => {
    const words = weights ? ownedWords(owned[kind] ?? { fixed: [] }) : ''
    return (
      <RecordRow
        key={kind}
        label={KIND_NAMES[kind]}
        value={weights ? words || 'Add weights' : 'Loading…'}
        numericValue
        strongValue={!!words}
        onPress={() => pages.open(kind)}
        disabled={!weights || saving}
        testID={`profile-weights-${kind}`}
      />
    )
  }

  const { page } = pages
  return (
    <SystemSheet
      sport={sport}
      scheme={scheme}
      open={open}
      onOpenChange={(next) => {
        if (next) return
        // Escape and a tap outside leave a rack for this sheet's own page, like Back
        if (page) pages.back()
        else close()
      }}
      title="Training equipment"
      titleRef={pages.titleRef}
      snapPoints={[68]}
      fitContentUpTo={92}
      // A slide on the rack that drifts down must not throw the weights away
      dismissOnSnapToBottom={!page}
      testID="profile-equipment-sheet"
      headerAction={<TextAction label="Cancel" onPress={close} testID="profile-equipment-cancel" />}
      {...page?.sheet}
    >
      <ReplayExcludedSurface>
        {page?.content ?? (
          <StepIn key="equipment" from={pages.homeFrom}>
            <YStack gap="$4" minH={TALLEST * fontScale}>
              <YStack gap="$2">
                <TrainingEquipment
                  value={setup}
                  onChange={(next) => {
                    setStep('editing')
                    setSetupDraft(next)
                  }}
                  disabled={saving}
                  testID="profile-equipment"
                />
                {kinds.length > 0 ? (
                  // A row brings its own gutters, and its lines run the width of the text
                  <YStack mx={-SPACE[4]}>
                    {kinds.map((kind) => [
                      <Divider
                        key={`${kind}-line`}
                        sport={sport}
                        scheme={scheme}
                        inset={SPACE[4]}
                      />,
                      row(kind),
                    ])}
                  </YStack>
                ) : null}
              </YStack>
              {step === 'failed' || step === 'setupFailed' ? (
                <FeedbackError testID="profile-equipment-error">
                  {step === 'failed'
                    ? 'We couldn’t save your equipment. Try again.'
                    : 'Your weights are saved, but not your equipment. Try again.'}
                </FeedbackError>
              ) : stillSaving ? (
                <FeedbackError testID="profile-equipment-slow">{stillSaving}</FeedbackError>
              ) : null}
              <ActionButton
                label="Save changes"
                onPress={save}
                disabled={!changed}
                loading={saving}
                loadingLabel="Saving…"
                testID="profile-equipment-save"
              />
            </YStack>
            <WeightArtPreload scheme={scheme} />
          </StepIn>
        )}
      </ReplayExcludedSurface>
    </SystemSheet>
  )
}
