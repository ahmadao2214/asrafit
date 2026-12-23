import { useContext } from 'react'
import { View } from 'react-native'
import { DEFAULT_SPORT, sportTheme } from '../../lib/sportTokens'
import { LoadingScreen } from '../loading'
import { LaunchContext } from './LaunchContext'

/**
 * The shared loading screen for a route that is still waiting on sign-in or
 * the athlete's plan. The launch is drawn on Basketball Chalkboard (DESIGN.md,
 * Splash), so this keeps that ground instead of flashing another colour between
 * the launch and the athlete's screen. While the launch art covers the screen
 * there is only the ground under it.
 */
export function LoadingGround({ testID }: { testID?: string }) {
  const launching = useContext(LaunchContext)

  if (!launching) {
    return <LoadingScreen sport={DEFAULT_SPORT} scheme="chalkboard" testID={testID} />
  }
  return (
    <View
      testID={testID}
      accessibilityLabel="Loading"
      style={{
        flex: 1,
        backgroundColor: sportTheme(DEFAULT_SPORT, 'chalkboard').instrumentBackground.hex,
      }}
    />
  )
}
