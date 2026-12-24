import { YStack } from 'tamagui'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { whatsNewDays, type WhatsNewDay } from '../../../lib/whatsNew'
import { Body, Overline, Supporting } from '../../system'
import { RecordShell } from './RecordShell'

/** Recent changes by day, newest first (#265). Only words: nothing here can be pressed but Back. */
export function WhatsNewScreen({
  sport,
  scheme,
  days = whatsNewDays(new Date()),
  onBack,
  testID = 'whats-new',
}: {
  sport: Sport | string
  scheme: Scheme
  days?: WhatsNewDay[]
  onBack?: () => void
  testID?: string
}) {
  return (
    <RecordShell sport={sport} scheme={scheme} title="What’s new" onBack={onBack} testID={testID}>
      <YStack gap="$6">
        {days.map((day) => (
          <YStack key={day.date} gap="$2" testID={`${testID}-${day.date}`}>
            <Overline accessibilityRole="header">{day.label}</Overline>
            <YStack gap="$4">
              {day.entries.map((entry) => (
                <YStack key={entry.id} gap="$1" testID={`${testID}-${entry.id}`}>
                  <Body fontWeight="600">{entry.title}</Body>
                  <Supporting>{entry.line}</Supporting>
                </YStack>
              ))}
            </YStack>
          </YStack>
        ))}
      </YStack>
    </RecordShell>
  )
}
