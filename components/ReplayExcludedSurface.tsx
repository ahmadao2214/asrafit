import type { ReactNode } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import { ReplayMask } from './ReplayMask'

/**
 * Keeps a whole screen out of session replays (ADR 0005 / S4). The route gate
 * already stops recording here (lib/analyticsRoutes.ts). This covers the frames
 * around the switch, while a screen slides in or a stop is on its way.
 *
 * Web renders `data-ph-no-capture="true"`. PostHog ignores that attribute by
 * itself: WEB_REPLAY_PRIVACY.blockSelector (lib/webReplayPrivacy.ts) is what
 * makes its recorder leave the subtree out.
 */
export function ReplayExcludedSurface({ children }: { children: ReactNode }) {
  if (Platform.OS !== 'web') {
    return <ReplayMask style={styles.fill}>{children}</ReplayMask>
  }

  return (
    <View
      style={styles.fill}
      {...({ dataSet: { phNoCapture: 'true' } } as Record<string, unknown>)}
    >
      {children}
    </View>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
