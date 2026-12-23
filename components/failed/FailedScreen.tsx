import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import { useRememberedSport } from '../../hooks/useRememberAthleteSport'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import type { SportSlug } from '../../lib/sportTokens'
import { useReportBug } from '../feedback/BugAction'
import { ActionButton, Display, Supporting, TextAction, useSystemRoles } from '../system'
import { BrokenKit } from './BrokenKit'
import { FIX_SHOWS_MS, UNDER_FLOOR } from './brokenKitProps'

export interface FailedScreenProps {
  title: string
  message: string
  onRetry: () => void
  /** The way out, where the screen has no tab bar. */
  leave?: { label: string; onPress: () => void; testID?: string }
  /** Something is under this, such as a tab bar, that already clears the home indicator. */
  hasFooter?: boolean
  testID: string
  children?: ReactNode
}

/** The floor the kit stands on, above the words. */
const ART_GAP = 34

/** Before the app knows the athlete's sport: every athlete here lifts. */
const NO_SPORT: SportSlug = 'general-fitness'

/**
 * A screen that couldn't load: the athlete's own kit, broken, over what
 * happened and what to do. "Try again" mends the kit, then tries. Under Reduce
 * Motion it tries at once.
 */
export function FailedScreen({
  title,
  message,
  onRetry,
  leave,
  hasFooter = false,
  testID,
  children,
}: FailedScreenProps) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const reduced = useReducedMotion()
  const focused = useScreenFocused()
  const sport = useRememberedSport() ?? NO_SPORT
  const reportBug = useReportBug('error')
  const [board, setBoard] = useState({ width: 0, height: 0 })
  const [fixing, setFixing] = useState(false)
  // Unknown Reduce Motion (native's first tick) counts as reduced
  const still = !focused || reduced !== false

  // `role="alert"` speaks up in the browser only
  useEffect(() => {
    if (focused && Platform.OS !== 'web') {
      AccessibilityInfo.announceForAccessibility(`${title}. ${message}`)
    }
  }, [focused, title, message])

  const retry = useRef(onRetry)
  useEffect(() => {
    retry.current = onRetry
  }, [onRetry])
  useEffect(() => {
    if (!fixing) return
    const timer = setTimeout(() => {
      setFixing(false)
      retry.current()
    }, FIX_SHOWS_MS)
    return () => clearTimeout(timer)
  }, [fixing])

  return (
    <YStack
      flex={1}
      testID={testID}
      bg={roles.instrumentBackground}
      pt={insets.top + 16}
      pb={hasFooter ? '$4' : insets.bottom + 16}
    >
      <YStack
        flex={1}
        mb={ART_GAP - UNDER_FLOOR}
        testID={`${testID}-art`}
        onLayout={({ nativeEvent: { layout } }) => {
          const width = Math.round(layout.width)
          const height = Math.round(layout.height)
          if (width !== board.width || height !== board.height) setBoard({ width, height })
        }}
      >
        {board.width > 0 && board.height > 0 ? (
          <BrokenKit
            sport={sport}
            scheme={roles.scheme}
            width={board.width}
            height={board.height}
            ground={roles.instrumentBackground}
            fixing={fixing}
            still={still}
          />
        ) : null}
      </YStack>
      <YStack px="$4" gap="$5">
        <YStack gap="$2" items="center" role="alert">
          <Display text="center">{title}</Display>
          <Supporting text="center" maxW={280}>
            {message}
          </Supporting>
          {children}
        </YStack>
        <YStack gap="$1" items="center">
          <ActionButton
            label={fixing ? 'Trying again' : 'Try again'}
            loading={fixing}
            onPress={() => (still ? onRetry() : setFixing(true))}
            testID={`${testID}-retry`}
          />
          {leave ? (
            <YStack>
              <TextAction label={leave.label} onPress={leave.onPress} testID={leave.testID} />
            </YStack>
          ) : null}
          {reportBug ? (
            <YStack>
              <TextAction
                label="Report a bug"
                onPress={reportBug}
                testID={`${testID}-report-bug`}
              />
            </YStack>
          ) : null}
        </YStack>
      </YStack>
    </YStack>
  )
}
