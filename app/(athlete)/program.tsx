import { useBugSubview } from '../../components/feedback/BugAction'
import { useCallback, useEffect } from 'react'
import { YStack } from 'tamagui'
import { ProgramSkeleton } from '../../components/screens/training/ProgramSkeleton'
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router'
import {
  ActionButton,
  Body,
  Supporting,
  SystemThemeProvider,
  useSystemRoles,
} from '../../components/system'
import {
  ProgramMonthScreen,
  ProgramScreen,
  ProgramWeekScheduleScreen,
} from '../../components/screens/training'
import { useAppTour } from '../../components/tour/targets'
import { useProgramScreen } from '../../hooks/useProgramScreen'
import { useSportScheme } from '../../hooks/useSportScheme'
import { DEFAULT_SPORT } from '../../lib/sportTokens'

/** Signed-out and no-program states, on the board ground. */
function ProgramStatus({ status }: { status: 'signed-out' | 'no-program' }) {
  const roles = useSystemRoles()
  const router = useRouter()
  return (
    <YStack
      flex={1}
      bg={roles.boardSurface}
      items="center"
      justify="center"
      gap="$4"
      px="$4"
      testID="program-status"
    >
      {status === 'signed-out' ? (
        <>
          <Body>Sign in to see your program.</Body>
          <ActionButton
            label="Sign in"
            onPress={() => router.replace('/(auth)/sign-in')}
            testID="program-sign-in"
          />
        </>
      ) : (
        <>
          <Body fontWeight="600">No program yet</Body>
          <Supporting text="center">Answer a few questions and your plan shows up here.</Supporting>
          <ActionButton
            label="Get Started"
            onPress={() => router.replace('/')}
            testID="program-get-started"
          />
        </>
      )}
    </YStack>
  )
}

/**
 * Program tab. The scorebug, the season slider and its week card
 * (ProgramScreen), and from it the week schedule and the month, all fed by
 * useProgramScreen.
 */
export default function ProgramRoute() {
  const scheme = useSportScheme()
  const router = useRouter()
  // Set once, by the First Run's save: the first visit to the saved plan.
  const { welcome, kept, next } = useLocalSearchParams<{
    welcome?: string
    kept?: string
    next?: string
  }>()
  // One visit only: leaving the tab clears them, so a later visit never keeps
  // the first day's line.
  useFocusEffect(
    useCallback(() => {
      if (!welcome) return
      return () => router.setParams({ welcome: undefined, kept: undefined, next: undefined })
    }, [welcome, router])
  )
  const model = useProgramScreen({ welcome: welcome === '1', kept: kept === '1', next })

  const view = model.status === 'ready' ? model.view : 'board'
  useBugSubview(
    'program',
    view === 'month' ? 'program_month' : view === 'week' ? 'program_week' : 'program'
  )
  // The tab stays mounted when someone leaves the schedule or month open.
  // A manual replay returns to the board without moving any workout.
  const tour = useAppTour()
  const closeSchedule =
    tour.active && tour.tab === 'program' && model.status === 'ready' && model.view !== 'board'
      ? model.actions.onBack
      : undefined
  useEffect(() => {
    closeSchedule?.()
  }, [closeSchedule])

  if (model.status === 'loading') return <ProgramSkeleton scheme={scheme} />
  if (model.status !== 'ready') {
    return (
      <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
        <ProgramStatus status={model.status} />
      </SystemThemeProvider>
    )
  }

  const { sport, actions } = model
  if (model.view === 'week') {
    return (
      <ProgramWeekScheduleScreen
        sport={sport}
        scheme={scheme}
        {...model.week}
        move={model.move}
        onBack={actions.onBack}
        onChangeView={actions.onChangeView}
        onPreviousWeek={actions.onPreviousWeek}
        onNextWeek={actions.onNextWeek}
        onPickUp={actions.onPickUp}
        onMoveTo={actions.onMoveTo}
        onNotice={actions.onNotice}
        onCancelMove={actions.onCancelMove}
        onOpenWorkout={actions.onOpenWorkout}
        onSelectTab={actions.onSelectTab}
      />
    )
  }
  if (model.view === 'month') {
    return (
      <ProgramMonthScreen
        sport={sport}
        scheme={scheme}
        {...model.month}
        move={model.move}
        onBack={actions.onBack}
        onChangeView={actions.onChangeView}
        onChangeMonth={actions.onChangeMonth}
        onSelectDay={actions.onSelectDay}
        onReturnToToday={actions.onReturnToToday}
        onPickUp={actions.onPickUp}
        onMoveTo={actions.onMoveTo}
        onNotice={actions.onNotice}
        onCancelMove={actions.onCancelMove}
        onOpenWorkout={actions.onOpenWorkout}
        onSelectTab={actions.onSelectTab}
      />
    )
  }
  return (
    <ProgramScreen
      sport={sport}
      scheme={scheme}
      {...model.board}
      week={model.shownWeek}
      onShowWeek={actions.onShowWeek}
      onOpenWeekSchedule={actions.onOpenWeekSchedule}
      onOpenSession={actions.onOpenSession}
      onSelectTab={actions.onSelectTab}
    />
  )
}
