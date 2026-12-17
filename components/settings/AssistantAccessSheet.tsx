import { YStack } from 'tamagui'
import { ReplayExcludedSurface } from '../ReplayExcludedSurface'
import { FeedbackError } from '../feedback/FeedbackParts'
import {
  ActionButton,
  Body,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
} from '../system'
import { ASSISTANT_DISCLOSURE } from '../../lib/assistantAccess'
import type { Scheme, Sport } from '../../lib/sportTokens'

export interface AssistantAccessSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onAllow: () => void
  saving?: boolean
  error?: string | null
  sport: Sport | string
  scheme: Scheme
}

/**
 * Asks before any assistant can read the program: what it reads and changes,
 * who receives it, and how to stop. Every way out except Allow access saves
 * nothing.
 */
export function AssistantAccessSheet({
  open,
  onOpenChange,
  onAllow,
  saving = false,
  error,
  sport,
  scheme,
}: AssistantAccessSheetProps) {
  return (
    <SystemSheet
      open={open}
      onOpenChange={onOpenChange}
      sport={sport}
      scheme={scheme}
      title="Let an AI assistant in?"
      snapPoints={[85]}
      keyboardSnapPoints={[85]}
      testID="assistant-access-sheet"
      headerAction={
        <TextAction
          // After Allow is pressed, closing the sheet doesn't take the yes back
          label={saving ? 'Close' : 'Not now'}
          sport={sport}
          scheme={scheme}
          onPress={() => onOpenChange(false)}
          testID="assistant-access-decline"
        />
      }
    >
      {/* Inside the sheet: its portal drops React context on native */}
      <SystemThemeProvider sport={sport} scheme={scheme}>
        <ReplayExcludedSurface>
          <YStack gap="$4" testID="assistant-access">
            {ASSISTANT_DISCLOSURE.map(({ id, heading, body }) => (
              <YStack key={id} gap="$1" testID={`assistant-access-${id}`}>
                <Body fontWeight="600">{heading}</Body>
                <Supporting>{body}</Supporting>
              </YStack>
            ))}
            {error ? <FeedbackError testID="assistant-access-error">{error}</FeedbackError> : null}
            <ActionButton
              label="Allow access"
              loading={saving}
              loadingLabel="Saving..."
              disabled={saving}
              onPress={onAllow}
              testID="assistant-access-allow"
            />
          </YStack>
        </ReplayExcludedSurface>
      </SystemThemeProvider>
    </SystemSheet>
  )
}
