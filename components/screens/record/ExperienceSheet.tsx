import React, { useState } from 'react'
import { YStack } from 'tamagui'
import { experienceChangePreview } from '../../../lib/experienceChange'
import { YEARS_CHOICES, type YearsChoice } from '../../../lib/firstRun'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { FeedbackChoices, FeedbackError } from '../../feedback/FeedbackParts'
import {
  ActionButton,
  Body,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
} from '../../system'

export interface ExperienceSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  /** The saved answer and the plan's level, as the sheet opened. */
  saved: YearsChoice
  level: string
  /** The pick of a save that is in flight or failed, for a sheet opened again. */
  submitted?: YearsChoice
  onSave: (choice: YearsChoice) => void
  saving?: boolean
  error?: string | null
  testID?: string
}

function ExperienceEditor({
  saved,
  level,
  submitted,
  onSave,
  saving = false,
  error,
  testID,
}: Pick<ExperienceSheetProps, 'saved' | 'level' | 'submitted' | 'onSave' | 'saving' | 'error'> & {
  testID: string
}) {
  const [choice, setChoice] = useState(submitted ?? saved)
  const preview = choice === saved ? null : experienceChangePreview(level, choice)
  return (
    <>
      <FeedbackChoices
        label="Training experience"
        hideLabel
        options={YEARS_CHOICES}
        value={choice}
        onChange={setChoice}
        disabled={saving}
        testIDPrefix={testID}
      />
      {/* Always mounted, so a screen reader hears the change when a pick fills it */}
      <YStack
        gap="$1"
        accessibilityLiveRegion="polite"
        aria-live="polite"
        testID={`${testID}-preview`}
      >
        {preview ? (
          <>
            <Body fontWeight="600">{preview.change}</Body>
            <Supporting>{preview.keeps}</Supporting>
          </>
        ) : (
          <Supporting>Your answer sets your skill level and the workouts in your plan.</Supporting>
        )}
      </YStack>
      {error ? <FeedbackError testID={`${testID}-error`}>{error}</FeedbackError> : null}
      <ActionButton
        label={preview?.action ?? 'Save'}
        onPress={preview && !saving ? () => onSave(choice) : undefined}
        disabled={!preview}
        loading={saving}
        loadingLabel="Saving…"
        testID={`${testID}-save`}
      />
    </>
  )
}

/** Profile's Experience row (#385): the First Run's choices, and what a new one changes. */
export function ExperienceSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  testID = 'experience-sheet',
  ...editor
}: ExperienceSheetProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SystemSheet
        open={open}
        onOpenChange={onOpenChange}
        sport={sport}
        scheme={scheme}
        title="Experience"
        testID={testID}
        headerAction={
          <TextAction
            label="Close"
            onPress={() => onOpenChange(false)}
            testID={`${testID}-close`}
          />
        }
      >
        <ExperienceEditor {...editor} testID={testID} />
      </SystemSheet>
    </SystemThemeProvider>
  )
}
