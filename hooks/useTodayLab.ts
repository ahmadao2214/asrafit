import { useQuery } from 'convex/react'
import { useRouter } from 'expo-router'
import { api } from '../convex/_generated/api'
import { useAuth } from './useAuth'
import { useCurrentDate } from './useCurrentDate'
import { useTodayScreen } from './useTodayScreen'
import { normalizeExerciseOrder } from '../lib/executionOrder'
import type { SportSlug } from '../lib/sportTokens'
import {
  todayLabFrom,
  upcomingFrom,
  weekDaysFrom,
  type TodayLabModel,
} from '../lib/todayLab'
import type { TodayLabActions } from '../components/screens/training/todayLab'

type LiftSource = {
  section?: string
  notes?: string
  exercise?: { name?: string } | null
}

/**
 * The Today lab's model (dev only, app/(athlete)/today-lab.tsx): the shipping
 * Today's own model, plus the lift names, the next two sessions, the week and
 * the session clock. Every query here is one useTodayScreen already makes, so
 * Convex serves them from the same subscriptions.
 */
export function useTodayLab():
  | { status: 'loading' }
  | { status: 'ready'; model: TodayLabModel; sport: SportSlug; starting: boolean; actions: TodayLabActions } {
  const screen = useTodayScreen()
  const router = useRouter()
  const { user } = useAuth()
  const now = useCurrentDate()
  const signedIn = user ? {} : 'skip'
  const todayWorkout = useQuery(api.scheduleOverrides.getTodayWorkout, signedIn)
  const activeSession = useQuery(api.gppWorkoutSessions.getCurrentSession, signedIn)
  const calendar = useQuery(api.workoutCalendar.getFullProgramCalendar, signedIn)
  const scaled = useQuery(
    api.programTemplates.getWorkoutWithScaling,
    todayWorkout ? { templateId: todayWorkout._id } : 'skip'
  )
  const todaySession = useQuery(
    api.gppWorkoutSessions.getSessionForTemplate,
    todayWorkout ? { templateId: todayWorkout._id } : 'skip'
  )

  if (screen.status === 'loading' || screen.status === 'signed-out') return { status: 'loading' }

  const exercises = ((scaled ?? todayWorkout)?.exercises ?? []) as unknown as readonly LiftSource[]
  const order = normalizeExerciseOrder(
    todaySession?.exerciseOrder as number[] | undefined,
    exercises as never
  )
  const liftNames = order
    .map((i) => exercises[i])
    .filter((ex) => ex && ex.section !== 'warmup' && !(!ex.section && ex.notes === 'Warmup'))
    .map((ex) => ex.exercise?.name ?? 'Exercise')
  const calendarData = calendar?.calendarData
  const common = {
    now,
    upcoming: upcomingFrom(calendarData, now, todayWorkout?._id),
    weekDays: weekDaysFrom(calendarData, now),
  }

  if (screen.status === 'paused') {
    const s = activeSession
    return {
      status: 'ready',
      sport: screen.sport,
      starting: false,
      model: todayLabFrom({
        ...common,
        paused: screen.data,
        clock: s ? { startedAt: s.startedAt, pausedAt: s.pausedAt, pausedSeconds: s.pausedSeconds } : null,
      }),
      actions: {
        onResumeWorkout: screen.actions.onResumeWorkout,
        // No discard from a design lab: it would throw away a real session
        // with no dialog to ask first. Discard from the shipping Today.
        onSelectTab: screen.actions.onSelectTab,
      },
    }
  }

  const finished = todaySession?.status === 'completed' ? todaySession : null
  const finalSeconds = finished
    ? (finished.totalDurationSeconds ??
      (finished.completedAt ? Math.round((finished.completedAt - finished.startedAt) / 1000) : null))
    : null
  return {
    status: 'ready',
    sport: screen.sport,
    starting: screen.starting,
    model: todayLabFrom({
      ...common,
      today: screen.data,
      liftNames,
      locked: screen.locked,
      finalSeconds,
    }),
    actions: {
      onStartWorkout: screen.actions.onStartWorkout,
      onOpenWorkout: screen.actions.onOpenWorkout,
      onOpenUpNext: (templateId?: string) => {
        if (templateId) router.push(`/(athlete)/workout/${templateId}`)
        else screen.actions.onOpenUpNext()
      },
      onOpenCheckIn: screen.actions.onOpenCheckIn,
      onGetStarted: screen.actions.onGetStarted,
      onSelectTab: screen.actions.onSelectTab,
    },
  }
}
