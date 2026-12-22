import type { ReactNode } from 'react'
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { ReplayMask } from './ReplayMask'

/**
 * Keeps a whole screen, or with `style` a part of one, out of session replays
 * (ADR 0005 / S4). The route gate
 * already stops recording here (lib/analyticsRoutes.ts). This covers the frames
 * around the switch, while a screen slides in or a stop is on its way.
 *
 * Web renders `data-ph-no-capture="true"`. PostHog ignores that attribute by
 * itself: WEB_REPLAY_PRIVACY.blockSelector (lib/webReplayPrivacy.ts) is what
 * makes its recorder leave the subtree out.
 */
export function ReplayExcludedSurface({
  children,
  style = styles.fill,
}: {
  children: ReactNode
  /** Default: fills its parent. */
  style?: StyleProp<ViewStyle>
}) {
  if (Platform.OS !== 'web') {
    return <ReplayMask style={style}>{children}</ReplayMask>
  }

  return (
    <View style={style} {...({ dataSet: { phNoCapture: 'true' } } as Record<string, unknown>)}>
      {children}
    </View>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })
