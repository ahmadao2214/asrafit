import React, { useEffect, useMemo, type ReactNode } from 'react'
import { AccessibilityInfo, Platform } from 'react-native'
import {
  SafeAreaInsetsContext,
  useSafeAreaInsets,
  type EdgeInsets,
} from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import { OfflineLineContext, useOffline } from '../hooks/useOffline'
import { useSportScheme } from '../hooks/useSportScheme'
import { OFFLINE_LINE } from '../lib/saveMessages'
import { DEFAULT_SPORT } from '../lib/sportTokens'
import { Divider, Supporting, SystemThemeProvider, useSystemRoles } from './system'

function OfflineLine({ offline, top }: { offline: boolean; top: number }) {
  const roles = useSystemRoles()
  const web = Platform.OS === 'web'
  // iOS has no live regions, so it is told
  useEffect(() => {
    if (offline && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(OFFLINE_LINE)
  }, [offline])
  return (
    // Always mounted, so web and Android have a live region for the line to appear in
    <YStack
      bg={roles.instrumentBackground}
      role={web ? 'status' : undefined}
      accessibilityLiveRegion={web ? undefined : 'polite'}
    >
      {offline ? (
        <>
          <YStack pt={top + 6} pb="$1.5" px="$4">
            <Supporting opacity={1} text="center" testID="offline-line">
              {OFFLINE_LINE}
            </Supporting>
          </YStack>
          <Divider sport={DEFAULT_SPORT} scheme={roles.scheme} />
        </>
      ) : null}
    </YStack>
  )
}

/**
 * The app's one word on the connection (#348): a quiet line above every
 * screen while it is offline, gone when it is back. It pushes the screens down
 * rather than covering them, so no control hides under it. It stands under the
 * status bar, so the screens below it no longer leave room for that.
 */
export function OfflineFrame({ children }: { children: ReactNode }) {
  const offline = useOffline()
  const scheme = useSportScheme()
  const insets = useSafeAreaInsets()
  const below = useMemo<EdgeInsets>(
    () => (offline ? { ...insets, top: 0 } : insets),
    [offline, insets]
  )
  return (
    <YStack flex={1}>
      <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
        <OfflineLine offline={offline} top={insets.top} />
      </SystemThemeProvider>
      <SafeAreaInsetsContext.Provider value={below}>
        <OfflineLineContext.Provider value={offline}>
          <YStack flex={1}>{children}</YStack>
        </OfflineLineContext.Provider>
      </SafeAreaInsetsContext.Provider>
    </YStack>
  )
}
