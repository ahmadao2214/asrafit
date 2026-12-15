/**
 * Returning sign-in and the First Run save sheet both show Sign in with Apple
 * when the build enables EXPO_PUBLIC_APPLE_SIGN_IN=1. Enable Apple in Clerk
 * and the Apple Developer account before turning it on.
 *
 * A function, not a constant, so a test can set the variable before reading
 * it. Expo still inlines `process.env.EXPO_PUBLIC_*` at build time.
 */
export function isAppleSignInEnabled(): boolean {
  return process.env.EXPO_PUBLIC_APPLE_SIGN_IN === '1'
}
