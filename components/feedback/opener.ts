import { createContext, useContext } from 'react'
import type { BugControl, BugScreen } from '../../lib/bugScreens'
import type { WorkoutReportContext } from '../../lib/feedbackReportContext'
import type { BugSource } from '../../lib/feedbackValidation'

export type FeedbackKind = 'bug' | 'idea' | 'rating'

/** Where feedback was opened from. A bug report carries all of it. */
export interface FeedbackOrigin {
  screen: BugScreen
  control: BugControl
  source?: BugSource
  workout?: WorkoutReportContext
  /** The choice the sheet opens on. Default `bug`. */
  kind?: FeedbackKind
}

export const FeedbackOpener = createContext<{
  current: BugScreen
  isOpen: boolean
  open: (origin: FeedbackOrigin) => void
} | null>(null)

// Tamagui modal sheets portal outside the navigator. While one is visible,
// the navigator beneath it must leave the accessibility tree.
export const RegisterSheet = createContext<(() => () => void) | null>(null)

/** Opens Send feedback, or null where there is nothing to open it. */
export function useSendFeedback(origin: Partial<FeedbackOrigin> = {}): (() => void) | null {
  const opener = useContext(FeedbackOpener)
  if (!opener) return null
  return () =>
    opener.open({
      ...origin,
      screen: origin.screen ?? opener.current,
      control: origin.control ?? 'screen',
    })
}
