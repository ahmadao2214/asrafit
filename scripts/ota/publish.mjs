#!/usr/bin/env node
/**
 * Publishes an over-the-air update to the app testers already have. See docs/BUILDS.md.
 *
 *   bun run ota:publish --message "What changed" --dry-run
 *   bun run ota:publish --message "What changed"
 *
 * Why not plain `eas update`:
 * - It doesn't read eas.json's `env`, so the app would ship with no backend address.
 * - It publishes even when no build can receive the update.
 * So this takes the env from eas.json, reads the finished bundle, and stops unless a build matches.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const OUTPUT_DIR = 'dist/ota'
const PLATFORMS = ['ios', 'android']
// An example address in the Convex library's own error text.
const CONVEX_EXAMPLE_HOST = 'happy-otter-123.convex.cloud'

export function parseArgs(argv) {
  const options = { message: '', channel: 'production', platform: 'ios', dryRun: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--dry-run') {
      options.dryRun = true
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

/** The build profile that listens on a channel, with the env its builds were made with. */
export function profileForChannel(easJson, channel) {
  const found = Object.entries(easJson.build).find(([, profile]) => profile.channel === channel)
  if (!found) throw new Error(`No eas.json build profile uses the channel "${channel}"`)
  const [name, profile] = found
  if (!profile.env?.EXPO_PUBLIC_CONVEX_URL) {
    throw new Error(`eas.json profile "${name}" has no EXPO_PUBLIC_CONVEX_URL`)
  }
  return { name, env: profile.env }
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

/** Files git would leave out of the published commit, and whether main has that commit. */
export function checkoutProblems({ status, headOnMain }) {
  const problems = []
  if (status.trim()) problems.push('there are uncommitted changes')
  if (!headOnMain) problems.push('this commit is not on origin/main')
  return problems
}

function run(command, args, { env, quiet = false } = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.error) throw result.error
  return result
}

function output(command, args) {
  const result = run(command, args, { quiet: true })
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed:\n${result.stderr || result.stdout}`)
  }
  return result.stdout
}

/** `npx` arguments for eas-cli: plain flags as one string, then values that can hold spaces. */
const eas = (flags, ...rest) => ['--yes', 'eas-cli@latest', ...flags.split(' '), ...rest]

function main() {
  const { message, channel, platform, dryRun } = parseArgs(process.argv.slice(2))
  const easJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'))
  const { name: profile, env } = profileForChannel(easJson, channel)

  if (channel === 'production') {
    output('git', ['fetch', '--quiet', 'origin', 'main'])
    const ancestor = run('git', ['merge-base', '--is-ancestor', 'HEAD', 'origin/main'], {
      quiet: true,
    })
    const problems = checkoutProblems({
      status: output('git', ['status', '--porcelain']),
      headOnMain: ancestor.status === 0,
    })
    if (problems.length > 0) {
      const text = `Production updates ship from a clean main: ${problems.join(' and ')}.`
      if (!dryRun) throw new Error(text)
      console.warn(`Dry run only. ${text}`)
    }
  }

  const { runtimeVersion } = JSON.parse(
    output('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', platform])
  )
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

  // env:exec adds the PostHog and Sentry values stored on EAS. EXPO_NO_DOTENV keeps a local .env
  // file, which points at the dev backend, out of the bundle.
  fs.rmSync(path.join(ROOT, OUTPUT_DIR), { recursive: true, force: true })
  const exported = run(
    'npx',
    eas(
      `env:exec ${profile} --non-interactive`,
      `npx expo export --clear --platform ${platform} --output-dir ${OUTPUT_DIR}`
    ),
    { env: { ...env, EXPO_NO_DOTENV: '1' } }
  )
  if (exported.status !== 0) throw new Error('The export failed')

  const bundleDir = path.join(ROOT, OUTPUT_DIR, '_expo/static/js', platform)
  const bundles = fs.readdirSync(bundleDir).filter((file) => /\.(hbc|js)$/.test(file))
  if (bundles.length === 0) throw new Error(`No bundle in ${bundleDir}`)
  const combined = Buffer.concat(bundles.map((file) => fs.readFileSync(path.join(bundleDir, file))))
  const problems = bundleProblems(combined, env)
  if (problems.length > 0) throw new Error(`Not publishing: ${problems.join('; ')}`)
  console.log(`Bundle checked: it talks to ${env.EXPO_PUBLIC_CONVEX_URL}`)

  if (dryRun) {
    console.log('Dry run: nothing was published.')
    return
  }
  const published = run(
    'npx',
    eas(
      `update --channel ${channel} --environment ${profile} --platform ${platform} ` +
        `--skip-bundler --input-dir ${OUTPUT_DIR} --non-interactive`,
      '--message',
      message
    ),
    { env: { ...env, EXPO_NO_DOTENV: '1' } }
  )
  if (published.status !== 0) throw new Error('eas update failed')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
