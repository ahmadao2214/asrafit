/**
 * Sign in with Apple shows only in a build with EXPO_PUBLIC_APPLE_SIGN_IN=1,
 * once Apple is enabled in Clerk and the Apple Developer account. The same
 * gate as the First Run's save sheet (`APPLE_SIGN_IN_ENABLED` in
 * hooks/useSavePlanSheet.ts).
 *
 * A function, not a constant, so a test can set the variable before reading
 * it. Expo still inlines `process.env.EXPO_PUBLIC_*` at build time.
 */
export function isAppleSignInEnabled(): boolean {
  return process.env.EXPO_PUBLIC_APPLE_SIGN_IN === '1'
}
