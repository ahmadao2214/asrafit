import { Redirect } from 'expo-router'
import { useContext } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { LaunchContext } from '../components/launch/LaunchContext'
import { sportTheme } from '../lib/sportTokens'
import { useFirstRunAccount } from '../hooks/useFirstRunEntryGuard'
import { useFirstRunDraft } from '../hooks/useFirstRunDraft'
import { rootRoute } from '../lib/firstRunRoutes'

const board = sportTheme('basketball', 'chalkboard')

/**
 * Where the app opens. Signed-in athletes with a program go to their tabs;
 * everyone else goes to the First Run at the step they last reached. See
 * `lib/firstRunRoutes.ts`.
 */
export default function IndexPage() {
  const launching = useContext(LaunchContext)
  const account = useFirstRunAccount()
  const { draft } = useFirstRunDraft()

  const route = rootRoute({
    ...account,
    lastStep: draft?.lastStep ?? null,
  })

  if (!route) {
    return (
      <View
        testID="root-loading"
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

  return <Redirect href={route} />
}
