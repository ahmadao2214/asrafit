import { createContext, useContext, useLayoutEffect, useRef } from 'react'
import type { HostInstance } from 'react-native'
import type { TodayScreenModel } from '../../hooks/useTodayScreen'

// undefined skips the exit (resume or sign-out), null reveals a board without Start.
type Finish = (start?: HostInstance | null) => void
export const LaunchContext = createContext<Finish | null>(null)

// Only the cold welcome screen hands its real logo position to the overlay.
export const WelcomeMarkContext = createContext<((mark: HostInstance) => void) | null>(null)

export function useTodayLaunch(status: TodayScreenModel['status'], pendingStart = false) {
  const finish = useContext(LaunchContext)
  const start = useRef<HostInstance>(null)
  const waitingForStart = !!finish && pendingStart
  useLayoutEffect(() => {
    if (waitingForStart) return
    if (status !== 'loading') finish?.(status === 'today' ? start.current : undefined)
  }, [finish, status, waitingForStart])
  return { startButtonRef: start, waitingForStart }
}
