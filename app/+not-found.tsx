import { Stack, useRouter } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import { ReportBugAction } from '../components/feedback'
import {
  ActionButton,
  Display,
  Supporting,
  SystemThemeProvider,
  useSystemRoles,
} from '../components/system'
import { useSportScheme } from '../hooks/useSportScheme'
import { DEFAULT_SPORT } from '../lib/sportTokens'

/**
 * Unknown route, an instrument screen (DESIGN.md). The native header is
 * hidden (its back button showed a route-group name like "(reassessment)" and
 * its content sat under the status bar), so the screen lays itself out inside
 * the safe area.
 */
export default function NotFoundScreen() {
  const scheme = useSportScheme()

  return (
    <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
      <Stack.Screen options={{ headerShown: false }} />
      <NotFoundBody />
    </SystemThemeProvider>
  )
}

function NotFoundBody() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()

  return (
    <YStack
      testID="not-found"
      flex={1}
      bg={roles.instrumentBackground}
      justify="center"
      gap="$5"
      px="$4"
      pt={insets.top + 16}
      pb={insets.bottom + 16}
    >
      <YStack gap="$2">
        <Display>Page not found</Display>
        <Supporting>This link doesn't lead anywhere in the app.</Supporting>
      </YStack>
      <ActionButton label="Go to the app" onPress={() => router.replace('/')} />
      <YStack items="center">
        <ReportBugAction screen="not_found" />
      </YStack>
    </YStack>
  )
}
