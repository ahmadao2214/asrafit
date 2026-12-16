// The fingerprint is the app's runtime version (app.json): an over-the-air update only reaches
// builds whose native code matches. See docs/BUILDS.md.
//
// app.config.ts fills the Sentry plugin's options from build-time variables. An EAS build has them
// and a laptop doesn't, so they would give the same commit two fingerprints and no update would
// ever reach a phone. They only say where source maps go, so leave those four out. Any
// other Sentry option can change the native app and still counts.
const SENTRY_PLUGIN = '@sentry/react-native/expo'
const SENTRY_UPLOAD_OPTIONS = ['url', 'organization', 'project', 'disableAutoUpload']

function withoutUploadOptions(plugin) {
  if (!Array.isArray(plugin) || plugin[0] !== SENTRY_PLUGIN) return plugin
  const kept = Object.entries(plugin[1] ?? {}).filter(
    ([name]) => !SENTRY_UPLOAD_OPTIONS.includes(name)
  )
  return kept.length > 0 ? [SENTRY_PLUGIN, Object.fromEntries(kept)] : SENTRY_PLUGIN
}

function withoutSentryUpload(contents) {
  const config = JSON.parse(contents)
  if (!Array.isArray(config.plugins)) return contents
  return JSON.stringify({ ...config, plugins: config.plugins.map(withoutUploadOptions) })
}

/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  // The library's default ('balanced') skips, plus scripts and .gitignore: neither reaches the
  // native app, and a new npm script shouldn't cost an iOS build. An `eas-build-*` hook would
  // change the native app, so drop PackageJsonScriptsAll if one is ever added.
  sourceSkips: [
    'PackageJsonAndroidAndIosScriptsIfNotContainRun',
    'ExpoConfigVersions',
    'ExpoConfigRuntimeVersionIfString',
    'EasJson',
    'Easignore',
    'AutolinkingConfigPaths',
    'PackageJsonScriptsAll',
    'GitIgnore',
  ],
  fileHookTransform(source, chunk) {
    if (source.type !== 'contents' || source.id !== 'expoConfig' || chunk == null) return chunk
    return withoutSentryUpload(chunk.toString())
  },
}
