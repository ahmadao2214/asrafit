import type { ReactNode } from 'react'
import { Platform, type ViewProps } from 'react-native'
import { replayBuildEnabled } from '../lib/sessionReplayGate'

type SentryModule = typeof import('@sentry/react-native')

/**
 * Hides everything inside it from Sentry's replays on iOS and Android, whatever
 * it draws. Sentry's own masking covers text, images and SVG only, not a WebGPU
 * or Skia canvas.
 *
 * Adds a native view only in a build with the replay switch. Every other build,
 * and web, renders just the children. On web, WEB_REPLAY_PRIVACY hides the same
 * things (lib/webReplayPrivacy.ts).
 */
export function ReplayMask({
  children,
  style,
  pointerEvents,
}: {
  children: ReactNode
  style: ViewProps['style']
  pointerEvents?: ViewProps['pointerEvents']
}) {
  if (Platform.OS === 'web' || !replayBuildEnabled('sentry')) return <>{children}</>
  // Loaded here so the SDK stays out of builds and tests that never mask
  const { Mask } = require('@sentry/react-native') as SentryModule
  return (
    <Mask style={style} pointerEvents={pointerEvents}>
      {children}
    </Mask>
  )
}
