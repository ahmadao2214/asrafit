import { Platform } from 'react-native'

/**
 * Returning sign-in and the First Run save sheet both show Sign in with Apple
 * on iPhone when the build sets EXPO_PUBLIC_APPLE_SIGN_IN=1. The checked-in
 * profiles keep it off pending #304. Both go through Clerk SSO (`oauth_apple`),
 * so Apple must be enabled on the Clerk instance the build talks to.
 *
 * iPhone only: App Review Guideline 4.8 asks for it there, and Android and the
 * web would need Apple's Services ID and return URLs set up first. Other
 * platforms keep Google and email codes.
 *
 * A function, not a constant, so a test can set the variable before reading
 * it. Expo still inlines `process.env.EXPO_PUBLIC_*` at build time.
 */
export function isAppleSignInEnabled(os: typeof Platform.OS = Platform.OS): boolean {
  return os === 'ios' && process.env.EXPO_PUBLIC_APPLE_SIGN_IN === '1'
}
