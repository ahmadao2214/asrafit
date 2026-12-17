import { useRouter, type Href } from 'expo-router'
import { SplashScreen } from '../../components/screens/onboarding'
import { useReachStep } from '../../hooks/useFirstRunScreens'
import { useSportScheme } from '../../hooks/useSportScheme'

/**
 * Where a signed-out athlete opens: the splash, with the promise, one button
 * into the questions, and a way in for an athlete who has an account.
 */
export default function FirstRunOpening() {
  const router = useRouter()
  const scheme = useSportScheme()
  const advance = useReachStep('promise')

  return (
    <SplashScreen
      scheme={scheme}
      primaryAction={{
        label: 'Choose your sport',
        onPress: () => advance('sport'),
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
