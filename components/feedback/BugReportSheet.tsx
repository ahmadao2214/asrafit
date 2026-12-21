import { useContext, useEffect, useState } from 'react'
import { YStack } from 'tamagui'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { BUG_CONTROLS, BUG_SCREENS, type BugControl, type BugScreen } from '../../lib/bugScreens'
import type { WorkoutReportContext } from '../../lib/feedbackReportContext'
import { BugReporter } from './BugAction'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { ActionButton, Caption, Supporting, TextAction } from '../system'
import { FeedbackSheetFrame } from './FeedbackSheetFrame'
import { FeedbackChoices, FeedbackError, FeedbackField } from './FeedbackParts'
import { useSheetSession } from './useSheetSession'
import { useFeedbackToast } from './useFeedbackToast'
import { bugContext, createAnonymousBugSender } from '../../lib/feedbackContext'
import {
  BUG_SEVERITY_OPTIONS,
  FEEDBACK_DETAILS_MAX,
  FEEDBACK_TITLE_MAX,
  type BugSeverity,
  type BugSource,
} from '../../lib/feedbackValidation'
import { feedbackErrorMessage } from '../../lib/feedbackErrors'
import { selectionFeedback } from '../../lib/haptics'
import { analytics } from '../../lib/analytics'

export type BugWorkoutContextProp = WorkoutReportContext

const subjects = (Object.keys(BUG_SCREENS) as BugScreen[]).map((value) => ({
  value,
  label: BUG_SCREENS[value],
}))

const DEFAULT_CONTROL: Record<BugSource, BugControl> = {
  profile: 'profile',
  workout_execute: 'exercise',
  workout_detail: 'workout',
  screen: 'screen',
  error_boundary: 'error',
}

export interface BugReportSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  source: BugSource
  screenRoute: BugScreen
  control?: BugControl
  anonymous?: boolean
  workoutContext?: BugWorkoutContextProp
  onSubmitted?: () => void
  sport?: Sport | string
  scheme?: Scheme
}

/**
 * Preview the same fixed fields we send. Signed-out reports never include workout context.
 */
