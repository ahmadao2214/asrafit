#!/usr/bin/env node
/**
 * Decides what a merge to main ships. See docs/BUILDS.md, "What a merge ships".
 *
 *   node scripts/release/plan.mjs             # CI: the merge vs its parent, native code vs EAS builds
 *   node scripts/release/plan.mjs --base <sha> --fingerprints base --dry-run
 *                                             # native code vs the base commit; no keys needed
 *
 * Run it from a checkout of the commit to plan: fingerprints come from the working tree.
 *
 * JavaScript-only change: an over-the-air update (iOS `testflight`, Android `preview`) and
 * a web deploy. Native change (the fingerprint moved, so no build can run the update): a web
 * deploy and one build per platform, which waits for Azhar's tap. Nothing ships if production
 * Convex lacks a function the app calls, or if main has already moved on.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** The channel each platform's testers' builds listen on. */
export const CHANNELS = { ios: 'testflight', android: 'preview' }
export const PLATFORMS = Object.keys(CHANNELS)

/** Build prices on the Starter plan, and its monthly credit, in dollars. */
export const BUILD_PRICE = { ios: 2, android: 1 }
export const BUILD_CREDIT = 45

// Paths that never reach the app or the web app. Anything else counts as an app change.
const NOT_APP = [
  /^docs\//,
  /\.md$/,
  /^\.maestro\//,
  /^landing\//,
  /^\.github\//,
  /^\.eas\//,
  /^\.claude\//,
  /^\.cursor\//,
  /^\.agents\//,
  /^\.storybook\//,
  /^scripts\//,
  /^e2e\//,
  /^jest\//,
  /^pr-assets\//,
  /(^|\/)__tests__\//,
  /(^|\/)__mocks__\//,
  /\.(test|stories)\.(ts|tsx|js|mjs)$/,
  /^jest\.config\.js$/,
  /^\.gitignore$/,
]

export function reachesApp(file) {
  return !NOT_APP.some((pattern) => pattern.test(file))
}

/**
 * The plan for one merge.
 *
 * @param {object} input
 * @param {string[]} input.changedFiles  files the merge changed
 * @param {Record<string, {native: boolean, building?: boolean}>} input.platforms
 *   native: no build can run this commit's JavaScript; building: a build of it is already queued or running
 * @param {string[] | null} input.missingFunctions  what production Convex lacks; null when not checked
 * @param {boolean} [input.superseded]  main has moved past this commit
 */
export function planRelease({ changedFiles, platforms, missingFunctions, superseded = false }) {
  const plan = {
    update: Object.fromEntries(PLATFORMS.map((p) => [p, false])),
    build: Object.fromEntries(PLATFORMS.map((p) => [p, false])),
    web: false,
    reasons: [],
  }
  if (superseded) {
    plan.reasons.push('Main has moved past this commit; the newer run ships it.')
    return plan
  }
  if (!changedFiles.some(reachesApp)) {
    plan.reasons.push('Nothing that reaches the app changed (docs, tests, CI or landing only).')
    return plan
  }
  if (missingFunctions && missingFunctions.length > 0) {
    plan.reasons.push(
      `Held: production Convex lacks ${missingFunctions.join(', ')}. ` +
        'Deploy Convex (needs Azhar’s yes), then re-run this workflow.'
    )
    return plan
  }
  if (missingFunctions === null) {
    plan.reasons.push('Backend not checked (no Convex key): a real run checks it first.')
  }
  plan.web = true
  plan.reasons.push('Web: redeploy app.asrafit.app.')
  for (const platform of PLATFORMS) {
    const { native, building = false } = platforms[platform]
    const channel = CHANNELS[platform]
    if (!native) {
      plan.update[platform] = true
      plan.reasons.push(`${platform}: JavaScript only, so an update to "${channel}".`)
    } else if (building) {
      plan.reasons.push(
        `${platform}: native code changed and a build of it is already under way; ` +
          'updates resume once it finishes.'
      )
    } else {
      plan.build[platform] = true
      plan.reasons.push(
        `${platform}: native code changed, so no build can run an update. ` +
          `One ${platform} build ($${BUILD_PRICE[platform]}) waits for Azhar’s tap.`
      )
    }
  }
  return plan
}

