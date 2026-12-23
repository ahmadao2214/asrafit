import { useEffect, useState } from 'react'
import { Pressable } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { Star } from '@tamagui/lucide-icons'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { useAppColorScheme } from '../../hooks/useAppearancePreference'
import { APP_NAME } from '../../lib/appName'
import type { Scheme, Sport } from '../../lib/sportTokens'
import {
  ActionButton,
  Body,
  MUTED_OPACITY,
  TextAction,
  hexWithAlpha,
  spaceActivates,
  useSystemRoles,
} from '../system'
import { FeedbackSheetFrame } from './FeedbackSheetFrame'
import { FeedbackError, FeedbackField } from './FeedbackParts'
import { useSheetSession } from './useSheetSession'
import { useFeedbackToast } from './useFeedbackToast'
import { buildFeedbackContext, type FeedbackProgramContext } from '../../lib/feedbackContext'
import { FEEDBACK_RATING_NOTE_MAX, type RatingTrigger } from '../../lib/feedbackValidation'
import { feedbackErrorMessage } from '../../lib/feedbackErrors'
import { selectionFeedback } from '../../lib/haptics'
import { analytics } from '../../lib/analytics'

export interface RatingFeedbackSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: RatingTrigger
  screenRoute: string
  programContext?: FeedbackProgramContext
  /** Called when the athlete closes an auto-triggered prompt without submitting. */
  onDismiss?: () => void
  onSubmitted?: () => void
  sport?: Sport | string
  scheme?: Scheme
}

const STAR_LABELS = ['Needs work', 'Rough', 'Okay', 'Really good', 'Love it'] as const

/**
 * Private 1-5 star in-app rating sheet.
 *
 * Strictly decoupled from Apple App Store / Google Play review prompts —
 * never branches to a store review dialog or store URL based on star score.
 */
export function RatingFeedbackSheet({
  open,
  onOpenChange,
  trigger,
  screenRoute,
  programContext,
  onDismiss,
  onSubmitted,
  sport,
  scheme,
}: RatingFeedbackSheetProps) {
  const colorScheme = useAppColorScheme()
  const toast = useFeedbackToast({ sport, scheme })
  const submitRating = useMutation(api.feedback?.submitRating as typeof api.feedback.submitRating)

  const [stars, setStars] = useState<number>(0)
  // Counts cleared drafts. It keys the fields, which on Android only take new text on mount
  const [draft, setDraft] = useState(0)
  const [note, setNote] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const sheetSession = useSheetSession(open)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setStars(0)
      setNote('')
      setDraft((count) => count + 1)
      setError(null)
    }
  }, [open])

  const handleOpenChange = (nextOpen: boolean) => {
    // Record the dismissal even mid-send: if that send then fails, the cooldown still holds.
    if (!nextOpen && open && trigger === 'post_workout_prompt') {
      onDismiss?.()
    }
    onOpenChange(nextOpen)
  }

  const handleSelectStar = (value: number) => {
    selectionFeedback()
    setStars(value)
    setError(null)
  }

  const handleSubmit = async () => {
    if (stars < 1 || stars > 5) {
      setError('Tap a star rating first.')
      return
    }

    const session = sheetSession.current
    const period = analytics.capturePeriod
    setIsSubmitting(true)
    setError(null)
    try {
      const context = buildFeedbackContext({
        screenRoute,
        colorScheme,
        programContext,
      })

      await submitRating({
        stars,
        note: note.trim() ? note.trim() : undefined,
        trigger,
        context,
      })

      if (period !== null && period === analytics.capturePeriod) {
        analytics.trackFeedbackSubmitted({
          kind: 'rating',
          stars,
          source: trigger,
        })
      }

      toast.show(
        'Thanks for the rating!',
        `Your private feedback goes straight to the ${APP_NAME} team.`
      )
      onSubmitted?.()
      // The athlete may have closed (and reopened) the sheet while this was sending.
      if (sheetSession.current === session) onOpenChange(false)
    } catch (err) {
      setError(feedbackErrorMessage(err, 'Could not send rating. Please try again.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <FeedbackSheetFrame
      open={open}
      revealFocusedInput
      onOpenChange={handleOpenChange}
      title={trigger === 'post_workout_prompt' ? `How’s ${APP_NAME} feeling?` : `Rate ${APP_NAME}`}
      subtitle={`Shared privately with the ${APP_NAME} team to help improve your training.`}
      sport={sport}
      scheme={scheme}
      defaultSnapPoint={62}
      keyboardSnapPoint={88}
      testID="rating-feedback-sheet"
    >
      <StarPicker stars={stars} onSelect={handleSelectStar} />

      <FeedbackField
        androidUncontrolled
        key={`note-${draft}`}
        label="Anything working well or getting in your way? (Optional)"
        placeholder="Quick thoughts for the team..."
        value={note}
        onChangeText={setNote}
        maxLength={FEEDBACK_RATING_NOTE_MAX}
        multiline
        countdownFrom={150}
        testID="rating-note-input"
      />

      {error ? <FeedbackError testID="rating-error">{error}</FeedbackError> : null}

      <YStack gap="$1">
        <ActionButton
          label="Send rating"
          loading={isSubmitting}
          loadingLabel="Sending..."
          disabled={isSubmitting || stars === 0}
          onPress={handleSubmit}
          testID="rating-submit-button"
        />
        {trigger === 'post_workout_prompt' ? (
          <TextAction
            label="Not now"
            disabled={isSubmitting}
            onPress={() => handleOpenChange(false)}
            testID="rating-dismiss-button"
          />
        ) : null}
      </YStack>
    </FeedbackSheetFrame>
  )
}

/**
 * Five stars. A chosen star is filled with the words colour (DESIGN.md keeps
 * `marker` to strokes and labels, never a fill this size); the rest are a
 * stroke in the words at 0.72. The word under them says the
 * rating, so it never rests on colour alone.
 */
function StarPicker({ stars, onSelect }: { stars: number; onSelect: (value: number) => void }) {
  const roles = useSystemRoles()
  const muted = hexWithAlpha(String(roles.words), MUTED_OPACITY)

  return (
    <YStack items="center" gap="$2" py="$1">
      <XStack gap="$1" items="center" justify="center" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((value) => {
          const filled = value <= stars
          return (
            <Pressable
              key={value}
              testID={`rating-star-${value}`}
              role="radio"
              accessibilityRole="radio"
              accessibilityLabel={`${value} ${value === 1 ? 'star' : 'stars'}`}
              accessibilityState={{ selected: value === stars, checked: value === stars }}
              aria-checked={value === stars}
              onPress={() => onSelect(value)}
              {...spaceActivates(() => onSelect(value))}
              style={({ pressed }) => ({
                minWidth: 52,
                minHeight: 52,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.82 : 1,
              })}
            >
              <Star
                size={36}
                strokeWidth={filled ? 2 : 1.5}
                color={filled ? roles.words : muted}
                fill={filled ? String(roles.words) : 'transparent'}
              />
            </Pressable>
          )
        })}
      </XStack>
      <Body
        testID="rating-star-label"
        fontWeight={stars > 0 ? '600' : '400'}
        opacity={stars > 0 ? 1 : MUTED_OPACITY}
      >
        {stars > 0 ? STAR_LABELS[stars - 1] : 'Tap a star to rate'}
      </Body>
    </YStack>
  )
}