export function BugReportSheet({
  open,
  onOpenChange,
  source,
  screenRoute,
  control = DEFAULT_CONTROL[source],
  anonymous = false,
  workoutContext,
  onSubmitted,
  sport,
  scheme,
}: BugReportSheetProps) {
  const reporter = useContext(BugReporter)
  const [initialSubject] = useState(reporter?.previous ?? 'profile')
  const [subject, setSubject] = useState<BugScreen>(initialSubject)
  const [choosing, setChoosing] = useState(false)
  const [postAnonymousBug] = useState(createAnonymousBugSender)
  const context = bugContext(screenRoute)
  const isProfile = source === 'profile' && !anonymous
  const { workoutName, exerciseName, setNumber } = workoutContext ?? {}
  const workout =
    !anonymous && (workoutName || exerciseName)
      ? {
          ...(workoutName ? { workoutName: workoutName.slice(0, 120) } : {}),
          ...(exerciseName ? { exerciseName: exerciseName.slice(0, 120) } : {}),
          ...(setNumber && setNumber > 0 && setNumber <= 100 && Number.isInteger(setNumber)
            ? { setNumber }
            : {}),
        }
      : undefined
  const toast = useFeedbackToast({ sport, scheme })
  const submitBugReport = useMutation(
    api.feedback?.submitBugReport as typeof api.feedback.submitBugReport
  )

  // Counts cleared drafts. It keys the fields, which on Android only take new text on mount
  const [draft, setDraft] = useState(0)
  const [title, setTitle] = useState('')
  const [details, setDetails] = useState('')
  const [severity, setSeverity] = useState<BugSeverity>('annoying')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const sheetSession = useSheetSession(open)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setIsSubmitting(false)
      setSubject(initialSubject)
      setChoosing(false)
      setTitle('')
      setDetails('')
      setDraft((count) => count + 1)
      setSeverity(source === 'error_boundary' ? 'blocking' : 'annoying')
      setError(null)
    }
  }, [open, source, initialSubject])

  const canSubmit = title.trim().length > 0 && details.trim().length > 0 && !isSubmitting

  const handleSubmit = async () => {
    if (isSubmitting) return
    const trimmedTitle = title.trim()
    const trimmedDetails = details.trim()
    if (!trimmedTitle || !trimmedDetails) {
      setError('Please add both a short summary and what happened.')
      return
    }

    const session = sheetSession.current
    const period = analytics.capturePeriod
    setIsSubmitting(true)
    setError(null)
    try {
      const text = { title: trimmedTitle, details: trimmedDetails, severity }
      if (anonymous) {
        await postAnonymousBug(text, context, control)
      } else {
        await submitBugReport({
          ...text,
          source,
          control,
          context,
          ...(isProfile ? { subjectScreen: subject } : {}),
          ...(workout ? { workoutContext: workout } : {}),
        })
      }

      // Only the kind, severity and source: never the text, screen or workout.
      if (period !== null && period === analytics.capturePeriod) {
        analytics.trackFeedbackSubmitted({ kind: 'bug_report', severity, source })
      }

      toast.show('Bug report sent', 'Thanks for helping us catch this.')
      onSubmitted?.()
      // The athlete may have closed (and reopened) the sheet while this was sending.
      if (sheetSession.current === session) onOpenChange(false)
    } catch (err) {
      if (sheetSession.current === session)
        setError(feedbackErrorMessage(err, 'Could not send your report. Try again.'))
    } finally {
      if (sheetSession.current === session) setIsSubmitting(false)
    }
  }

  const severityHint = BUG_SEVERITY_OPTIONS.find((o) => o.value === severity)?.hint

  return (
    <FeedbackSheetFrame
      open={open}
      revealFocusedInput
      onOpenChange={onOpenChange}
      title="Report a bug"
      subtitle="Text only. Leave out names, email addresses, sign-in codes and health information."
      sport={sport}
      scheme={scheme}
      defaultSnapPoint={76}
      keyboardSnapPoint={92}
      testID="bug-report-sheet"
    >
      <YStack gap="$1" testID="bug-preview">
        <Supporting opacity={1} fontWeight="600">
          Included with your report
        </Supporting>
        {/* From Profile the chosen screen is sent too, so it belongs in this list. */}
        {isProfile ? (
          choosing ? (
            <FeedbackChoices
              label="Which screen is this about?"
              options={subjects}
              value={subject}
              onChange={(value) => {
                setSubject(value)
                setChoosing(false)
              }}
              testIDPrefix="bug-subject"
            />
          ) : (
            <TextAction
              label={`About ${BUG_SCREENS[subject]} · Change`}
              testID="bug-change-subject"
              onPress={() => setChoosing(true)}
            />
          )
        ) : null}
        <Supporting>{`${BUG_SCREENS[context.screenRoute]} · ${BUG_CONTROLS[control]}`}</Supporting>
        {workout?.workoutName ? <Supporting>{workout.workoutName}</Supporting> : null}
        {workout?.exerciseName ? (
          <Supporting testID="bug-linked-exercise">{workout.exerciseName}</Supporting>
        ) : null}
        {workout?.setNumber ? <Supporting>{`Set ${workout.setNumber}`}</Supporting> : null}
        <Caption>{`App ${context.appVersion} · ${context.platform}`}</Caption>
        {!anonymous ? <Caption>Linked to your account</Caption> : null}
      </YStack>

      <FeedbackField
        androidUncontrolled
        key={`title-${draft}`}
        label="Short summary"
        value={title}
        inputProps={{ editable: !isSubmitting }}
        onChangeText={setTitle}
        maxLength={FEEDBACK_TITLE_MAX}
        testID="bug-title-input"
      />

      <FeedbackField
        androidUncontrolled
        key={`details-${draft}`}
        label="What happened?"
        placeholder="What were you doing, and what did you expect to see?"
        value={details}
        inputProps={{ editable: !isSubmitting }}
        onChangeText={setDetails}
        maxLength={FEEDBACK_DETAILS_MAX}
        multiline
        countdownFrom={200}
        testID="bug-details-input"
      />

      <YStack gap="$2">
        <FeedbackChoices
          label="How much did it get in the way?"
          options={BUG_SEVERITY_OPTIONS}
          value={severity}
          onChange={(next) => {
            selectionFeedback()
            setSeverity(next)
          }}
          layout="fill"
          testIDPrefix="bug-severity"
        />
        {severityHint ? <Supporting testID="bug-severity-hint">{severityHint}</Supporting> : null}
      </YStack>

      {error ? <FeedbackError testID="bug-error">{error}</FeedbackError> : null}

      <ActionButton
        label="Send bug report"
        loading={isSubmitting}
        loadingLabel="Sending..."
        disabled={!canSubmit}
        onPress={handleSubmit}
        testID="bug-submit-button"
      />
    </FeedbackSheetFrame>
  )
}
