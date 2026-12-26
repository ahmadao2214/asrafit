import { useContext, type ReactNode } from 'react'
import { YStack } from 'tamagui'
import { useSportScheme } from '../../hooks/useSportScheme'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../lib/sportTokens'
import { ReplayExcludedSurface } from '../ReplayExcludedSurface'
import {
  Supporting,
  SystemSheet,
  SystemThemeContext,
  SystemThemeProvider,
  TextAction,
} from '../system'

export interface FeedbackSheetFrameProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  subtitle?: string
  /** The athlete's sport. Falls back to the surrounding system theme, then the default sport. */
  sport?: Sport | string
  /** Falls back to the surrounding system theme, then the device scheme. */
  scheme?: Scheme
  defaultSnapPoint?: number
  keyboardSnapPoint?: number
  /** Keep the typed line and Send above the keyboard (#388, #440). Off for the Settings sheets. */
  revealFocusedInput?: boolean
  dismissOnSnapToBottom?: boolean
  testID?: string
  children: ReactNode
}

/**
 * The shared sheet for the feedback flows (and the Settings sheets), on the
 * system sheet: `instrumentBackground` ground, words-colour grab and title,
 * and Close as text in the words. Keyboard-aware per AGENTS.md: SystemSheet
 * raises the snap point while the keyboard shows and scrolls with
 * `keyboardShouldPersistTaps="handled"` above the bottom inset. What the
 * athlete types is kept out of web session replays.
 */
export function FeedbackSheetFrame({
  open,
  onOpenChange,
  title,
  subtitle,
  sport,
  scheme,
  defaultSnapPoint = 72,
  keyboardSnapPoint = 92,
  revealFocusedInput = false,
  dismissOnSnapToBottom,
  testID,
  children,
}: FeedbackSheetFrameProps) {
  const ctx = useContext(SystemThemeContext)
  const deviceScheme = useSportScheme()
  const resolvedSport = sport ?? ctx?.sport ?? DEFAULT_SPORT
  const resolvedScheme = scheme ?? ctx?.scheme ?? deviceScheme

  // The sheet renders through a portal, which drops React context on native,
  // so the theme provider goes inside it, and the header action gets the
  // sport and scheme directly.
  return (
    <SystemSheet
      open={open}
      onOpenChange={onOpenChange}
      sport={resolvedSport}
      scheme={resolvedScheme}
      title={title}
      snapPoints={[defaultSnapPoint]}
      keyboardSnapPoints={[keyboardSnapPoint]}
      revealFocusedInput={revealFocusedInput}
      dismissOnSnapToBottom={dismissOnSnapToBottom}
      testID={testID ? `${testID}-sheet` : undefined}
      headerAction={
        <TextAction
          label="Close"
          sport={resolvedSport}
          scheme={resolvedScheme}
          onPress={() => onOpenChange(false)}
          testID={testID ? `${testID}-close` : undefined}
        />
      }
    >
      <SystemThemeProvider sport={resolvedSport} scheme={resolvedScheme}>
        <ReplayExcludedSurface>
          <YStack testID={testID} gap="$4">
            {subtitle ? (
              <Supporting testID={testID ? `${testID}-subtitle` : undefined}>{subtitle}</Supporting>
            ) : null}
            {children}
          </YStack>
        </ReplayExcludedSurface>
      </SystemThemeProvider>
    </SystemSheet>
  )
}
