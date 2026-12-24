import { useTodayLaunch } from '../../components/launch/LaunchContext'
import { BugAction } from '../../components/feedback/BugAction'
import { useQuery } from 'convex/react'
import { api } from 'convex/_generated/api'
import { useIsFocused, useRouter } from 'expo-router'
import { YStack } from 'tamagui'
import { TodaySkeleton } from '../../components/screens/training/TodaySkeleton'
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

/** The signed-out state, on the instrument ground. */
function TodaySignedOut() {
  const roles = useSystemRoles()
  const router = useRouter()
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
  // The calendar can still say the workout's phase is locked, which turns Start
  // Workout into View Workout, so the button can't receive the handoff yet.
  const pendingStart =
    model.status === 'today' &&
    !!model.data.scorebug &&
    !!model.data.workout &&
    !model.data.workout.done &&
    !model.locked &&
    model.startPending
  const { startButtonRef, waitingForStart } = useTodayLaunch(model.status, pendingStart)
  if (waitingForStart || model.status === 'loading') return <TodaySkeleton scheme={scheme} />
  if (model.status === 'signed-out') {
    return (
      <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
        <TodaySignedOut />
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
        discardFailed={model.discardFailed}
        note={model.note}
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
      startSlow={model.startSlow}
      startPending={model.startPending}
      checkInSaving={model.checkInSaving}
      locked={model.locked}
      warmupSheet={model.warmupSheet}
      {...model.actions}
    />
  )
}
