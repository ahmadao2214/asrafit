#!/usr/bin/env node
/**
 * Decides what main ships. See docs/BUILDS.md, "What a merge ships".
 *
 *   node scripts/release/plan.mjs             # CI: main vs what is live on each channel and on the web
 *   node scripts/release/plan.mjs --base <sha> --fingerprints base --dry-run
 *                                             # main vs an earlier commit; no keys needed
 *
 * It compares main with what is live, not with the previous commit, so nothing is lost when a
 * docs-only merge lands right after an app change, or a push carries several commits.
 * - A platform whose builds can run main's JavaScript gets an update when app code changed since
 *   the commit its live update (or, with none, its build) came from.
 * - A platform with no build of main's native code (the fingerprint moved) gets one build, which
 *   waits for Azhar's tap. Scheduled runs never ask for builds; merges do.
 * - The web app is redeployed when app code changed since the live deployment's commit.
 * - Nothing ships if production Convex lacks a function the app calls, or main has moved on.
 *
 * Run it from a checkout of the commit to plan: fingerprints come from the working tree.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runtimeEnv } from './channel-env.mjs'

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

// Scripts that shape what ships, despite living under scripts/
const SHIPPED_SCRIPTS = ['scripts/build-web.mjs']

export function reachesApp(file) {
  return SHIPPED_SCRIPTS.includes(file) || !NOT_APP.some((pattern) => pattern.test(file))
}

/**
 * The plan for main's current commit.
 *
 * @param {object} input
 * @param {Record<string, {native: boolean, building?: boolean, changed: boolean}>} input.platforms
 *   native: no build can run this commit's JavaScript; building: a build of it is queued or running;
 *   changed: app code changed since the commit live on that channel
 * @param {{changed: boolean}} input.web  app code changed since the live web deployment's commit
 * @param {string[] | null} input.missingFunctions  what production Convex lacks; null when not checked
 * @param {boolean} [input.superseded]  main has moved past this commit
 * @param {boolean} [input.allowBuild]  false for scheduled runs: only a merge asks for a build
 * @param {boolean} [input.paused]  RELEASE_PAUSED is set: ship nothing (a rollback is live)
 */
