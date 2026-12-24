import { useClerk, useUser } from '@clerk/clerk-expo'
import { useRouter, type Href } from 'expo-router'
import { useRef } from 'react'
import { SplashScreen } from '../../components/screens/onboarding'
import { ClearFirstRunStage } from '../../components/screens/onboarding/FirstRunStage'
import { useReachStep } from '../../hooks/useFirstRunScreens'
import { useSportScheme } from '../../hooks/useSportScheme'

/**
 * Where an athlete without a program opens: the splash, with the promise, one
 * button into the questions, and a way in for an athlete who has an account.
 *
 * An athlete can also land here signed in, when the account has no program
 * yet. Sign-in sends a signed-in account straight back here, so "I have an
 * account" would only flash (#352). They get "Use a different account"
 * instead, which signs out, as the save sheet's does; this screen then
 * offers "I have an account". It doesn't open sign-in itself: as the session
 * ends the root redirects here again and would undo that. Their own account
 * still gets a plan through "Choose your sport" ("Save to this account").
 */
export default function FirstRunOpening() {
  const router = useRouter()
  const scheme = useSportScheme()
  const advance = useReachStep('promise')
  const { user } = useUser()
  const clerk = useClerk()
  const signingOut = useRef(false)

  const signOutForAnotherAccount = async () => {
    if (signingOut.current) return
    signingOut.current = true
    try {
      await clerk.signOut()
    } catch (error) {
      console.error('Could not sign out to use a different account', error)
    } finally {
      signingOut.current = false
    }
  }

  return (
    <>
      <ClearFirstRunStage />
      <SplashScreen
        scheme={scheme}
        primaryAction={{
          label: 'Choose your sport',
          onPress: () => advance('sport'),
          testID: 'first-run-start',
        }}
        secondaryAction={
          user
            ? {
                label: 'Use a different account',
                onPress: () => void signOutForAnotherAccount(),
                testID: 'first-run-switch-account',
              }
            : {
                label: 'I have an account',
                onPress: () => router.push('/(auth)/sign-in' as Href),
                testID: 'first-run-sign-in',
              }
        }
        testID="first-run-promise"
      />
    </>
  )
}
