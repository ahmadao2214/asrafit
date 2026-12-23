import React, { useState } from 'react'
import { GENDER_CHOICES, GENDER_REASON, type Gender, type GenderAnswer } from '../../../lib/gender'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { FeedbackChoices, FeedbackError } from '../../feedback/FeedbackParts'
import {
  ActionButton,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
} from '../../system'

export interface GenderSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  /** The saved value; null when the athlete hasn't added one. */
  saved: Gender | null
  /** The answer of a save that is in flight or failed, for a sheet opened again. */
  submitted?: GenderAnswer
  onSave: (answer: GenderAnswer) => void
  saving?: boolean
  error?: string | null
  testID?: string
}

function GenderEditor({
  saved,
  submitted,
  onSave,
  saving = false,
  error,
  testID,
}: Pick<GenderSheetProps, 'saved' | 'submitted' | 'onSave' | 'saving' | 'error'> & {
  testID: string
}) {
  // Nothing is preselected for an athlete with no value: the app doesn't
  // record a decline, so it can't show one as already chosen.
  const [answer, setAnswer] = useState<GenderAnswer | undefined>(submitted ?? saved ?? undefined)
  const changed = answer !== undefined && answer !== saved
  return (
    <>
      <Supporting>{GENDER_REASON}</Supporting>
      <FeedbackChoices
        label="Gender"
        hideLabel
        options={GENDER_CHOICES}
        value={answer}
        onChange={setAnswer}
        disabled={saving}
        testIDPrefix={testID}
      />
      {error ? <FeedbackError testID={`${testID}-error`}>{error}</FeedbackError> : null}
      <ActionButton
        label="Save"
        onPress={changed && !saving ? () => onSave(answer) : undefined}
        disabled={!changed}
        loading={saving}
        loadingLabel="Saving…"
        testID={`${testID}-save`}
      />
    </>
  )
}

/** Profile's optional gender: set it, change it, or clear it with "Prefer not to say". */
export function GenderSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  testID = 'gender-sheet',
  ...editor
}: GenderSheetProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SystemSheet
        open={open}
        onOpenChange={onOpenChange}
        sport={sport}
        scheme={scheme}
        title="Gender"
        testID={testID}
        headerAction={
          <TextAction
            label="Close"
            onPress={() => onOpenChange(false)}
            testID={`${testID}-close`}
          />
        }
      >
        <GenderEditor {...editor} testID={testID} />
      </SystemSheet>
    </SystemThemeProvider>
  )
}
