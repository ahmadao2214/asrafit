import { useState } from 'react'
import { APP_NAME } from '../../lib/appName'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { TextAction } from '../system'
import { FeedbackSheetFrame } from './FeedbackSheetFrame'
import { RatingForm, type RatingDraft } from './RatingForm'
import { useProgramFeedbackContext } from './useProgramFeedbackContext'
import { useSend } from './useSend'

/** The rating the app asks for by itself on Today. Render it only while it is open. */
export function RatingPromptSheet({
  onDismiss,
  onSent,
  sport,
  scheme,
}: {
  /** Closed without a rating, or while one is still sending: if that send fails, the wait before asking again still holds. */
  onDismiss: () => void
  onSent: () => void
  sport?: Sport | string
  scheme?: Scheme
}) {
  const [rating, setRating] = useState<RatingDraft>({ stars: 0, note: '' })
  const sender = useSend(onSent, { sport, scheme })
  const context = useProgramFeedbackContext('today')

  return (
    <FeedbackSheetFrame
      open
      onOpenChange={(open) => {
        if (!open) onDismiss()
      }}
      revealFocusedInput
      title={`How’s ${APP_NAME} feeling?`}
      sport={sport}
      scheme={scheme}
      defaultSnapPoint={62}
      keyboardSnapPoint={88}
      testID="rating-prompt"
    >
      <RatingForm
        draft={rating}
        onChange={(next) => setRating((draft) => ({ ...draft, ...next }))}
        context={context}
        trigger="post_workout_prompt"
        sender={sender}
      />
      <TextAction
        label="Not now"
        disabled={sender.sending}
        onPress={onDismiss}
        testID="rating-dismiss-button"
      />
    </FeedbackSheetFrame>
  )
}
