import { api } from '../../convex/_generated/api'
import { useAppColorScheme } from '../../hooks/useAppearancePreference'
import { useOptionalQuery } from '../../hooks/useOptionalQuery'
import type { BugScreen } from '../../lib/bugScreens'
import { buildFeedbackContext } from '../../lib/feedbackContext'
import { programFeedbackContext } from '../../lib/feedbackReportContext'

/**
 * What an idea or a rating is sent with. The program is worth having but never
 * worth losing the feedback over, so a query that fails leaves it out.
 */
export function useProgramFeedbackContext(screen: BugScreen, signedIn = true) {
  const colorScheme = useAppColorScheme()
  const program = useOptionalQuery(
    api.userPrograms.getCurrentProgramState,
    signedIn ? {} : 'skip',
    'feedback'
  )
  return buildFeedbackContext({
    screenRoute: screen,
    colorScheme,
    programContext: programFeedbackContext(program),
  })
}
