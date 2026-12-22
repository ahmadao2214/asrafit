import { useEffect, useState } from 'react'
import { useColorScheme } from 'react-native'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { APP_NAME } from '../../lib/appName'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { ActionButton } from '../system'
import { FeedbackSheetFrame } from './FeedbackSheetFrame'
import { FeedbackChoices, FeedbackError, FeedbackField } from './FeedbackParts'
import { useSheetSession } from './useSheetSession'
import { useFeedbackToast } from './useFeedbackToast'
import { buildFeedbackContext, type FeedbackProgramContext } from '../../lib/feedbackContext'
import {
  FEATURE_CATEGORY_OPTIONS,
  FEEDBACK_DETAILS_MAX,
  FEEDBACK_TITLE_MAX,
  type FeatureCategory,
} from '../../lib/feedbackValidation'
import { feedbackErrorMessage } from '../../lib/feedbackErrors'
import { selectionFeedback } from '../../lib/haptics'
import { analytics } from '../../lib/analytics'

export interface FeatureRequestSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  screenRoute: string
  programContext?: FeedbackProgramContext
  onSubmitted?: () => void
  sport?: Sport | string
  scheme?: Scheme
}

/**
 * Categorized feature request submission sheet.
 * Submit-and-toast only (no Athlete history view).
 */
export function FeatureRequestSheet({
  open,
  onOpenChange,
  screenRoute,
  programContext,
  onSubmitted,
  sport,
  scheme,
}: FeatureRequestSheetProps) {
  const colorScheme = useColorScheme()
  const toast = useFeedbackToast({ sport, scheme })
  const submitFeatureRequest = useMutation(
    api.feedback?.submitFeatureRequest as typeof api.feedback.submitFeatureRequest
  )

  const [category, setCategory] = useState<FeatureCategory>('workouts_exercises')
  // Counts cleared drafts. It keys the fields, which on Android only take new text on mount
  const [draft, setDraft] = useState(0)
  const [title, setTitle] = useState('')
  const [details, setDetails] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const sheetSession = useSheetSession(open)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setCategory('workouts_exercises')
      setTitle('')
      setDetails('')
      setDraft((count) => count + 1)
      setError(null)
    }
  }, [open])

  const canSubmit = title.trim().length > 0 && details.trim().length > 0 && !isSubmitting

  const handleSubmit = async () => {
    const trimmedTitle = title.trim()
    const trimmedDetails = details.trim()
    if (!trimmedTitle || !trimmedDetails) {
      setError('Please add both a title and a few details.')
      return
    }

    const session = sheetSession.current
    const period = analytics.capturePeriod
    setIsSubmitting(true)
    setError(null)
    try {
      const context = buildFeedbackContext({
        screenRoute,
        colorScheme: colorScheme === 'dark' ? 'dark' : 'light',
        programContext,
      })

      await submitFeatureRequest({
        category,
        title: trimmedTitle,
        details: trimmedDetails,
        context,
      })

      if (period !== null && period === analytics.capturePeriod) {
        analytics.trackFeedbackSubmitted({
          kind: 'feature_request',
          category,
          source: 'profile',
        })
      }

      toast.show('Idea sent!', `Thanks for helping shape ${APP_NAME}.`)
      onSubmitted?.()
      // The athlete may have closed (and reopened) the sheet while this was sending.
      if (sheetSession.current === session) onOpenChange(false)
    } catch (err) {
      setError(feedbackErrorMessage(err, 'Could not send idea. Please try again.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <FeedbackSheetFrame
      open={open}
      revealFocusedInput
      onOpenChange={onOpenChange}
      title="Request a feature"
      subtitle="Share an idea that would make your training better."
      sport={sport}
      scheme={scheme}
      defaultSnapPoint={76}
      keyboardSnapPoint={92}
      testID="feature-request-sheet"
    >
      <FeedbackChoices
        label="Area"
        options={FEATURE_CATEGORY_OPTIONS}
        value={category}
        onChange={(next) => {
          selectionFeedback()
          setCategory(next)
        }}
        testIDPrefix="feature-category"
      />

      <FeedbackField
        androidUncontrolled
        key={`title-${draft}`}
        label="Idea title"
        placeholder="e.g. Rest timer audio chime"
        value={title}
        onChangeText={setTitle}
        maxLength={FEEDBACK_TITLE_MAX}
        testID="feature-title-input"
      />

      <FeedbackField
        androidUncontrolled
        key={`details-${draft}`}
        label="How would this help your training?"
        placeholder="Tell us when you'd use it and why it would help..."
        value={details}
        onChangeText={setDetails}
        maxLength={FEEDBACK_DETAILS_MAX}
        multiline
        countdownFrom={200}
        testID="feature-details-input"
      />

      {error ? <FeedbackError testID="feature-error">{error}</FeedbackError> : null}

      <ActionButton
        label="Send idea"
        loading={isSubmitting}
        loadingLabel="Sending..."
        disabled={!canSubmit}
        onPress={handleSubmit}
        testID="feature-submit-button"
      />
    </FeedbackSheetFrame>
  )
}
