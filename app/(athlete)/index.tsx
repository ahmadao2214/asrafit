import { useTodayLaunch } from '../../components/launch/LaunchContext'
import { BugAction } from '../../components/feedback/BugAction'
import { useQuery } from 'convex/react'
import { api } from 'convex/_generated/api'
import { useIsFocused, useRouter } from 'expo-router'
import { YStack } from 'tamagui'
import { LoadingScreen } from '../../components/loading'
import { useAppTour } from '../../components/tour/targets'
import { RatingFeedbackSheet } from '../../components/feedback'
import { SignOutButton } from '../../components/SignOutButton'
import { ActionButton, Body, SystemThemeProvider, useSystemRoles } from '../../components/system'
import { TodayPausedScreen, TodayScreen } from '../../components/screens/training'
import { useAuth } from '../../hooks/useAuth'
import { useFeedbackPrompts } from '../../hooks/useFeedbackPrompts'
import { useSportScheme } from '../../hooks/useSportScheme'
import { useTodayScreen, type TodayScreenModel } from '../../hooks/useTodayScreen'
import { DEFAULT_SPORT, resolveSportSlug, type Scheme } from '../../lib/sportTokens'
import type { Phase } from '../../types'

/** Loading and signed-out states, on the instrument ground. */
function TodayStatus({ signedOut }: { signedOut: boolean }) {
  const roles = useSystemRoles()
  const router = useRouter()
  if (!signedOut) {
    return (
      <LoadingScreen scheme={roles.scheme} message="Loading your program…" testID="today-status" />
    )
  }
  return (
    <YStack
      flex={1}
      bg={roles.instrumentBackground}
      items="center"
      justify="center"
      gap="$4"
      px="$4"
      testID="today-status"
    >
      <Body>Your account didn’t load.</Body>
      {/* The root finds the account again, or opens the First Run for someone signed out */}
      <ActionButton
        label="Try again"
        onPress={() => router.replace('/')}
        testID="today-status-retry"
      />
      <SignOutButton />
      <BugAction />
    </YStack>
  )
}

/**
 * The private rating sheet (2nd completed workout) and the native store review
 * (5th workout or 1st check-in, native builds with EXPO_PUBLIC_ENABLE_STORE_REVIEW),
 * as Today had them before the redesign. They wait while Today is out of focus,
 * a check-in is due, or a session is under way, and while any of those queries
 * is still loading, so a paused session that arrives late is never covered.
 * The queries are the ones useTodayScreen makes, so Convex shares them.
 */
function TodayFeedbackPrompts({ scheme }: { scheme: Scheme }) {
  const { user } = useAuth()
  const isFocused = useIsFocused()
  const tour = useAppTour()
  const deferFeedback = tour.active || Boolean(tour.quietToday)
  const programState = useQuery(api.userPrograms.getCurrentProgramState, user ? {} : 'skip')
  const reassessment = useQuery(api.userPrograms.getReassessmentStatus, user ? {} : 'skip')
  const activeSession = useQuery(api.gppWorkoutSessions.getCurrentSession, user ? {} : 'skip')

  const { ratingSheetOpen, setRatingSheetOpen, handleDismissRatingPrompt } = useFeedbackPrompts({
    enabled: Boolean(user && programState),
    isFocused,
    suppressPrompts:
      deferFeedback ||
      reassessment === undefined ||
      activeSession === undefined ||
      Boolean(reassessment?.reassessmentPending || activeSession),
  })

  if (!ratingSheetOpen || deferFeedback || !isFocused) return null
  return (
    <RatingFeedbackSheet
      open={ratingSheetOpen}
      onOpenChange={setRatingSheetOpen}
      trigger="post_workout_prompt"
      screenRoute="/(athlete)"
      programContext={
        programState
          ? {
              phase: programState.phase as Phase,
              week: programState.week,
              day: programState.day,
              skillLevel: programState.skillLevel,
            }
          : undefined
      }
      onDismiss={handleDismissRatingPrompt}
      sport={resolveSportSlug(programState?.sportName)}
      scheme={scheme}
    />
  )
}

/**
 * Today tab: the scoreboard (components/screens/training/TodayScreen), fed by
 * useTodayScreen. A session under way shows Today in progress instead (LIVE or
 * PAUSED, from the session).
 */
export default function TodayRoute() {
  const scheme = useSportScheme()
  const model = useTodayScreen()

  // The prompts stay mounted at one place across Today's states, so a prompt
  // already shown this visit is not shown again when the state changes.
  return (
    <>
      <TodayContent model={model} scheme={scheme} />
      <TodayFeedbackPrompts scheme={scheme} />
    </>
  )
}

function TodayContent({ model, scheme }: { model: TodayScreenModel; scheme: Scheme }) {
  // The session query follows the workout query. A provisional Start button
  // may still become View Workout, so it cannot receive the handoff yet.
  const pendingStart =
    model.status === 'today' &&
    !!model.data.scorebug &&
    !!model.data.workout &&
    !model.data.workout.done &&
    !model.locked &&
    model.startPending
  const { startButtonRef, waitingForStart } = useTodayLaunch(model.status, pendingStart)
  if (waitingForStart || model.status === 'loading' || model.status === 'signed-out') {
    return (
      <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
        <TodayStatus signedOut={model.status === 'signed-out'} />
      </SystemThemeProvider>
    )
  }

  if (model.status === 'paused') {
    return (
      <TodayPausedScreen
        sport={model.sport}
        scheme={scheme}
        {...model.data}
        busy={model.busy}
        confirmingDiscard={model.confirmingDiscard}
        {...model.actions}
      />
    )
  }

  return (
    <TodayScreen
      startButtonRef={startButtonRef}
      sport={model.sport}
      scheme={scheme}
      {...model.data}
      starting={model.starting}
      startPending={model.startPending}
      locked={model.locked}
      warmupSheet={model.warmupSheet}
      {...model.actions}
    />
  )
}
