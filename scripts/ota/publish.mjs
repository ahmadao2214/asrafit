#!/usr/bin/env node
/**
 * Publishes an over-the-air update to the app testers already have. See docs/BUILDS.md.
 *
 *   bun run ota:publish --message "What changed" --dry-run
 *   bun run ota:publish --message "What changed"
 *   bun run ota:publish --message "..." --skip-if-superseded   # CI: main moved on, so exit quietly
 *
 * Why not plain `eas update`:
 * - It doesn't read eas.json's `env`, so the app would ship with no backend address.
 * - It publishes even when no build can receive the update.
 * So this takes the env from eas.json, reads the finished bundle, and stops unless a build matches.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { profileForChannel, runtimeEnv } from '../release/channel-env.mjs'
import { releaseEnvProblems, sharedBackendProblems } from '../release/env-check.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PLATFORMS = ['ios', 'android']
// An example address in the Convex library's own error text.
const CONVEX_EXAMPLE_HOST = 'happy-otter-123.convex.cloud'

export function parseArgs(argv) {
  const options = {
    message: '',
    channel: 'production',
    platform: 'ios',
    dryRun: false,
    skipIfSuperseded: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--dry-run') {
      options.dryRun = true
    } else if (arg === '--skip-if-superseded') {
      options.skipIfSuperseded = true
    } else if (['--message', '--channel', '--platform'].includes(arg)) {
      const value = argv[i + 1]
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`)
      options[arg.slice(2)] = value
      i += 1
    } else {
      throw new Error(`Unknown option ${arg}`)
    }
  }
  if (!options.message.trim()) throw new Error('Say what changed with --message "..."')
  if (!PLATFORMS.includes(options.platform)) {
    throw new Error(`--platform is one of ${PLATFORMS.join(', ')}`)
  }
  return options
}

const ENV_MARK = 'OTA_ENV:'

/** The public variables and optional issuer `env:exec` printed, with eas.json's on top, as in an EAS build. */
export function exportEnv(printed, env) {
  const line = printed.split('\n').find((text) => text.startsWith(ENV_MARK))
  if (!line) throw new Error('Could not read the variables stored on EAS')
  const stored = Object.entries(JSON.parse(line.slice(ENV_MARK.length)))
  // EXPO_NO_DOTENV keeps a local .env file, which points at the dev backend, out of the bundle
  return {
    ...Object.fromEntries(
      stored.filter(([name]) => name.startsWith('EXPO_PUBLIC_') || name === 'CONVEX_CLERK_ISSUER')
    ),
    ...env,
    EXPO_NO_DOTENV: '1',
  }
}

/**
 * `eas update` resolves the runtime version again, with the variables stored on EAS over ours. A
 * stored Apple flag that differs from eas.json's would send the update to other builds than the
 * ones checked here.
 */
export function storedFlagProblems(printed, env) {
  const name = 'EXPO_PUBLIC_APPLE_SIGN_IN'
  const line = printed.split('\n').find((text) => text.startsWith(ENV_MARK))
  const stored = line && JSON.parse(line.slice(ENV_MARK.length))[name]
  return stored === undefined || stored === env[name]
    ? []
    : [`the ${name} stored on EAS differs from eas.json's`]
}

/** The bundle `eas update` uploads for a platform, as metadata.json names it. */
export function launchBundle(outputDir, platform) {
  const metadata = JSON.parse(fs.readFileSync(path.join(outputDir, 'metadata.json'), 'utf8'))
  const bundle = metadata.fileMetadata?.[platform]?.bundle
  if (!bundle) throw new Error(`The export has no ${platform} bundle`)
  return fs.readFileSync(path.join(outputDir, bundle))
}

