#!/usr/bin/env node
/**
 * Stops a production build or update that would sign athletes in against the
 * wrong identity setup. See docs/PRODUCTION_AUTH_CUTOVER.md.
 *
 *   bun run release:check-env                      # eas.json's production profile
 *   bun run release:check-env -- --profile preview # another profile
 *   node scripts/release/env-check.mjs --eas-hook  # inside an EAS build (package.json hook)
 *
 * It prints the names of what is wrong, never the values: a publishable key is
 * public, but the report still goes into build logs and chat.
 *
 * As the `eas-build-pre-install` hook it checks the environment the build
 * really has (eas.json env plus EAS environment variables), and only for the
 * production profile, so development, preview and E2E builds are untouched.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

// Verification deployments and placeholders: never an app's backend.
const NOT_APP_BACKENDS = ['modest-kudu-493.convex.cloud', 'wander-fit-e2e.invalid']

/**
 * The Clerk Frontend API host a publishable key points at, or '' when the key
 * isn't one. A key is `pk_<test|live>_` plus base64 of `<host>$`.
 */
export function clerkFrontendApi(publishableKey) {
  const match = /^pk_(test|live)_([A-Za-z0-9+/=_-]+)$/.exec(publishableKey ?? '')
  if (!match) return ''
  let decoded = ''
  try {
    decoded = Buffer.from(match[2], 'base64').toString('utf8')
  } catch {
    return ''
  }
  if (!decoded.endsWith('$')) return ''
  const host = decoded.slice(0, -1)
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) ? host : ''
}

/** `test` or `live` for a Clerk publishable key, or '' when it isn't one. */
export function clerkInstanceKind(publishableKey) {
  return /^pk_(test|live)_/.exec(publishableKey ?? '')?.[1] ?? ''
}

function httpsOriginHost(issuer) {
  try {
    const url = new URL(issuer)
    return issuer === 'https://' + url.host ? url.host : ''
  } catch {
    return ''
  }
}

// Compare the destination even if a peer profile spells its URL differently.
function deploymentHost(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.host.replace(/\.$/, '') : ''
  } catch {
    return ''
  }
}

/**
 * What is wrong with a profile's environment, by name only.
 * `convexIssuer` is the deployment's CLERK_JWT_ISSUER_DOMAIN when the caller
 * has it (`npx convex env get CLERK_JWT_ISSUER_DOMAIN --prod`); the check then
 * proves the app and Convex trust the same Clerk instance.
 */
export function releaseEnvProblems(env, { profile, convexIssuer } = {}) {
  const problems = []
  const key = env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY
  const convexUrl = env.EXPO_PUBLIC_CONVEX_URL
  const frontendApi = clerkFrontendApi(key)

  if (!key) problems.push('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is not set')
  else if (!frontendApi)
    problems.push('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is not a Clerk publishable key')

  const host = httpsOriginHost(convexUrl)
  if (!convexUrl) problems.push('EXPO_PUBLIC_CONVEX_URL is not set')
  else if (!host || !/^[a-z0-9-]+\.convex\.cloud$/.test(host))
    problems.push('EXPO_PUBLIC_CONVEX_URL is not an https://<deployment>.convex.cloud address')
  else if (NOT_APP_BACKENDS.includes(host))
    problems.push('EXPO_PUBLIC_CONVEX_URL is a verification deployment, not the app backend')

  if (profile === 'production') {
    if (key && clerkInstanceKind(key) !== 'live')
      problems.push(
        'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY is a development key (pk_test_), not production (pk_live_)'
      )
    if (frontendApi.endsWith('.accounts.dev') || frontendApi.endsWith('.lcl.dev'))
      problems.push('EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY points at a Clerk development instance')
    if (env.EXPO_PUBLIC_APPLE_SIGN_IN !== '1')
      problems.push(
        'EXPO_PUBLIC_APPLE_SIGN_IN is not 1, so iPhone would offer no Sign in with Apple'
      )
  }

  if (convexIssuer !== undefined) {
    const trusted = httpsOriginHost(convexIssuer)
    if (!trusted) problems.push("Convex's CLERK_JWT_ISSUER_DOMAIN is not set or not a URL")
    else if (frontendApi && trusted !== frontendApi)
      problems.push(
        "Convex's CLERK_JWT_ISSUER_DOMAIN is a different Clerk instance from the app's key"
      )
  }
  return problems
}

