import { useContext } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { sportTheme } from '../../lib/sportTokens'
import { LaunchContext } from './LaunchContext'

// The launch is drawn on Basketball Chalkboard (DESIGN.md, Splash), so a
// screen still deciding where to go keeps that ground instead of flashing
// another colour between the launch and the athlete's screen.
const board = sportTheme('basketball', 'chalkboard')

/**
 * The plain launch ground with a spinner, for a route that is still waiting
 * on sign-in or the athlete's plan. While the launch art covers the screen,
 * the spinner stays hidden under it.
 */
export function LoadingGround({ testID }: { testID?: string }) {
  const launching = useContext(LaunchContext)

  return (
    <View
      testID={testID}
      accessibilityLabel="Loading"
      style={{
        flex: 1,
        justifyContent: 'center',
        backgroundColor: board.instrumentBackground.hex,
      }}
    >
      {!launching && <ActivityIndicator size="large" color={board.marker.hex} />}
    </View>
  )
}
