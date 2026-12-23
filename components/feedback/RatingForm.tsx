import { Pressable } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { Star } from '@tamagui/lucide-icons'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { APP_NAME } from '../../lib/appName'
import type { FeedbackContext } from '../../lib/feedbackContext'
import { FEEDBACK_RATING_NOTE_MAX, type RatingTrigger } from '../../lib/feedbackValidation'
import { selectionFeedback } from '../../lib/haptics'
import {
  ActionButton,
  Body,
  MUTED_OPACITY,
  hexWithAlpha,
  spaceActivates,
  useSystemRoles,
} from '../system'
import { FeedbackError, FeedbackField } from './FeedbackParts'
import type { FeedbackSender } from './useSend'

const STAR_LABELS = ['Needs work', 'Rough', 'Okay', 'Really good', 'Love it'] as const

export interface RatingDraft {
  /** 0 until a star is tapped. */
  stars: number
  note: string
}

/**
 * A private rating of 1 to 5 stars. It never opens a store review, whatever
 * the stars: Apple and Google don't allow asking only happy people.
 */
export function RatingForm({
  draft,
  onChange,
  context,
  trigger,
  sender,
}: {
  draft: RatingDraft
  onChange: (next: Partial<RatingDraft>) => void
  context: FeedbackContext
  trigger: RatingTrigger
  sender: FeedbackSender
}) {
  const submitRating = useMutation(api.feedback.submitRating)
  const { stars } = draft
  const note = draft.note.trim()

  return (
    <>
      <StarPicker
        stars={stars}
        disabled={sender.sending}
        onSelect={(value) => {
          selectionFeedback()
          onChange({ stars: value })
        }}
      />
      <FeedbackField
        androidUncontrolled
        hideLabel
        label="Note (optional)"
        placeholder="Quick thoughts for the team..."
        value={draft.note}
        inputProps={{ editable: !sender.sending }}
        onChangeText={(next) => onChange({ note: next })}
        maxLength={FEEDBACK_RATING_NOTE_MAX}
        multiline
        countdownFrom={150}
        testID="rating-note-input"
      />
      {sender.error ? <FeedbackError testID="rating-error">{sender.error}</FeedbackError> : null}
      <ActionButton
        label="Send rating"
        loading={sender.sending}
        loadingLabel="Sending…"
        disabled={stars === 0 || sender.sending}
        onPress={() =>
          void sender.send({
            submit: () => submitRating({ stars, note: note || undefined, trigger, context }),
            track: { kind: 'rating', stars, source: trigger },
            thanks: [
              'Thanks for the rating!',
              `Your private feedback goes straight to the ${APP_NAME} team.`,
            ],
            failed: 'Could not send rating. Please try again.',
          })
        }
        testID="rating-submit-button"
      />
    </>
  )
}

/**
 * Five stars. A chosen star is filled with the words colour (DESIGN.md keeps
 * `marker` to strokes and labels, never a fill this size); the rest are a
 * stroke in the words at 0.72. The word under them says the
 * rating, so it never rests on colour alone.
 */
function StarPicker({
  stars,
  onSelect,
  disabled,
}: {
  stars: number
  onSelect: (value: number) => void
  disabled: boolean
}) {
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
              accessibilityState={{ selected: value === stars, checked: value === stars, disabled }}
              aria-checked={value === stars}
              aria-disabled={disabled || undefined}
              disabled={disabled}
              onPress={() => onSelect(value)}
              {...spaceActivates(disabled ? undefined : () => onSelect(value))}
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
