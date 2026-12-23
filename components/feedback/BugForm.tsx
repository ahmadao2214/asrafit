import { useState } from 'react'
import { YStack } from 'tamagui'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { bugContext, createAnonymousBugSender } from '../../lib/feedbackContext'
import { bugReportNote, sentWorkout } from '../../lib/feedbackReportContext'
import {
  BUG_SEVERITY_OPTIONS,
  FEEDBACK_DETAILS_MAX,
  FEEDBACK_TITLE_MAX,
  type BugSeverity,
  type BugSource,
} from '../../lib/feedbackValidation'
import { selectionFeedback } from '../../lib/haptics'
import { ActionButton, Caption } from '../system'
import { FeedbackChoices, FeedbackError, FeedbackField } from './FeedbackParts'
import type { FeedbackOrigin } from './opener'
import type { FeedbackSender } from './useSend'

export interface BugDraft {
  title: string
  details: string
  severity: BugSeverity
}

export function BugForm({
  draft,
  onChange,
  origin,
  source,
  anonymous,
  sender,
}: {
  draft: BugDraft
  onChange: (next: Partial<BugDraft>) => void
  origin: FeedbackOrigin
  source: BugSource
  /** Signed out: the report carries no account and no workout. */
  anonymous: boolean
  sender: FeedbackSender
}) {
  const [postAnonymousBug] = useState(createAnonymousBugSender)
  const submitBugReport = useMutation(api.feedback.submitBugReport)
  const workout = anonymous ? undefined : sentWorkout(origin.workout)
  const text = { ...draft, title: draft.title.trim(), details: draft.details.trim() }

  const submit = () => {
    const context = bugContext(origin.screen)
    return anonymous
      ? postAnonymousBug(text, context, origin.control)
      : submitBugReport({
          ...text,
          source,
          control: origin.control,
          context,
          ...(workout ? { workoutContext: workout } : {}),
        })
  }

  return (
    <>
      <FeedbackField
        androidUncontrolled
        label="Short summary"
        value={draft.title}
        inputProps={{ editable: !sender.sending }}
        onChangeText={(title) => onChange({ title })}
        maxLength={FEEDBACK_TITLE_MAX}
        testID="bug-title-input"
      />
      <FeedbackField
        androidUncontrolled
        label="What happened?"
        placeholder="What were you doing, and what did you expect to see?"
        value={draft.details}
        inputProps={{ editable: !sender.sending }}
        onChangeText={(details) => onChange({ details })}
        maxLength={FEEDBACK_DETAILS_MAX}
        multiline
        countdownFrom={200}
        testID="bug-details-input"
      />
      <FeedbackChoices
        label="How much did it get in the way?"
        options={BUG_SEVERITY_OPTIONS}
        value={draft.severity}
        onChange={(severity) => {
          selectionFeedback()
          onChange({ severity })
        }}
        layout="fill"
        testIDPrefix="bug-severity"
        disabled={sender.sending}
      />
      <YStack gap="$3">
        <Caption testID="bug-note">{bugReportNote(workout, anonymous)}</Caption>
        {sender.error ? <FeedbackError testID="bug-error">{sender.error}</FeedbackError> : null}
        <ActionButton
          label="Send bug report"
          loading={sender.sending}
          loadingLabel="Sending…"
          disabled={!text.title || !text.details || sender.sending}
          onPress={() =>
            void sender.send({
              submit,
              track: { kind: 'bug_report', severity: draft.severity, source },
              thanks: ['Bug report sent', 'Thanks for helping us catch this.'],
              failed: 'Could not send your report. Try again.',
            })
          }
          testID="bug-submit-button"
        />
      </YStack>
    </>
  )
}