/**
 * Convex trusts exactly one Clerk issuer (convex/auth.config.ts), so every
 * profile on one Convex deployment must sign in with the same Clerk instance.
 * Returns a problem for each shared deployment the checked profile is on whose
 * profiles use different Clerk instances: the fix is to give the other
 * instance's profiles their own deployment, never a second trusted issuer.
 *
 * `env` is the checked profile's effective env (eas.json plus EAS environment
 * variables inside a build); the other profiles are read from eas.json. Names
 * only: no key, host or address is printed.
 */
export function sharedBackendProblems(easJson, { profile, env } = {}) {
  const profiles = Object.entries(easJson?.build ?? {}).map(([name, value]) => ({
    name,
    env: name === profile && env ? env : (value?.env ?? {}),
  }))
  if (profile && env && !profiles.some((p) => p.name === profile))
    profiles.push({ name: profile, env })

  const byHost = new Map()
  for (const { name, env: profileEnv } of profiles) {
    const host = deploymentHost(profileEnv.EXPO_PUBLIC_CONVEX_URL)
    const api = clerkFrontendApi(profileEnv.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY)
    if (!host || !api) continue
    byHost.set(host, [...(byHost.get(host) ?? []), { name, api }])
  }
  const problems = []
  for (const group of byHost.values()) {
    if (new Set(group.map((p) => p.api)).size < 2) continue
    if (profile && !group.some((p) => p.name === profile)) continue
    problems.push(
      `profiles ${group.map((p) => p.name).join(' and ')} share a Convex deployment but sign in ` +
        'with different Clerk instances; Convex trusts one issuer, so give each Clerk instance ' +
        'its own Convex deployment (move the development-instance profiles off the production deployment)'
    )
  }
  return problems
}

export function parseArgs(argv) {
  const options = { profile: 'production', easHook: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--eas-hook') options.easHook = true
    else if (arg === '--profile') {
      const value = argv[i + 1]
      if (!value || value.startsWith('--')) throw new Error('--profile needs a value')
      options.profile = value
      i += 1
    } else throw new Error(`Unknown option ${arg}`)
  }
  return options
}

/** Exit code and lines to print, so the CLI is testable without a process. */
export function runCheck({ argv, env, easJson }) {
  const { profile, easHook } = parseArgs(argv)
  const lines = []
  if (easHook) {
    // Only production builds are gated; every other profile builds as before.
    if (env.EAS_BUILD_PROFILE !== 'production') return { code: 0, lines }
    const problems = [
      ...releaseEnvProblems(env, {
        profile: 'production',
        convexIssuer: env.CONVEX_CLERK_ISSUER,
      }),
      ...sharedBackendProblems(easJson, { profile: 'production', env }),
    ]
    if (problems.length === 0)
      return { code: 0, lines: ['Release env: production identity checked.'] }
    return {
      code: 1,
      lines: [
        'Release env: this production build would not use production sign-in.',
        ...problems.map((p) => `- ${p}`),
        'See docs/PRODUCTION_AUTH_CUTOVER.md.',
      ],
    }
  }
  const profileEnv = easJson.build?.[profile]?.env
  if (!profileEnv)
    return { code: 1, lines: [`eas.json has no build profile "${profile}" with env`] }
  const problems = [
    ...releaseEnvProblems(profileEnv, {
      profile,
      convexIssuer: env.CONVEX_CLERK_ISSUER,
    }),
    ...sharedBackendProblems(easJson, { profile, env: profileEnv }),
  ]
  if (problems.length === 0) {
    lines.push(`Release env: eas.json profile "${profile}" checked.`)
    return { code: 0, lines }
  }
  lines.push(`Release env: eas.json profile "${profile}" is not ready.`)
  lines.push(...problems.map((p) => `- ${p}`))
  return { code: 1, lines }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    const easJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'))
    const { code, lines } = runCheck({ argv: process.argv.slice(2), env: process.env, easJson })
    for (const line of lines) (code === 0 ? console.log : console.error)(line)
    process.exit(code)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
}