/** A build of this native code that is finished, or still on its way. */
export function buildState(builds) {
  const finished = builds.some((build) => build.status === 'FINISHED')
  const building = builds.some((build) => ['NEW', 'IN_QUEUE', 'IN_PROGRESS'].includes(build.status))
  return { native: !finished, building: !finished && building }
}

/** The 13th-to-12th billing cycle that holds `now`. */
export function cycleStart(now) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 13))
  if (now < start) start.setUTCMonth(start.getUTCMonth() - 1)
  return start
}

/** What this cycle's builds have cost: every build that reached a worker counts. */
export function cycleSpend(builds, now) {
  const start = cycleStart(now)
  const counted = builds.filter(
    (build) =>
      new Date(build.createdAt) >= start &&
      (build.status !== 'CANCELED' || Boolean(build.metrics?.buildDuration))
  )
  const count = (platform) => counted.filter((build) => build.platform === platform).length
  const dollars = counted.reduce((sum, build) => sum + BUILD_PRICE[build.platform.toLowerCase()], 0)
  return { ios: count('IOS'), android: count('ANDROID'), dollars }
}

/** GitHub Actions outputs: one `key=value` line each. */
export function outputLines(plan) {
  return [
    `update_ios=${plan.update.ios}`,
    `update_android=${plan.update.android}`,
    `build_ios=${plan.build.ios}`,
    `build_android=${plan.build.android}`,
    `build=${plan.build.ios || plan.build.android}`,
    `web=${plan.web}`,
  ]
}

export function summary(plan, { head, spend } = {}) {
  const yes = (value) => (value ? 'yes' : '—')
  const lines = [
    `## Release plan${head ? ` for ${head.slice(0, 8)}` : ''}`,
    '',
    '| | iOS | Android |',
    '|---|---|---|',
    `| Update | ${yes(plan.update.ios)} | ${yes(plan.update.android)} |`,
    `| Build (waits for a tap) | ${yes(plan.build.ios)} | ${yes(plan.build.android)} |`,
    '',
    `Web deploy: ${yes(plan.web)}`,
    '',
    ...plan.reasons.map((reason) => `- ${reason}`),
  ]
  if (spend) {
    lines.push(
      '',
      `This cycle so far: ${spend.ios} iOS and ${spend.android} Android builds, ` +
        `about $${spend.dollars} of the $${BUILD_CREDIT} credit.`
    )
  }
  return lines.join('\n')
}

export function parseArgs(argv) {
  const options = { base: null, fingerprints: 'builds', dryRun: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--dry-run') options.dryRun = true
    else if (arg === '--base' || arg === '--fingerprints') {
      const value = argv[i + 1]
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`)
      options[arg.slice(2)] = value
      i += 1
    } else throw new Error(`Unknown option ${arg}`)
  }
  if (!['builds', 'base'].includes(options.fingerprints)) {
    throw new Error('--fingerprints is builds or base')
  }
  if (options.fingerprints === 'base' && !options.dryRun) {
    throw new Error('--fingerprints base is for dry runs: a real run checks the builds on EAS')
  }
  return options
}

function output(command, args, { cwd = ROOT, env = process.env } = {}) {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', maxBuffer: 64 << 20 })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} failed:\n${result.stderr || result.stdout}`)
  }
  return result.stdout
}

const eas = (flags) => ['--yes', 'eas-cli@latest', ...flags.split(' ')]

