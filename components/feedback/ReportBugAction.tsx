import { YStack } from 'tamagui'
import type { BugControl, BugScreen } from '../../lib/bugScreens'
import { TextAction } from '../system'
import { useSendFeedback } from './opener'

/** "Report a bug" in words, on a screen that couldn't show what the athlete came for. */
export function ReportBugAction({
  screen,
  control = 'screen',
  testID = 'report-bug',
}: {
  screen?: BugScreen
  control?: BugControl
  testID?: string
}) {
  const report = useSendFeedback({ screen, control })
  if (!report) return null
  return (
    <YStack>
      <TextAction label="Report a bug" onPress={report} testID={testID} />
    </YStack>
  )
}
