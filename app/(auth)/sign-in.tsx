import React from 'react'
import * as WebBrowser from 'expo-web-browser'
import { PublicOnlyRoute } from '../../components/AuthGuard'
import { SignInScreen } from '../../components/screens/onboarding/SignInScreen'
import { useEmailCodeSignIn } from '../../hooks/useEmailCodeSignIn'
import { useSportScheme } from '../../hooks/useSportScheme'
import { isAppleSignInEnabled } from '../../lib/appleSignIn'

// Completes a pending web OAuth popup (Google/Apple) when the app loads.
// This line lived here before the redesign; it stays so that behaviour does not change.
WebBrowser.maybeCompleteAuthSession()

export default function SignInPage() {
  const scheme = useSportScheme()
  const {
    error,
    isSubmitting,
    sendCode,
    verifyCode,
    resendCode,
    continueWithGoogle,
    continueWithApple,
    buildPlanInstead,
  } = useEmailCodeSignIn()

  return (
    <PublicOnlyRoute>
      <SignInScreen
        testID="sign-in"
        scheme={scheme}
        initialError={error}
        isSubmitting={isSubmitting}
        onSendCode={sendCode}
        onVerifyCode={verifyCode}
        onResendCode={resendCode}
        onContinueWithGoogle={continueWithGoogle}
        // Same gate as the First Run's save sheet: EXPO_PUBLIC_APPLE_SIGN_IN=1.
        onContinueWithApple={isAppleSignInEnabled() ? continueWithApple : undefined}
        onBuildPlanInstead={buildPlanInstead}
      />
    </PublicOnlyRoute>
  )
}
