import { useCallback, useMemo, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { BugReportSheet } from '../../../components/feedback'
import { ReplayExcludedSurface } from '../../../components/ReplayExcludedSurface'
import { WorkoutDetailScreen } from '../../../components/screens/training/WorkoutDetailScreen'
import { WorkoutReviewScreen } from '../../../components/screens/training/WorkoutReviewScreen'
import { WorkoutStatusScreen } from '../../../components/screens/training/WorkoutStatusScreen'
import { useAndroidBack } from '../../../hooks/useAndroidBack'
import { useAthleteTheme } from '../../../hooks/useAthleteTheme'
import { useWorkoutDetailScreen } from '../../../hooks/useWorkoutDetailScreen'
import { ATHLETE_TAB_ROUTES, workoutOriginTab } from '../../../lib/athleteTabs'
import { leaveProgramWorkout, returnToProgram } from '../../../lib/programReturn'
import { slotFromParam, type WorkoutSlot } from '../../../lib/workoutSlot'
import { slotKey } from '../../../convex/blockCompletion'

/**
 * Workout detail.
 *
 * An instrument screen: the session's lifts, and one filled button to start
 * or resume. A lift or the warm-up opens in a sheet over the detail; a
 * completed workout opens as its review. Any workout in an unlocked phase can be started; a locked one
 * can be read but not started.
 *
 * The data comes from `useWorkoutDetailScreen`; this file reads the route,
 * draws the screen, and navigates.
 */
export default function WorkoutDetailRoute() {
  // Never in a session replay, in any state: a completed workout opens as its
  // review, which shows the athlete's logged sets
  return (
    <ReplayExcludedSurface>
      <WorkoutDetailContent />
    </ReplayExcludedSurface>
  )
}

function WorkoutDetailContent() {
  const router = useRouter()
  // The athlete's sport, live; while it is unknown the route stays on its loading screen (#264)
  // `athlete` follows the gender on Profile: the lift sheet's form demo draws the same figure as Execute
  const { sport, scheme, athlete, sportPending } = useAthleteTheme()
  // `slot` (GPP-3-1): which week's copy was opened, for a workout the phase repeats
  const {
    id,
    from,
    sheet,
    slot: slotParam,
  } = useLocalSearchParams<{ id: string; from?: string; sheet?: string; slot?: string }>()
  const slot = useMemo(() => slotFromParam(slotParam), [slotParam])
  // The tab the workout was opened from: Program passes `from=program`
  const origin = workoutOriginTab(from)

  // Back goes to the tab the athlete came from, by name. Not router.back():
  // tabs keep no history (app/(athlete)/_layout.tsx), and a plain back could
  // land on whatever older screen the workout stack still holds.
  const handleBack = useCallback(() => {
    // Program keeps its scrubbed week for this return only
    if (origin === 'program') returnToProgram()
    router.navigate(ATHLETE_TAB_ROUTES[origin] as never)
  }, [router, origin])
  useAndroidBack(handleBack)

  const navigation = useMemo(
    () => ({
      toExecute: (sessionId: string, startedIn?: WorkoutSlot) => {
        // Starting a later workout moves it to today's slot: this screen, still
        // under Execute, follows it, so Back finds the workout that was started
        if (startedIn && slotKey(startedIn) !== slotParam) {
          router.setParams({ slot: slotKey(startedIn) })
        }
        // Started: Program's next visit opens on the athlete's own week
        leaveProgramWorkout()
        router.push({
          pathname: '/(athlete)/workout/execute/[id]',
          params: { id: sessionId, from: origin },
        })
      },
      toCheckIn: () => router.push('/(reassessment)/celebration' as never),
    }),
    [router, origin, slotParam]
  )
  const screen = useWorkoutDetailScreen(id, navigation, { openWarmup: sheet === 'warmup', slot })
  const [report, setReport] = useState<{
    workout: NonNullable<typeof screen.report>
    review: boolean
  } | null>(null)

  if (screen.status === 'signed-out') {
    return (
      <WorkoutStatusScreen
        sport={sport}
        scheme={scheme}
        message="Sign in to see this workout."
        actionLabel="Sign in"
        onAction={() => router.replace('/(auth)/sign-in')}
        testID="workout-signed-out"
      />
    )
  }

  if (screen.status === 'loading' || sportPending) {
    return (
      <WorkoutStatusScreen
        sport={sport}
        scheme={scheme}
        loading
        message="Loading workout…"
        testID="workout-loading"
      />
    )
  }

  const workout = screen.report
  const onReport = workout
    ? () => setReport({ workout, review: screen.status === 'review' })
    : undefined

  const body =
    screen.status === 'review' && screen.review ? (
      <WorkoutReviewScreen
        sport={sport}
        scheme={scheme}
        onBack={handleBack}
        onReport={onReport}
        {...screen.review}
      />
    ) : screen.detail ? (
      <WorkoutDetailScreen
        sport={sport}
        scheme={scheme}
        athlete={athlete}
        onBack={handleBack}
        onReport={onReport}
        {...screen.detail}
      />
    ) : null

  if (!body) {
    return (
      <WorkoutStatusScreen
        sport={sport}
        scheme={scheme}
        message="Workout not found"
        reportable
        actionLabel="Go Back"
        onAction={handleBack}
        testID="workout-missing"
      />
    )
  }

  return (
    <>
      {body}
      {report ? (
        <BugReportSheet
          open
          onOpenChange={() => setReport(null)}
          source="workout_detail"
          screenRoute={report.review ? 'workout_review' : 'workout_detail'}
          workoutContext={report.workout}
          sport={sport}
          scheme={scheme}
        />
      ) : null}
    </>
  )
}
