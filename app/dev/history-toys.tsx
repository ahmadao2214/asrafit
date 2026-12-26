import { Redirect, Stack, useLocalSearchParams } from 'expo-router'
import { HistoryEmptyScreen } from '../../components/screens/record/HistoryEmptyScreen'
import { useSportScheme } from '../../hooks/useSportScheme'

/**
 * Development only: History before the first workout, for any sport, or one
 * position in it. `?sport=martial-arts&position=striking&scheme=whiteboard`. It sits outside the route groups, so no
 * auth guard applies; release builds send it to the root.
 */
export default function HistoryToysDevRoute() {
  if (!__DEV__) return <Redirect href="/" />
  return <HistoryToysDevScreen />
}

function HistoryToysDevScreen() {
  const {
    sport = 'general-fitness',
    position,
    scheme,
  } = useLocalSearchParams<{
    sport?: string
    position?: string
    scheme?: string
  }>()
  const deviceScheme = useSportScheme()
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <HistoryEmptyScreen
        sport={sport}
        position={position}
        scheme={scheme === 'whiteboard' || scheme === 'chalkboard' ? scheme : deviceScheme}
      />
    </>
  )
}
