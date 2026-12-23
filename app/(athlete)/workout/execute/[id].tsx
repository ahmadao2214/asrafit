import { useCallback, useMemo, useRef, useState } from 'react'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import { BugReportSheet } from '../../../../components/feedback'
import { ExecuteScreen } from '../../../../components/screens/training/ExecuteScreen'
import { useExecuteDemoFigure } from '../../../../components/screens/training/ExerciseDemoCard'
import { ExerciseDetailScreen } from '../../../../components/screens/training/ExerciseDetailScreen'
import { FinishStripScreen } from '../../../../components/screens/training/FinishStripScreen'
import { WarmupScreen } from '../../../../components/screens/training/WarmupScreen'
import { WorkoutStatusScreen } from '../../../../components/screens/training/WorkoutStatusScreen'
import { useAndroidBack } from '../../../../hooks/useAndroidBack'
import { useAthleteTheme } from '../../../../hooks/useAthleteTheme'
import { useExecuteScreen } from '../../../../hooks/useExecuteScreen'
import { EXECUTE_ENTRY_DIRECT } from '../../../../lib/startWorkout'

/**
 * Workout execution.
 *
 * An instrument screen: the lift, the set, the reps, the load, and one filled
 * button. It draws no court and no play. The queue drawer, the pause dialog
 * and the Set edit sheet open over it, and the finish summary follows the
 * last lift.
 *
 * The session logic lives in `useExecuteScreen` and the hooks under it; this
 * file reads the route, draws the screen, and navigates.
 */
export default function WorkoutExecutionScreen() {
  const { id: sessionId } = useLocalSearchParams<{ id: string }>()
  // Set when the athlete leaves this screen (pause, finish, check-in). The
  // workout stack keeps this screen mounted under Today, and Expo Router
  // hands the same instance back when Resume opens the session again, so a
  // return after leaving starts a fresh one: the session's refs and state
  // (the pause's "ended" mark, the summary, the queue) load again from what
  // was saved instead of carrying over from the visit that ended.
  const leftRef = useRef(false)
  const [visit, setVisit] = useState(0)
  useFocusEffect(
    useCallback(() => {
      if (!leftRef.current) return
      leftRef.current = false
      setVisit((count) => count + 1)
    }, [])
  )
  const onLeave = useCallback(() => {
    leftRef.current = true
  }, [])
  return <ExecuteSession key={`${sessionId}:${visit}`} onLeave={onLeave} />
}

/** One visit to one session: everything here starts again on the next visit. */
function ExecuteSession({ onLeave }: { onLeave: () => void }) {
  const router = useRouter()
  // the athlete's sport reaches every screen of the session: warm-up, logging, the figure and its
  // detail card, the finish and the report sheet (#264). Until it is known the session shows its
  // loading screen, never the default sport. `athlete` follows the gender on Profile and goes to
  // the figure only.
  const { sport, scheme, athlete, sportPending } = useAthleteTheme()
  // `from` is set when the workout detail opened this session (its origin
  // tab), and the detail sits under this screen. `entry=direct` marks a start
  // from Today's card: nothing of this workout sits under it. Today's Resume
  // opens it with neither.
  const {
    id: sessionId,
    from,
    entry,
  } = useLocalSearchParams<{ id: string; from?: string; entry?: string }>()
  const direct = entry === EXECUTE_ENTRY_DIRECT

  const navigation = useMemo(
    () => ({
      toToday: () => {
        onLeave()
        router.replace('/(athlete)')
      },
      toCheckIn: () => {
        onLeave()
        router.replace('/(reassessment)/celebration' as never)
      },
      // Back to where the athlete started: Today for a start from Today's card
      // (its stack holds only this screen and tabs keep no history, so a
      // plain back would be declined); the detail right under this screen;
      // or, from Today's Resume, that workout's detail in this screen's
      // place. Never a plain back from Resume: what sits under it may be an
      // older session's screen, such as its finished summary.
      toWorkout: (templateId: string) => {
        onLeave()
        if (direct) router.replace('/(athlete)')
        else if (from) router.back()
        else router.replace({ pathname: '/(athlete)/workout/[id]', params: { id: templateId } })
      },
    }),
    [router, from, direct, onLeave]
  )
  const screen = useExecuteScreen(sessionId, navigation, { covered: sportPending })
  const [report, setReport] = useState<typeof screen.report | null>(null)
  // the lift's live form demo; undefined for a lift without a clip or on a device without WebGPU
  const figure = useExecuteDemoFigure(
    screen.info?.demoSlug,
    sport,
    scheme,
    screen.info?.onDemoUnavailable,
    athlete
  )

  // Catch Android hardware Back so overlays dismiss cleanly and Execute never leaves without pausing.
  // The report is a sheet, which closes itself.
  useAndroidBack(screen.handleHardwareBack)

  if (screen.status === 'missing' || screen.status === 'discarded') {
    return (
      <WorkoutStatusScreen
        sport={sport}
        scheme={scheme}
        message={
          screen.status === 'discarded' ? 'This workout was discarded.' : 'Workout not found'
        }
        reportable={screen.status === 'missing'}
        actionLabel="Go to Today"
        onAction={navigation.toToday}
        testID={`execute-${screen.status}`}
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
        testID="execute-loading"
      />
    )
  }

  if (screen.status === 'finished' && screen.finish) {
    return <FinishStripScreen sport={sport} scheme={scheme} testID="finish" {...screen.finish} />
  }

  if (screen.status === 'warmup') {
    return (
      <WarmupScreen
        sport={sport}
        scheme={scheme}
        steps={screen.warmup.steps}
        minutes={screen.warmup.minutes}
        onComplete={screen.warmup.finish}
        onBack={screen.onLeave}
      />
    )
  }

  if (screen.status === 'info' && screen.info) {
    return (
      <ExerciseDetailScreen
        sport={sport}
        scheme={scheme}
        athlete={athlete}
        testID="execute-exercise-info"
        {...screen.info}
      />
    )
  }

  if (!screen.execute) {
    return (
      <WorkoutStatusScreen
        sport={sport}
        scheme={scheme}
        message="No exercises found in this workout"
        reportable
        actionLabel="Go Back"
        onAction={screen.onLeave}
        testID="execute-empty"
      />
    )
  }

  return (
    <>
      <ExecuteScreen
        sport={sport}
        scheme={scheme}
        testID="execute"
        onReport={() => setReport(screen.report)}
        {...screen.execute}
        figure={figure}
      />
      {report ? (
        <BugReportSheet
          open
          onOpenChange={() => setReport(null)}
          source="workout_execute"
          screenRoute="workout_execute"
          workoutContext={report}
          sport={sport}
          scheme={scheme}
        />
      ) : null}
    </>
  )
}
