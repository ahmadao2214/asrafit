import { createContext, useContext, useLayoutEffect } from 'react'
import { Pressable } from 'react-native'
import { Bug } from '@tamagui/lucide-icons'
import type { BugControl, BugScreen } from '../../lib/bugScreens'
import type { WorkoutReportContext } from '../../lib/feedbackReportContext'
import { SystemThemeContext } from '../system/tokens'

export interface BugOrigin {
  screen: BugScreen
  control: BugControl
  workout?: WorkoutReportContext
}

export const BugReporter = createContext<{
  current: BugScreen
  previous?: BugScreen
  rememberView?: (view: BugScreen) => void
  reporting: boolean
  open: (origin: BugOrigin) => void
} | null>(null)

// Tamagui modal sheets portal outside the navigator. While one is visible,
// the navigator beneath it must leave the accessibility tree.
export const RegisterSheet = createContext<(() => () => void) | null>(null)

// Tabs remain mounted while blurred. Only the active route can name a
// subview for the next Profile visit (e.g. Program's month calendar).
export function useBugSubview(route: BugScreen, view: BugScreen) {
  const reporter = useContext(BugReporter)
  const remember = reporter?.current === route ? reporter.rememberView : undefined
  useLayoutEffect(() => {
    remember?.(view)
  }, [view, remember])
}

interface ActionProps {
  screen?: BugScreen
  control?: BugControl
  testID?: string
}

/** Opens the bug report, or null where there is nothing to open it. */
export function useReportBug(control: BugControl, screen?: BugScreen): (() => void) | null {
  const reporter = useContext(BugReporter)
  if (!reporter) return null
  return () => reporter.open({ screen: screen ?? reporter.current, control })
}

export function BugAction({ screen, control = 'screen', testID = 'report-bug' }: ActionProps) {
  const show = useReportBug(control, screen)
  const theme = useContext(SystemThemeContext)
  if (!show) return null
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel="Report a bug"
      onPress={show}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.5 : 0.8,
      })}
    >
      <Bug size={18} aria-hidden color={theme?.roles.words ?? '$color12'} />
    </Pressable>
  )
}
