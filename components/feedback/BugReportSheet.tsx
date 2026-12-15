import { useEffect, useState } from 'react'
import { useColorScheme } from 'react-native'
import { YStack } from 'tamagui'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { ActionButton, Caption, Supporting, SurfaceCard, useSystemRoles } from '../system'
import { FeedbackSheetFrame } from './FeedbackSheetFrame'
import { FeedbackChoices, FeedbackError, FeedbackField } from './FeedbackParts'
import { useSheetSession } from './useSheetSession'
import { useFeedbackToast } from './useFeedbackToast'
import { buildFeedbackContext, type FeedbackProgramContext } from '../../lib/feedbackContext'
import {
  BUG_SEVERITY_OPTIONS,
  FEEDBACK_DETAILS_MAX,
  FEEDBACK_TITLE_MAX,
  type BugSeverity,
  type BugSource,
} from '../../lib/feedbackValidation'
import { selectionFeedback } from '../../lib/haptics'
import { analytics } from '../../lib/analytics'

export interface BugWorkoutContextProp {
  gppSessionId?: Id<'gpp_workout_sessions'>
  templateId?: Id<'program_templates'>
  exerciseId?: Id<'exercises'>
  exerciseName?: string
}

export interface BugReportSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  source: BugSource
  screenRoute: string
  programContext?: FeedbackProgramContext
  workoutContext?: BugWorkoutContextProp
  /** Sanitized error class/code from FlowErrorBoundary (never raw exception text). */
  errorCode?: string
  onSubmitted?: () => void
  sport?: Sport | string
  scheme?: Scheme
}

/**
 * Structured bug report sheet with zero-PII technical context capture.
 * Submit-and-toast only (no Athlete history view).
 */
export function BugReportSheet({
  open,
  onOpenChange,
  source,
  screenRoute,
  programContext,
  workoutContext,
  errorCode,
  onSubmitted,
  sport,
  scheme,
}: BugReportSheetProps) {
  const colorScheme = useColorScheme()
  const toast = useFeedbackToast()
  const submitBugReport = useMutation(
    api.feedback?.submitBugReport as typeof api.feedback.submitBugReport
  )

  const [title, setTitle] = useState('')
  const [details, setDetails] = useState('')
  const [severity, setSeverity] = useState<BugSeverity>('annoying')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const sheetSession = useSheetSession(open)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setTitle('')
      setDetails('')
      setSeverity(source === 'error_boundary' ? 'blocking' : 'annoying')
      setError(null)
    }
  }, [open, source])

  const canSubmit = title.trim().length > 0 && details.trim().length > 0 && !isSubmitting

  const handleSubmit = async () => {
    const trimmedTitle = title.trim()
    const trimmedDetails = details.trim()
    if (!trimmedTitle || !trimmedDetails) {
      setError('Please add both a short summary and what happened.')
      return
    }

    const session = sheetSession.current
    setIsSubmitting(true)
    setError(null)
    try {
      const context = buildFeedbackContext({
        screenRoute,
        colorScheme: colorScheme === 'dark' ? 'dark' : 'light',
        programContext,
      })

      const posthogSessionId = analytics.getSessionId?.()

      await submitBugReport({
        title: trimmedTitle,
        details: trimmedDetails,
        severity,
        source,
        context,
        ...(workoutContext ? { workoutContext } : {}),
        ...(errorCode ? { errorCode: errorCode.slice(0, 64) } : {}),
        ...(posthogSessionId ? { posthogSessionId } : {}),
      })

      analytics.trackFeedbackSubmitted?.({
        kind: 'bug_report',
        severity,
        source,
      })

      toast.show('Bug report sent', 'Thanks for helping us catch this.')
      onSubmitted?.()
      // The athlete may have closed (and reopened) the sheet while this was sending.
      if (sheetSession.current === session) onOpenChange(false)
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Could not send bug report. Please try again.'
      setError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const severityHint = BUG_SEVERITY_OPTIONS.find((o) => o.value === severity)?.hint

  return (
    <FeedbackSheetFrame
      open={open}
      onOpenChange={onOpenChange}
      title="Report a bug"
      subtitle="Tell us what went wrong so we can fix it fast."
      sport={sport}
      scheme={scheme}
      defaultSnapPoint={76}
      keyboardSnapPoint={92}
      testID="bug-report-sheet"
    >
      {workoutContext?.exerciseName ? (
        <BugLinkedExercise name={workoutContext.exerciseName} />
      ) : null}

      <FeedbackField
        label="Short summary"
        placeholder="e.g. Sets look way too high on Goblet Squat"
        value={title}
        onChangeText={setTitle}
        maxLength={FEEDBACK_TITLE_MAX}
        testID="bug-title-input"
      />

      <FeedbackField
        label="What happened?"
        placeholder="What were you doing, and what did you expect to see?"
        value={details}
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

      <Caption>Includes app version, device type, and current screen (no personal files).</Caption>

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

/** The exercise the report is about, as a quiet fact above the form. */
function BugLinkedExercise({ name }: { name: string }) {
  // Inside the frame's SystemThemeProvider, so this is the sheet's sport and scheme
  const roles = useSystemRoles()
  return (
    <SurfaceCard sport={roles.sport} scheme={roles.scheme} testID="bug-linked">
      <Supporting opacity={1} fontWeight="600" testID="bug-linked-exercise">
        {`Linked to: ${name}`}
      </Supporting>
    </SurfaceCard>
  )
}
