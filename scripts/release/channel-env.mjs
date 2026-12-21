// What eas.json says about the builds on an update channel. Shared by plan, trigger-build and
// ota:publish. In its own file because ota:publish imports plan while it is still running, so
// plan must not import ota:publish back: the two would wait on each other forever.

/**
 * The build profile that listens on a channel, with the env its builds were
 * made with, the EAS environment its stored variables come from (a profile
 * not named after one, like testflight, says so with `environment`), and
 * whether its builds go to the App Store side (TestFlight), not internal.
 */
export function profileForChannel(easJson, channel) {
  const found = Object.entries(easJson.build).find(([, profile]) => profile.channel === channel)
  if (!found) throw new Error(`No eas.json build profile uses the channel "${channel}"`)
  const [name, profile] = found
  if (!profile.env?.EXPO_PUBLIC_CONVEX_URL) {
    throw new Error(`eas.json profile "${name}" has no EXPO_PUBLIC_CONVEX_URL`)
  }
  return {
    name,
    env: profile.env,
    environment: profile.environment ?? name,
    store: profile.distribution !== 'internal',
  }
}

/**
 * The env a channel's builds resolve their runtime version with: their own eas.json values.
 * app.config.ts drops the Apple entitlement unless EXPO_PUBLIC_APPLE_SIGN_IN is 1, so without
 * them the fingerprint is another build's: an update would go to old builds and miss the current ones.
 */
export function runtimeEnv(easJson, channel, base = process.env) {
  return { ...base, ...profileForChannel(easJson, channel).env, EXPO_NO_DOTENV: '1' }
}
