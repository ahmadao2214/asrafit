import { createContext, useCallback, useContext, type ReactNode } from 'react'
import { View, type HostInstance } from 'react-native'
import type { AthleteTabId } from '../../lib/athleteTabs'

export const steps = [
  {
    tab: 'program',
    id: 'week',
    hint: 'Your week follows the training days you chose. Tap a workout to see the details.',
  },
  {
    tab: 'program',
    id: 'season',
    hint: 'Slide through Build, Train and Sharpen to see how your weeks change.',
  },
  {
    tab: 'program',
    id: 'schedule',
    hint: 'Need a different day? Open Modify your schedule to move a workout.',
  },
  {
    tab: 'today',
    id: 'workout',
    hint: 'Tap the workout title to see the exercises before you start.',
  },
  { tab: 'today', id: 'start', hint: 'Start Workout begins your session when you’re ready.' },
  {
    tab: 'history',
    id: 'history',
    hint: 'Open a finished workout here to review your sets and recorded loads.',
  },
  {
    tab: 'profile',
    id: 'replay',
    hint: 'You can replay this tour here, right below App settings.',
  },
  {
    tab: 'profile',
    id: 'report',
    hint: 'Use Report a bug under Feedback & support, or report from workout details or an exercise. Reports stay private in the app.',
  },
] as const

export type Step = (typeof steps)[number]
type TargetId = Step['id']
export type Target = { node: HostInstance; hint?: string }

interface Tour {
  active: boolean
  replay?: () => void
  canReplay: boolean
  tab?: AthleteTabId
  register?: (id: TargetId, target: Target | null) => void
}

export const TourContext = createContext<Tour>({ active: false, canReplay: false })

export function useAppTour() {
  return useContext(TourContext)
}

/** Register the live control only while its tab is being shown in the tour. */
export function useTourTarget(id: TargetId | undefined, hint?: string) {
  const { register, tab } = useAppTour()
  const ref = useCallback(
    (node: HostInstance | null) => {
      if (id) register?.(id, node ? { node, hint } : null)
    },
    [id, hint, register]
  )
  return id && tab && steps.some((s) => s.tab === tab && s.id === id) ? ref : undefined
}

/** For system components that don't forward a native ref. */
export function TourTarget({
  id,
  hint,
  children,
}: {
  id?: TargetId
  hint?: string
  children: ReactNode
}) {
  const register = useTourTarget(id, hint)
  const ref = useCallback(
    (node: HostInstance | null) => {
      // Use the wrapped button itself for both measurement and focus restoration.
      register?.((node?.firstElementChild as HostInstance | null) ?? node)
    },
    [register]
  )
  return (
    <View collapsable={false} ref={ref}>
      {children}
    </View>
  )
}
