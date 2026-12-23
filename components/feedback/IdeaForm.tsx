import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { APP_NAME } from '../../lib/appName'
import type { FeedbackContext } from '../../lib/feedbackContext'
import {
  FEATURE_CATEGORY_OPTIONS,
  FEEDBACK_DETAILS_MAX,
  FEEDBACK_TITLE_MAX,
  type BugSource,
  type FeatureCategory,
} from '../../lib/feedbackValidation'
import { selectionFeedback } from '../../lib/haptics'
import { ActionButton } from '../system'
import { FeedbackChoices, FeedbackError, FeedbackField } from './FeedbackParts'
import type { FeedbackSender } from './useSend'

export interface IdeaDraft {
  category: FeatureCategory
  title: string
  details: string
}

export function IdeaForm({
  draft,
  onChange,
  context,
  source,
  sender,
}: {
  draft: IdeaDraft
  onChange: (next: Partial<IdeaDraft>) => void
  context: FeedbackContext
  source: BugSource
  sender: FeedbackSender
}) {
  const submitFeatureRequest = useMutation(api.feedback.submitFeatureRequest)
  const title = draft.title.trim()
  const details = draft.details.trim()

  return (
    <>
      <FeedbackChoices
        label="Area"
        options={FEATURE_CATEGORY_OPTIONS}
        value={draft.category}
        onChange={(category) => {
          selectionFeedback()
          onChange({ category })
        }}
        testIDPrefix="feature-category"
        disabled={sender.sending}
      />
      <FeedbackField
        androidUncontrolled
        label="Idea title"
        placeholder="e.g. Rest timer audio chime"
        value={draft.title}
        inputProps={{ editable: !sender.sending }}
        onChangeText={(next) => onChange({ title: next })}
        maxLength={FEEDBACK_TITLE_MAX}
        testID="feature-title-input"
      />
      <FeedbackField
        androidUncontrolled
        label="How would this help your training?"
        placeholder="Tell us when you'd use it and why it would help..."
        value={draft.details}
        inputProps={{ editable: !sender.sending }}
        onChangeText={(next) => onChange({ details: next })}
        maxLength={FEEDBACK_DETAILS_MAX}
        multiline
        countdownFrom={200}
        testID="feature-details-input"
      />
      {sender.error ? <FeedbackError testID="feature-error">{sender.error}</FeedbackError> : null}
      <ActionButton
        label="Send idea"
        loading={sender.sending}
        loadingLabel="Sending…"
        disabled={!title || !details || sender.sending}
        onPress={() =>
          void sender.send({
            submit: () =>
              submitFeatureRequest({ category: draft.category, title, details, context }),
            track: { kind: 'feature_request', category: draft.category, source },
            thanks: ['Idea sent!', `Thanks for helping shape ${APP_NAME}.`],
            failed: 'Could not send idea. Please try again.',
          })
        }
        testID="feature-submit-button"
      />
    </>
  )
}
