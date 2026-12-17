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

export const BugWorkout = createContext<WorkoutReportContext | undefined>(undefined)

interface ActionProps {
  screen?: BugScreen
  control?: BugControl
  testID?: string
  onOpen?: () => void
}

// Resolve the action before Tamagui moves a sheet to its native portal host.
export function useBugAction({
  screen,
  control = 'screen',
  testID = 'report-bug',
  onOpen,
}: ActionProps = {}) {
  const reporter = useContext(BugReporter)
  const workout = useContext(BugWorkout)
  const theme = useContext(SystemThemeContext)
  if (!reporter) return null
  const show = () => {
    onOpen?.()
    reporter.open({ screen: screen ?? reporter.current, control, workout })
  }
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

export function BugAction(props: ActionProps) {
  return useBugAction(props)
}
