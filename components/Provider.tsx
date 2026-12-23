import { TamaguiProvider, type TamaguiProviderProps } from 'tamagui'
import { ToastProvider, ToastViewport } from '@tamagui/toast'
import { ClerkProvider, useAuth } from '@clerk/clerk-expo'
import { tokenCache } from '@clerk/clerk-expo/token-cache'
import { ConvexReactClient } from 'convex/react'
import { ConvexProviderWithClerk } from 'convex/react-clerk'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { CurrentToast } from './CurrentToast'
import { SentryAthleteSync } from './SentryAthleteSync'
import { useAppColorScheme } from '../hooks/useAppearancePreference'
import { config } from '../tamagui.config'

// Create the Convex client ONCE outside the component to prevent re-creation on every render
const convexUrl = process.env.EXPO_PUBLIC_CONVEX_URL
if (!convexUrl) {
  console.error('❌ EXPO_PUBLIC_CONVEX_URL is not defined!')
}
const convexClient = new ConvexReactClient(convexUrl!, {
  unsavedChangesWarning: false,
})

export function Provider({ children, ...rest }: Omit<TamaguiProviderProps, 'config'>) {
  const colorScheme = useAppColorScheme()

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <TamaguiProvider
          config={config}
          defaultTheme={colorScheme}
          {...rest}
        >
          <ToastProvider
            swipeDirection="horizontal"
            duration={6000}
            native={[
              // uncomment the next line to do native toasts on mobile. NOTE: it'll require you making a dev build and won't work with Expo Go
              // 'mobile'
            ]}
          >
            <ClerkProvider
              publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY!}
              tokenCache={tokenCache}
            >
              <SentryAthleteSync />
              <ConvexProviderWithClerk client={convexClient} useAuth={useAuth}>
                {children}
              </ConvexProviderWithClerk>
            </ClerkProvider>
            <CurrentToast />
            <ToastViewport top="$8" left={0} right={0} pointerEvents="box-none" />
          </ToastProvider>
        </TamaguiProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  )
}