export function planRelease({
  platforms,
  web,
  missingFunctions,
  superseded = false,
  allowBuild = true,
  paused = false,
}) {
  const plan = {
    update: Object.fromEntries(PLATFORMS.map((p) => [p, false])),
    build: Object.fromEntries(PLATFORMS.map((p) => [p, false])),
    web: false,
    reasons: [],
  }
  if (paused) {
    plan.reasons.push(
      'Paused (repo variable RELEASE_PAUSED is true), e.g. while a rollback is live. ' +
        'Nothing ships until it is cleared.'
    )
    return plan
  }
  if (superseded) {
    plan.reasons.push('Main has moved past this commit; the run for the newer commit ships it.')
    return plan
  }
  const wouldShip =
    web.changed || PLATFORMS.some((p) => platforms[p].native || platforms[p].changed)
  if (!wouldShip) {
    plan.reasons.push('Everything that reaches the app is already live.')
    return plan
  }
  if (missingFunctions && missingFunctions.length > 0) {
    plan.reasons.push(
      `Held: production Convex lacks ${missingFunctions.join(', ')}. ` +
        'Deploy Convex (needs Azhar’s yes); the next run ships it.'
    )
    return plan
  }
  if (missingFunctions === null) {
    plan.reasons.push('Backend not checked (no Convex key): a real run checks it first.')
  }
  plan.web = web.changed
  plan.reasons.push(
    web.changed ? 'Web: redeploy app.asrafit.app.' : 'Web: app.asrafit.app is already current.'
  )
  for (const platform of PLATFORMS) {
    const { native, building = false, changed } = platforms[platform]
    const channel = CHANNELS[platform]
    if (!native) {
      plan.update[platform] = changed
      plan.reasons.push(
        changed
          ? `${platform}: an update to "${channel}".`
          : `${platform}: "${channel}" already runs this code.`
      )
    } else if (building) {
      plan.reasons.push(
        `${platform}: native code changed and a build of it is under way. ` +
          'The next run after it finishes sends anything newer as an update.'
      )
    } else if (!allowBuild) {
      plan.reasons.push(`${platform}: native code changed; the next merge asks Azhar for a build.`)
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

/**
 * The commit testers on a channel run: the newest update for this native code, or the newest
 * finished build of it when there is no update (or the last one rolled back to the build).
 */
export function liveCommit({ update, builds }) {
  if (update && !update.isRollBackToEmbedded && update.gitCommitHash) return update.gitCommitHash
  return builds.find((build) => build.status === 'FINISHED')?.gitCommitHash ?? null
}

/** The newest update group in `eas update:list` output for a platform and runtime version. */
export function latestUpdateGroup(list, platform, runtime) {
  const entry = (list?.currentPage ?? []).find(
    (update) =>
      update.runtimeVersion === runtime && String(update.platforms).split(/,\s*/).includes(platform)
  )
  return entry ? { group: entry.group, isRollBackToEmbedded: entry.isRollBackToEmbedded } : null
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

/** The runtime version (native fingerprint) a build from the checkout at `cwd` gets. */
function runtimeVersion(cwd, platform) {
  const easJson = JSON.parse(fs.readFileSync(path.join(cwd, 'eas.json'), 'utf8'))
  const printed = output(
    'npx',
    ['expo-updates', 'runtimeversion:resolve', '--platform', platform],
    {
      cwd,
      env: runtimeEnv(easJson, CHANNELS[platform]),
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

/** The newest update on a channel for this native code, with its commit. */
export function latestUpdate(platform, runtime, channel = CHANNELS[platform]) {
  const listed = spawnSync(
    'npx',
    eas(`update:list --branch ${channel} --limit 25 --json --non-interactive`),
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }
  )
  if (listed.status !== 0) {
    // A channel nobody has published to yet has no branch
    if (/Could not find branch/.test(listed.stderr + listed.stdout)) return null
    throw new Error(`eas update:list failed:\n${listed.stderr}`)
  }
  const found = latestUpdateGroup(JSON.parse(listed.stdout), platform, runtime)
  if (!found || found.isRollBackToEmbedded) return found
  const viewed = JSON.parse(output('npx', eas(`update:view ${found.group} --json`)))
  const update = (Array.isArray(viewed) ? viewed : [viewed]).find((u) => u.platform === platform)
  return { ...found, gitCommitHash: update?.gitCommitHash }
}

/** Did app code change between a live commit and HEAD? Unknown commits count as changed. */
function appChangedSince(commit) {
  if (!commit) return true
  const diff = spawnSync('git', ['diff', '--name-only', commit, 'HEAD'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  if (diff.status !== 0) return true
  return diff.stdout.split('\n').filter(Boolean).some(reachesApp)
}

async function main() {
  const { base, fingerprints, dryRun } = parseArgs(process.argv.slice(2))
  const headSha = output('git', ['rev-parse', 'HEAD']).trim()
  const headRuntime = Object.fromEntries(PLATFORMS.map((p) => [p, runtimeVersion(ROOT, p)]))
  const short = (sha) => (sha ? sha.slice(0, 8) : 'unknown')
  let platforms
  let web
  if (fingerprints === 'base') {
    // Commit against commit: no keys needed, so a PR or a laptop can dry-run it
    const baseSha = output('git', ['rev-parse', base ?? 'HEAD^']).trim()
    const changed = appChangedSince(baseSha)
    const baseRuntime = runtimeVersionsAt(baseSha)
    platforms = Object.fromEntries(
      PLATFORMS.map((p) => [p, { native: baseRuntime[p] !== headRuntime[p], changed }])
    )
    web = { changed }
    for (const p of PLATFORMS) console.log(`${p} fingerprint ${baseRuntime[p]} → ${headRuntime[p]}`)
  } else {
    // Against what testers run: a native change stays "native" until a build has it
    platforms = {}
    for (const p of PLATFORMS) {
      const builds = buildsFor(p, headRuntime[p])
      const state = buildState(builds)
      if (state.native) {
        platforms[p] = { ...state, changed: true }
        console.log(
          `${p} fingerprint ${headRuntime[p]}: ${state.building ? 'building' : 'no build'}`
        )
        continue
      }
      const live = liveCommit({ update: latestUpdate(p, headRuntime[p]), builds })
      platforms[p] = { ...state, changed: appChangedSince(live) }
      console.log(`${p} fingerprint ${headRuntime[p]}: build ready, live commit ${short(live)}`)
    }
    const { liveWebCommit } = await import('./deploy-web.mjs')
    let webCommit = null
    try {
      webCommit = process.env.VERCEL_TOKEN ? await liveWebCommit() : null
    } catch (error) {
      // A Vercel outage fails only the web job, never the phone updates
      console.warn(
        `Couldn't read the live web deployment (${error.message}); treating web as behind.`
      )
    }
    web = { changed: appChangedSince(webCommit) }
    console.log(`web live commit ${short(webCommit)}`)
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

  // A scheduled run catches up after a build or a Convex deploy; merges and manual runs ask for builds
  const allowBuild = process.env.GITHUB_EVENT_NAME !== 'schedule'
  const paused = process.env.RELEASE_PAUSED === 'true'
  const plan = planRelease({ platforms, web, missingFunctions, superseded, allowBuild, paused })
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
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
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
