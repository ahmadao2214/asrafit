import { useState } from 'react'
import { Bug, Lightbulb, Star } from '@tamagui/lucide-icons'
import { selectionFeedback } from '../../lib/haptics'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { BugForm, type BugDraft } from './BugForm'
import { FeedbackChoices } from './FeedbackParts'
import { FeedbackSheetFrame } from './FeedbackSheetFrame'
import { IdeaForm, type IdeaDraft } from './IdeaForm'
import { RatingForm, type RatingDraft } from './RatingForm'
import type { FeedbackKind, FeedbackOrigin } from './opener'
import { useProgramFeedbackContext } from './useProgramFeedbackContext'
import { useSend } from './useSend'

const KINDS = [
  { value: 'bug', label: 'Bug', icon: Bug },
  { value: 'idea', label: 'Idea', icon: Lightbulb },
  { value: 'rating', label: 'Rating', icon: Star },
] as const

export interface SendFeedbackSheetProps {
  origin: FeedbackOrigin
  onClose: () => void
  /** Signed out. Only a bug report can be sent, without the account or the workout. */
  anonymous?: boolean
  sport?: Sport | string
  scheme?: Scheme
}

/**
 * Bug, Idea or Rating in one sheet. Render it only while it is open: what the
 * athlete typed lasts as they move between the three, and goes when it closes.
 */
export function SendFeedbackSheet({
  origin,
  onClose,
  anonymous = false,
  sport,
  scheme,
}: SendFeedbackSheetProps) {
  const source = origin.source ?? (origin.control === 'error' ? 'error_boundary' : 'screen')
  const [kind, setKind] = useState<FeedbackKind>((!anonymous && origin.kind) || 'bug')
  const [bug, setBug] = useState<BugDraft>({
    title: '',
    details: '',
    severity: source === 'error_boundary' ? 'blocking' : 'annoying',
  })
  const [idea, setIdea] = useState<IdeaDraft>({
    category: 'workouts_exercises',
    title: '',
    details: '',
  })
  const [rating, setRating] = useState<RatingDraft>({ stars: 0, note: '' })
  const sender = useSend(onClose, { sport, scheme })
  const context = useProgramFeedbackContext(origin.screen, !anonymous)

  return (
    <FeedbackSheetFrame
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      revealFocusedInput
      title={anonymous ? 'Report a bug' : 'Send feedback'}
      sport={sport}
      scheme={scheme}
      defaultSnapPoint={76}
      testID="feedback"
    >
      {anonymous ? null : (
        <FeedbackChoices
          label="What kind of feedback?"
          hideLabel
          options={KINDS}
          value={kind}
          onChange={(next) => {
            selectionFeedback()
            sender.clearError()
            setKind(next)
          }}
          layout="fill"
          disabled={sender.sending}
          testIDPrefix="feedback-kind"
        />
      )}
      {kind === 'bug' ? (
        <BugForm
          draft={bug}
          onChange={(next) => setBug((draft) => ({ ...draft, ...next }))}
          origin={origin}
          source={source}
          anonymous={anonymous}
          sender={sender}
        />
      ) : kind === 'idea' ? (
        <IdeaForm
          draft={idea}
          onChange={(next) => setIdea((draft) => ({ ...draft, ...next }))}
          context={context}
          source={source}
          sender={sender}
        />
      ) : (
        <RatingForm
          draft={rating}
          onChange={(next) => setRating((draft) => ({ ...draft, ...next }))}
          context={context}
          trigger="profile_manual"
          sender={sender}
        />
      )}
    </FeedbackSheetFrame>
  )
}
