import { useCallback, useMemo } from 'react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { HistoryEmptyScreen } from '../../components/screens/record/HistoryEmptyScreen'
import { HistoryScreen } from '../../components/screens/record/HistoryScreen'
import { HistorySkeleton } from '../../components/screens/record/HistorySkeleton'
import { useHistoryScreen } from '../../hooks/useHistoryScreen'

/**
 * History tab. Before the first finished session it is a small scene for the
 * sport that plays under a finger (History empty); after, the athlete's
 * progress on one screen: a cross for each finished workout by week, the chosen
 * week's workouts, and the lifts they follow.
 *
 * `week` ("YYYY-MM-DD", any day in it) opens it on that week. It is dropped
 * once shown, so asking for the same week again works.
 *
 * A finished session opens its review; one not finished opens its workout's
 * detail, where Resume Workout or Start Workout picks it back up. Both carry
 * `from=history`, so Back returns here.
 *
 * `hostTabBar`: the tab layout draws the tab bar.
 */
export default function HistoryPage() {
  const router = useRouter()
  const { week } = useLocalSearchParams<{ week?: string }>()
  const forgetWeek = useCallback(() => router.setParams({ week: undefined }), [router])
  const navigation = useMemo(
    () => ({
      toReview: (sessionId: string) =>
        router.push({
          pathname: '/(athlete)/workout/review/[id]',
          params: { id: sessionId, from: 'history' },
        }),
      toWorkout: (templateId: string) =>
        router.push({
          pathname: '/(athlete)/workout/[id]',
          params: { id: templateId, from: 'history' },
        }),
    }),
    [router]
  )
  const { sport, scheme, state } = useHistoryScreen(navigation, { day: week, onTaken: forgetWeek })

  if (state.kind === 'loading') {
    return <HistorySkeleton sport={sport} scheme={scheme} />
  }

  if (state.kind === 'empty') {
    return (
      <HistoryEmptyScreen
        sport={sport}
        position={state.position}
        scheme={scheme}
        hostTabBar
        onStartWorkout={() => router.navigate('/(athlete)')}
      />
    )
  }

  return <HistoryScreen sport={sport} scheme={scheme} hostTabBar {...state.props} />
}