/** What's wrong with an exported bundle, or an empty list. */
export function bundleProblems(bundle, env) {
  const text = bundle.toString('latin1')
  const problems = []
  for (const name of ['EXPO_PUBLIC_CONVEX_URL', 'EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY']) {
    if (!env[name] || !text.includes(env[name])) problems.push(`${name} from eas.json is missing`)
  }
  const backends = new Set(text.match(/[a-z]+-[a-z]+-\d+\.convex\.cloud/g) ?? [])
  backends.delete(CONVEX_EXAMPLE_HOST)
  for (const host of backends) {
    if (!env.EXPO_PUBLIC_CONVEX_URL?.includes(host))
      problems.push(`it names another backend, ${host}`)
  }
  return problems
}

/**
 * Why the exported env can't go to a channel's builds, by name only. Only
 * production is gated; the other channels skip this check.
 *
 * An update carries its EXPO_PUBLIC_ values in the bundle, so a production
 * update replaces the Clerk key of every production build on this runtime
 * version, old ones included. It gets the same gate as a production build,
 * including the shared-deployment check against eas.json.
 */
export function updateEnvProblems(
  channel,
  env,
  { easJson, profile = 'production', localIssuer } = {}
) {
  if (channel !== 'production') return []
  const issuer = env.CONVEX_CLERK_ISSUER ?? localIssuer
  if (localIssuer !== undefined && issuer !== localIssuer) {
    return ['Local and EAS CONVEX_CLERK_ISSUER values disagree']
  }
  return [
    ...releaseEnvProblems(env, {
      profile: 'production',
      convexIssuer: issuer,
    }),
    ...(easJson ? sharedBackendProblems(easJson, { profile, env }) : []),
  ]
}

export const NOT_LATEST = "this is not origin/main's latest commit"

/** Why this checkout can't ship to production, or an empty list. */
export function checkoutProblems({ status, head, main }) {
  const problems = []
  if (status.trim()) problems.push('there are uncommitted changes')
  // An older commit of main would put testers back on old code
  if (head !== main) problems.push(NOT_LATEST)
  return problems
}

/**
 * In CI a newer merge can land while this one runs. Its own run ships the newer
 * code, so this one stops without failing. Uncommitted changes still fail.
 */
export function supersededOnly(problems) {
  return problems.length === 1 && problems[0] === NOT_LATEST
}

/** The channel's newest update for this native code came from this commit. */
export function alreadyLive(update, head) {
  return Boolean(update && !update.isRollBackToEmbedded && update.gitCommitHash === head)
}

/** CI skip: a store channel only when nothing else is wrong; an internal one whenever main moved on. */
export function shouldSkip(problems, { store }) {
  return store ? supersededOnly(problems) : problems.includes(NOT_LATEST)
}

/**
 * The env for reading what EAS stores: `env:exec` passes the shell's variables through, so an
 * Apple flag set here would look like a stored one.
 */
export function storedEnvProbe(base = process.env) {
  const { EXPO_PUBLIC_APPLE_SIGN_IN: _shell, ...rest } = base
  return rest
}

function run(command, args, { env, base = process.env, quiet = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    // Only the guard reads the local issuer. Keep it out of Expo and let
    // env:exec report the EAS value independently for conflict detection.
    env: { ...base, ...env, CONVEX_CLERK_ISSUER: undefined },
    encoding: 'utf8',
    stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.error) throw result.error
  return result
}

