import { BugReporter } from '../../../../components/feedback/BugAction'
import { useCallback, useContext } from 'react'
import { BackHandler } from 'react-native'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { ReplayExcludedSurface } from '../../../../components/ReplayExcludedSurface'
import { WorkoutReviewScreen } from '../../../../components/screens/training/WorkoutReviewScreen'
import { WorkoutStatusScreen } from '../../../../components/screens/training/WorkoutStatusScreen'
import { useSessionReviewScreen } from '../../../../hooks/useSessionReviewScreen'
import { useAthleteTheme } from '../../../../hooks/useAthleteTheme'
import { ATHLETE_TAB_ROUTES, workoutOriginTab } from '../../../../lib/athleteTabs'
import { returnToProgram } from '../../../../lib/programReturn'

/**
 * A finished session's review, by session id. History opens it from a row, and
 * Program's Week and Month from a redo;
 * the workout detail's review shows only a workout's latest session.
 *
 * Reading only: there is no Do again here. To train the workout again the
 * athlete opens it from Today or Program.
 */
export default function SessionReviewRoute() {
  // Never in a session replay, in any state: the review shows the athlete's logged sets
  return (
    <ReplayExcludedSurface>
      <SessionReviewContent />
    </ReplayExcludedSurface>
  )
}

function SessionReviewContent() {
  const router = useRouter()
  // The athlete's sport, live; while it is unknown the route stays on its loading screen (#264)
  const { sport, scheme, sportPending } = useAthleteTheme()
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>()
  // History opens this, so Back goes to History unless another tab is named
  const origin = from ? workoutOriginTab(from) : 'history'

  // Back to the tab by name, not router.back(): tabs keep no history
  const handleBack = useCallback(() => {
    // Program keeps its scrubbed week for this return only
    if (origin === 'program') returnToProgram()
    router.navigate(ATHLETE_TAB_ROUTES[origin] as never)
  }, [router, origin])

  // Android hardware Back does the same, only while this screen is focused:
  // a stack screen stays mounted under the next one
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        handleBack()
        return true
      })
      return () => sub.remove()
    }, [handleBack])
  )

  const screen = useSessionReviewScreen(id)
  const reporter = useContext(BugReporter)

  if (screen.status === 'signed-out') {
    return (
      <WorkoutStatusScreen sport={sport} scheme={scheme} message="Please log in to view workouts" />
    )
  }

  if (screen.status === 'loading' || sportPending) {
    return (
      <WorkoutStatusScreen
        sport={sport}
        scheme={scheme}
        loading
        message="Loading workout…"
        testID="session-review-loading"
      />
    )
  }

  if (screen.status === 'missing' || !screen.data) {
    return (
      <WorkoutStatusScreen
        sport={sport}
        scheme={scheme}
        message="Workout not found"
        reportable
        actionLabel="Go Back"
        onAction={handleBack}
        testID="session-review-missing"
      />
    )
  }

  return (
    <WorkoutReviewScreen
      sport={sport}
      scheme={scheme}
      onBack={handleBack}
      data={screen.data}
      onReport={
        reporter
          ? () =>
              reporter.open({
                screen: 'workout_review',
                control: 'workout',
                workout: { workoutName: screen.data?.name },
              })
          : undefined
      }
    />
  )
}