/** The runtime version (native fingerprint) of the checkout at `cwd`. */
function runtimeVersion(cwd, platform) {
  const printed = output(
    'npx',
    ['expo-updates', 'runtimeversion:resolve', '--platform', platform],
    {
      cwd,
    }
  )
  return JSON.parse(printed).runtimeVersion
}

/** Fingerprints of another commit, from a throwaway worktree. */
function runtimeVersionsAt(sha) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'asrafit-plan-'))
  try {
    output('git', ['worktree', 'add', '--detach', dir, sha])
    output('bun', ['install', '--frozen-lockfile'], { cwd: dir })
    return Object.fromEntries(PLATFORMS.map((p) => [p, runtimeVersion(dir, p)]))
  } finally {
    spawnSync('git', ['worktree', 'remove', '--force', dir], { cwd: ROOT })
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

function buildsFor(platform, runtime) {
  return JSON.parse(
    output(
      'npx',
      eas(
        `build:list --platform ${platform} --channel ${CHANNELS[platform]} ` +
          `--runtime-version ${runtime} --limit 10 --json --non-interactive`
      )
    )
  )
}

async function main() {
  const { base, fingerprints, dryRun } = parseArgs(process.argv.slice(2))
  const headSha = output('git', ['rev-parse', 'HEAD']).trim()
  const baseSha = output('git', ['rev-parse', base ?? 'HEAD^']).trim()
  const changedFiles = output('git', ['diff', '--name-only', baseSha, headSha])
    .split('\n')
    .filter(Boolean)

  const headRuntime = Object.fromEntries(PLATFORMS.map((p) => [p, runtimeVersion(ROOT, p)]))
  let platforms
  if (fingerprints === 'base') {
    // Commit against commit: no keys needed, so a PR or a laptop can dry-run it
    const baseRuntime = runtimeVersionsAt(baseSha)
    platforms = Object.fromEntries(
      PLATFORMS.map((p) => [p, { native: baseRuntime[p] !== headRuntime[p] }])
    )
    for (const p of PLATFORMS) console.log(`${p} fingerprint ${baseRuntime[p]} → ${headRuntime[p]}`)
  } else {
    // Against the builds testers have: a native change stays "native" until a build has it
    platforms = Object.fromEntries(
      PLATFORMS.map((p) => [p, buildState(buildsFor(p, headRuntime[p]))])
    )
    for (const p of PLATFORMS) {
      const state = platforms[p].native
        ? platforms[p].building
          ? 'building'
          : 'no build'
        : 'build ready'
      console.log(`${p} fingerprint ${headRuntime[p]}: ${state}`)
    }
  }

  let missingFunctions = null
  if (process.env.CONVEX_DEPLOY_KEY) {
    const { checkBackend } = await import('./backend-check.mjs')
    missingFunctions = checkBackend().missing
  } else if (!dryRun) {
    throw new Error('CONVEX_DEPLOY_KEY is not set: the backend check is required outside --dry-run')
  }

  let superseded = false
  if (fingerprints === 'builds') {
    output('git', ['fetch', '--quiet', 'origin', 'main'])
    superseded = output('git', ['rev-parse', 'origin/main']).trim() !== headSha
    if (superseded && dryRun) {
      console.log("Not origin/main's latest commit: a real run would skip. Planning anyway.")
      superseded = false
    }
  }

  const plan = planRelease({ changedFiles, platforms, missingFunctions, superseded })
  let spend
  if (fingerprints === 'builds' && (plan.build.ios || plan.build.android)) {
    const recent = PLATFORMS.flatMap((p) =>
      JSON.parse(
        output('npx', eas(`build:list --platform ${p} --limit 40 --json --non-interactive`))
      )
    )
    spend = cycleSpend(recent, new Date())
  }

  const text = summary(plan, { head: headSha, spend })
  console.log(`\n${text}\n`)
  if (dryRun) console.log('Dry run: nothing ships from here.')
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `${outputLines(plan).join('\n')}\n`)
  }
  if (process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main()
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