function output(command, args, { env, base } = {}) {
  const result = run(command, args, { env, base, quiet: true })
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed:\n${result.stderr || result.stdout}`)
  }
  return result.stdout
}

/** `npx` arguments for eas-cli: plain flags as one string, then values that can hold spaces. */
const eas = (flags, ...rest) => ['--yes', 'eas-cli@latest', ...flags.split(' '), ...rest]

async function main() {
  const { message, channel, platform, dryRun, skipIfSuperseded } = parseArgs(process.argv.slice(2))
  const easJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'))
  const { name: profile, env, environment, store } = profileForChannel(easJson, channel)

  // Store channels (production, testflight) need a clean, current main. In CI every channel
  // skips once main has moved on, so a re-run can't put older code over newer (preview too).
  if (store || skipIfSuperseded) {
    output('git', ['fetch', '--quiet', 'origin', 'main'])
    const problems = checkoutProblems({
      status: output('git', ['status', '--porcelain']),
      head: output('git', ['rev-parse', 'HEAD']).trim(),
      main: output('git', ['rev-parse', 'origin/main']).trim(),
    })
    if (skipIfSuperseded && shouldSkip(problems, { store })) {
      console.log(`Main has moved past this commit: its own run updates "${channel}". Skipping.`)
      return
    }
    if (store && problems.length > 0) {
      const text = `${channel} updates ship from a clean main: ${problems.join(' and ')}.`
      if (!dryRun) throw new Error(text)
      console.warn(`Dry run only. ${text}`)
    }
  }

  const { runtimeVersion } = JSON.parse(
    output('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', platform], {
      env: runtimeEnv(easJson, channel),
    })
  )
  // CI: a merge run and an hourly run can plan the same commit; publish it once
  if (skipIfSuperseded) {
    const { latestUpdate } = await import('../release/plan.mjs')
    const live = latestUpdate(platform, runtimeVersion, channel)
    const head = output('git', ['rev-parse', 'HEAD']).trim()
    if (alreadyLive(live, head)) {
      console.log(`"${channel}" already has ${head.slice(0, 8)} for ${platform}. Skipping.`)
      return
    }
  }
  const builds = JSON.parse(
    output(
      'npx',
      eas(
        `build:list --platform ${platform} --channel ${channel} --runtime-version ${runtimeVersion} ` +
          '--status finished --limit 5 --json --non-interactive'
      )
    )
  )
  if (builds.length === 0) {
    const text =
      `No finished ${platform} build on "${channel}" has this native code (${runtimeVersion}). ` +
      'Either the native side changed, so this needs a new build, or no build has updates yet.'
    if (!dryRun) throw new Error(text)
    console.warn(`Dry run only. ${text}`)
  } else {
    console.log(`Reaches build ${builds.map((build) => build.appBuildVersion).join(', ')}`)
  }

  const printedEnv = output(
    'npx',
    eas(
      `env:exec ${environment} --non-interactive`,
      `node -e "console.log('\\n${ENV_MARK}' + JSON.stringify(process.env))"`
    ),
    { base: storedEnvProbe() }
  )
  const publicEnv = exportEnv(printedEnv, env)
  const storedProblems = storedFlagProblems(printedEnv, env)
  if (storedProblems.length > 0) {
    const text = `Not publishing to ${channel}: ${storedProblems.join('; ')}.`
    if (!dryRun) throw new Error(text)
    console.warn(`Dry run only. ${text}`)
  }

  // Production updates reach athletes' phones: same identity gate as a production build
  const identityProblems = updateEnvProblems(channel, publicEnv, {
    easJson,
    profile,
    localIssuer: process.env.CONVEX_CLERK_ISSUER,
  })
  if (identityProblems.length > 0) {
    const text = `Not publishing to ${channel}: ${identityProblems.join('; ')}.`
    if (!dryRun) throw new Error(text)
    console.warn(`Dry run only. ${text}`)
  }

  // Its own folder, so a second run can't swap the bundle between the check and the upload
  const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'asrafit-ota-'))
  try {
    const exportArgs = `expo export --clear --platform ${platform} --output-dir`.split(' ')
    const exported = run('npx', [...exportArgs, outputDir], { env: publicEnv })
    if (exported.status !== 0) throw new Error('The export failed')

    const problems = bundleProblems(launchBundle(outputDir, platform), env)
    if (problems.length > 0) throw new Error(`Not publishing: ${problems.join('; ')}`)
    console.log(`Bundle checked: it talks to the "${profile}" profile's backend`)

    if (dryRun) {
      console.log('Dry run: nothing was published.')
      return
    }
    const flags = `--channel ${channel} --environment ${environment} --platform ${platform}`
    const published = run(
      'npx',
      eas(
        `update ${flags} --skip-bundler --non-interactive --input-dir`,
        outputDir,
        '--message',
        message
      ),
      { env: publicEnv }
    )
    if (published.status !== 0) throw new Error('eas update failed')
  } finally {
    fs.rmSync(outputDir, { recursive: true, force: true })
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main()
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
