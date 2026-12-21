import { useMemo } from 'react'
import { useRouter } from 'expo-router'
import { HistoryEmptyScreen } from '../../components/screens/record/HistoryEmptyScreen'
import { HistoryScreen } from '../../components/screens/record/HistoryScreen'
import { RecordLoadingScreen } from '../../components/screens/record/RecordLoadingScreen'
import { useHistoryScreen } from '../../hooks/useHistoryScreen'

/**
 * History tab. Before the first finished session it is a weekly journal of
 * the athlete's own plan (History empty); after, an instrument screen listing
 * sessions by week, with progress and weeks on plan under the title.
 *
 * A finished session opens its review; one not finished opens its workout's
 * detail, where Resume Workout or Start Workout picks it back up. Both carry
 * `from=history`, so Back returns here.
 *
 * `hostTabBar`: the tab layout still draws the tab bar until slice 3 swaps it.
 */
export default function HistoryPage() {
  const router = useRouter()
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
  const { sport, scheme, state, onOpenSession } = useHistoryScreen(navigation)

  if (state.kind === 'loading') {
    return <RecordLoadingScreen sport={sport} scheme={scheme} testID="history-loading" />
  }

  if (state.kind === 'empty') {
    const { action } = state.journal
    return (
      <HistoryEmptyScreen
        sport={sport}
        scheme={scheme}
        hostTabBar
        journal={state.journal}
        onAction={() =>
          action.target === 'workout'
            ? navigation.toWorkout(action.templateId)
            : router.navigate(action.target === 'program' ? '/(athlete)/program' : '/(athlete)')
        }
      />
    )
  }

  return (
    <HistoryScreen
      sport={sport}
      scheme={scheme}
      hostTabBar
      weeks={state.weeks}
      summary={state.summary}
      onOpenSession={onOpenSession}
    />
  )
}
