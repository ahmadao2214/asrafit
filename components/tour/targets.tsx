import { createContext, useCallback, useContext, type ReactNode } from 'react'
import { View, type HostInstance } from 'react-native'
import type { AthleteTabId } from '../../lib/athleteTabs'

export const steps = [
  {
    tab: 'program',
    id: 'week',
    title: 'Your training week',
    hint: 'Open a workout to see the exercises. To move it to another day, choose Modify your schedule.',
    action: 'See Today',
  },
  {
    tab: 'today',
    id: 'workout',
    title: 'Today’s workout',
    hint: 'Tap the workout title for a preview. Start Workout opens your session when you’re ready.',
    action: 'See History',
  },
  {
    tab: 'history',
    id: 'history',
    title: 'Your training log',
    hint: 'Open a finished workout to review the sets and weights you logged.',
    action: 'See Profile',
  },
  {
    tab: 'profile',
    id: 'report',
    title: 'Help and settings',
    hint: 'Report a bug privately here. You can replay this tour below App settings.',
    action: 'Go to Today',
  },
] as const

export type Step = (typeof steps)[number]
type TargetId = Step['id']
export type Target = { node: HostInstance; hint?: string }

interface Tour {
  active: boolean
  start?: () => void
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
