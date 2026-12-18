import type { ConfigContext, ExpoConfig } from 'expo/config'

const sentryOrg = process.env.SENTRY_ORG?.trim() || undefined
const sentryProject = process.env.SENTRY_PROJECT?.trim() || undefined
const sentryUrl = process.env.SENTRY_URL?.trim() || 'https://sentry.io/'
const hasUploadCredentials = Boolean(
  process.env.SENTRY_AUTH_TOKEN?.trim() && sentryOrg && sentryProject
)
const disableAutoUpload = process.env.SENTRY_DISABLE_AUTO_UPLOAD === 'true' || !hasUploadCredentials

const sentryPluginOptions: Record<string, unknown> = {
  url: sentryUrl,
  disableAutoUpload,
  ...(sentryOrg ? { organization: sentryOrg } : {}),
  ...(sentryProject ? { project: sentryProject } : {}),
}

const APPLE_SIGN_IN_ENTITLEMENT = 'com.apple.developer.applesignin'

/**
 * The iOS config with the Sign in with Apple entitlement only when the build
 * offers it (EXPO_PUBLIC_APPLE_SIGN_IN=1, see lib/appleSignIn.ts). A build that
 * asks for the entitlement needs a provisioning profile with the capability;
 * the App Store profile doesn't have it yet (#304), so TestFlight build 80
 * failed on it. Expo reads the variable from the build profile's env.
 */
export function iosConfig(
  ios: ExpoConfig['ios'],
  appleSignIn = process.env.EXPO_PUBLIC_APPLE_SIGN_IN
) {
  if (!ios?.entitlements || appleSignIn === '1') return ios
  const { [APPLE_SIGN_IN_ENTITLEMENT]: _dropped, ...entitlements } = ios.entitlements
  return { ...ios, entitlements }
}

/**
 * Dynamic Expo config layered on top of app.json.
 *
 * Keeps static app.json intact for scripts that read it directly, while wiring
 * @sentry/react-native/expo behind build-time environment variables so native
 * builds succeed cleanly before Sentry credentials are provisioned and
 * automatically upload iOS dSYMs + JS/Hermes source maps once SENTRY_AUTH_TOKEN,
 * SENTRY_ORG, and SENTRY_PROJECT are configured in EAS secrets/env vars.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const existingPlugins = config.plugins ?? []
  const hasSentryPlugin = existingPlugins.some((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin
    return name === '@sentry/react-native/expo' || name === '@sentry/react-native'
  })

  return {
    ...config,
    name: config.name ?? 'AsraFit',
    slug: config.slug ?? 'asra-fit',
    ios: iosConfig(config.ios),
    plugins: hasSentryPlugin
      ? existingPlugins
      : [...existingPlugins, ['@sentry/react-native/expo', sentryPluginOptions]],
  }
}
