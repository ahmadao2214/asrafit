import { useRouter, type Href } from 'expo-router'
import { SplashScreen } from '../../components/screens/onboarding'
import { useReachStep } from '../../hooks/useFirstRunScreens'
import { useSportScheme } from '../../hooks/useSportScheme'
import { STEP_ROUTES } from '../../lib/firstRunRoutes'

/** The First Run's promise, under the wordmark. */
export const FIRST_RUN_PROMISE = "Let's build your plan for this season."

/**
 * Where a signed-out athlete opens: the splash, with the promise, one button
 * into the questions, and a way in for an athlete who has an account.
 */
export default function FirstRunOpening() {
  const router = useRouter()
  const scheme = useSportScheme()
  useReachStep('promise')

  return (
    <SplashScreen
      scheme={scheme}
      tagline={FIRST_RUN_PROMISE}
      primaryAction={{
        label: 'Choose your sport',
        onPress: () => router.push(STEP_ROUTES.sport as Href),
        testID: 'first-run-start',
      }}
      secondaryAction={{
        label: 'I have an account',
        onPress: () => router.push('/(auth)/sign-in' as Href),
        testID: 'first-run-sign-in',
      }}
      testID="first-run-promise"
    />
  )
}
