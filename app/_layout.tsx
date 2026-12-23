import '../tamagui-web.css'

import { useMemo, useState } from 'react'
import { View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useFonts } from 'expo-font'
import { DarkTheme, DefaultTheme, ThemeProvider, SplashScreen, Stack } from 'expo-router'
import { LaunchBoundary } from '../components/launch/LaunchBoundary'
import { initSentry } from '../lib/sentry'
import { OBSERVE_FILTERED_PARAMS } from '../lib/observe'
import { configureObserve, wrapObserveRoot } from '../lib/observeRuntime'
import { useAppColorScheme } from '../hooks/useAppearancePreference'
import { primeReducedMotion } from '../hooks/useReducedMotion'
import { sportTheme } from '../lib/sportTokens'

// Initialize crash reporting before any layout or route renders (no-op until DSN is set).
initSentry()

// Expo Observe: per-route render timings. It sends nothing until consent is
// granted (lib/observe.ts). Must run before any screen mounts. Sentry owns
// errors: it scrubs them first (lib/sentry.ts), and Observe would not. A no-op
// in Expo Go and older builds, which lack Observe (lib/observeRuntime.ts).
configureObserve({
  errorHandlingEnabled: false,
  integrations: { 'expo-router': { filteredParams: OBSERVE_FILTERED_PARAMS } },
})

// Learn the Reduce Motion setting while the splash is up, so screens know it
// on their first render.
primeReducedMotion()

// Import Google Fonts
import { BebasNeue_400Regular } from '@expo-google-fonts/bebas-neue'
import {
  BarlowCondensed_600SemiBold,
  BarlowCondensed_700Bold,
  BarlowCondensed_800ExtraBold,
} from '@expo-google-fonts/barlow-condensed'
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans'

export {
  // Catch any errors thrown by the Layout component and report them to Sentry.
  RootErrorBoundary as ErrorBoundary,
} from '../components/RootErrorBoundary'

export const unstable_settings = {
  // Ensure that reloading on any route goes through the index route for proper auth flow
  initialRouteName: 'index',
}

// Keep the native ground until the matching root view has a layout.
SplashScreen.preventAutoHideAsync()
const launchGround = sportTheme('basketball', 'chalkboard').instrumentBackground.hex

function RootLayout() {
  const [laidOut, setLaidOut] = useState(false)
  const [fontsLoaded, fontError] = useFonts({
    // Display font - Bebas Neue for headers
    BebasNeue: BebasNeue_400Regular,

    // Redesign display font - Barlow Condensed (tamagui.config.ts `display`)
    BarlowCondensedSemiBold: BarlowCondensed_600SemiBold,
    BarlowCondensedBold: BarlowCondensed_700Bold,
    BarlowCondensedExtraBold: BarlowCondensed_800ExtraBold,
    // Body font - Plus Jakarta Sans for all UI text
    PlusJakartaSans: PlusJakartaSans_400Regular,
    PlusJakartaSansMedium: PlusJakartaSans_500Medium,
    PlusJakartaSansSemiBold: PlusJakartaSans_600SemiBold,
    PlusJakartaSansBold: PlusJakartaSans_700Bold,

    // Keep Inter as fallback for Tamagui internals
    Inter: require('@tamagui/font-inter/otf/Inter-Medium.otf'),
    InterBold: require('@tamagui/font-inter/otf/Inter-Bold.otf'),
  })

  // The chalk drawing has no text. Load fonts in parallel and gate only the screens.
  const screensReady = fontsLoaded || !!fontError

  return (
    <View style={{ flex: 1, backgroundColor: launchGround }} onLayout={() => setLaidOut(true)}>
      <LaunchBoundary laidOut={laidOut} hideNative={SplashScreen.hide}>
        {screensReady ? <RootLayoutNav /> : null}
      </LaunchBoundary>
    </View>
  )
}

// Measures Time to First Render. Time to Interactive is marked in LaunchBoundary.
export default wrapObserveRoot(RootLayout)

function RootLayoutNav() {
  // Evaluate the screen dependencies after the launch surface has mounted.
  const { Provider } = require('../components/Provider') as typeof import('../components/Provider')
  const { BugReportProvider } =
    require('../components/feedback/BugReportProvider') as typeof import('../components/feedback/BugReportProvider')
  const { TelemetryLifecycle } =
    require('../components/TelemetryLifecycle') as typeof import('../components/TelemetryLifecycle')
  const { OfflineFrame } =
    require('../components/OfflineFrame') as typeof import('../components/OfflineFrame')
  const colorScheme = useAppColorScheme()
  const navigationTheme = useMemo(() => {
    // React Navigation paints the ground behind every screen and transition.
    // Its stock white and black were the old theme showing between screens.
    const dark = colorScheme === 'dark'
    const base = dark ? DarkTheme : DefaultTheme
    const theme = sportTheme('basketball', dark ? 'chalkboard' : 'whiteboard')
    const words = dark ? theme.chalk.hex : theme.ink.hex
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: theme.marker.hex,
        background: theme.instrumentBackground.hex,
        card: theme.instrumentBackground.hex,
        text: words,
        border: theme.instrumentBackground.hex,
      },
    }
  }, [colorScheme])
  return (
    <Provider>
      <BugReportProvider>
        <ThemeProvider value={navigationTheme}>
          <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
          <TelemetryLifecycle />
          <OfflineFrame>
            <Stack>
              {/* Root redirects must not slide a second screen across the launch art. */}
              <Stack.Screen
                name="(first-run)"
                options={{
                  headerShown: false,
                  animation: 'none',
                }}
              />

              {/* Auth routes (sign in, sign up) */}
              <Stack.Screen
                name="(auth)"
                options={{
                  headerShown: false,
                }}
              />

              {/* Reassessment flow (phase completion check-in) */}
              <Stack.Screen
                name="(reassessment)"
                options={{
                  headerShown: false,
                }}
              />

              {/* Main athlete dashboard */}
              <Stack.Screen
                name="(athlete)"
                options={{
                  headerShown: false,
                  animation: 'none',
                }}
              />

              {/* Index/landing page */}
              <Stack.Screen
                name="index"
                options={{
                  headerShown: false,
                }}
              />
            </Stack>
          </OfflineFrame>
        </ThemeProvider>
      </BugReportProvider>
    </Provider>
  )
}
