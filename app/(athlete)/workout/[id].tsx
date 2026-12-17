import { BugWorkout } from '../../../components/feedback/BugAction'
import { useCallback, useMemo, useState } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { BugReportSheet } from '../../../components/feedback'
import { ReplayExcludedSurface } from '../../../components/ReplayExcludedSurface'
import { WorkoutDetailScreen } from '../../../components/screens/training/WorkoutDetailScreen'
import { WorkoutReviewScreen } from '../../../components/screens/training/WorkoutReviewScreen'
import { WorkoutStatusScreen } from '../../../components/screens/training/WorkoutStatusScreen'
import { useSportScheme } from '../../../hooks/useSportScheme'
import { useWorkoutDetailScreen } from '../../../hooks/useWorkoutDetailScreen'
import { ATHLETE_TAB_ROUTES, workoutOriginTab } from '../../../lib/athleteTabs'
import { leaveProgramWorkout, returnToProgram } from '../../../lib/programReturn'
import { DEFAULT_SPORT } from '../../../lib/sportTokens'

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
  const scheme = useSportScheme()
  const { id, from, sheet } = useLocalSearchParams<{ id: string; from?: string; sheet?: string }>()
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

  const navigation = useMemo(
    () => ({
      toExecute: (sessionId: string) => {
        // Started: Program's next visit opens on the athlete's own week
        leaveProgramWorkout()
        router.push({
          pathname: '/(athlete)/workout/execute/[id]',
          params: { id: sessionId, from: origin },
        })
      },
      toCheckIn: () => router.push('/(reassessment)/celebration' as never),
    }),
    [router, origin]
  )
  const screen = useWorkoutDetailScreen(id, navigation, { openWarmup: sheet === 'warmup' })
  const [report, setReport] = useState<{
    workout: NonNullable<typeof screen.report>
    review: boolean
  } | null>(null)

  if (screen.status === 'signed-out') {
    return (
      <WorkoutStatusScreen
        sport={DEFAULT_SPORT}
        scheme={scheme}
        message="Please log in to view workouts"
      />
    )
  }

  if (screen.status === 'loading') {
    return (
      <WorkoutStatusScreen
        sport={DEFAULT_SPORT}
        scheme={scheme}
        loading
        message="Loading workout..."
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
        sport={DEFAULT_SPORT}
        scheme={scheme}
        onBack={handleBack}
        onReport={onReport}
        {...screen.review}
      />
    ) : screen.detail ? (
      <WorkoutDetailScreen
        sport={DEFAULT_SPORT}
        scheme={scheme}
        onBack={handleBack}
        onReport={onReport}
        {...screen.detail}
      />
    ) : null

  if (!body) {
    return (
      <WorkoutStatusScreen
        sport={DEFAULT_SPORT}
        scheme={scheme}
        message="Workout not found"
        actionLabel="Go Back"
        onAction={handleBack}
        testID="workout-missing"
      />
    )
  }

  return (
    <>
      <BugWorkout.Provider value={screen.report ?? undefined}>{body}</BugWorkout.Provider>
      {report ? (
        <BugReportSheet
          open
          onOpenChange={() => setReport(null)}
          source="workout_detail"
          screenRoute={report.review ? 'workout_review' : 'workout_detail'}
          workoutContext={report.workout}
          sport={DEFAULT_SPORT}
          scheme={scheme}
        />
      ) : null}
    </>
  )
}
