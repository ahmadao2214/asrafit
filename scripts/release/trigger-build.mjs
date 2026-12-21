#!/usr/bin/env node
/**
 * Starts one build of a commit the only way builds start: by pushing its tag.
 * The Expo GitHub app sees the tag and runs the matching EAS workflow.
 *
 *   node scripts/release/trigger-build.mjs --platform ios --sha <full sha> [--dry-run]
 *
 * It never also runs `eas workflow:run`: a tag plus a manual run is two builds (2026-12-18,
 * builds 79/80 and 81/82). If the tag for this commit already exists it does nothing, so a
 * re-run can't build twice. See docs/BUILDS.md.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runtimeEnv } from './channel-env.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/** Tag prefix and EAS workflow file for each platform's tester build. */
export const RELEASES = {
  ios: { prefix: 'testflight-', workflow: 'release-testflight.yml', channel: 'testflight' },
  android: {
    prefix: 'android-preview-',
    workflow: 'release-android-preview.yml',
    channel: 'preview',
  },
}

const SHA = /^[0-9a-f]{40}$/

export function parseArgs(argv) {
  const options = { platform: null, sha: null, dryRun: false, waitSeconds: 300 }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--dry-run') options.dryRun = true
    else if (['--platform', '--sha', '--wait-seconds'].includes(arg)) {
      const value = argv[i + 1]
      if (!value || value.startsWith('--')) throw new Error(`${arg} needs a value`)
      const key = arg === '--wait-seconds' ? 'waitSeconds' : arg.slice(2)
      options[key] = key === 'waitSeconds' ? Number(value) : value
      i += 1
    } else throw new Error(`Unknown option ${arg}`)
  }
  if (!RELEASES[options.platform]) throw new Error('--platform is ios or android')
  // A branch name resolves differently on each machine; a full SHA can't
  if (!SHA.test(options.sha ?? '')) throw new Error('--sha needs a full 40-character commit SHA')
  return options
}

/** e.g. testflight-2026-12-18-9764a4e */
export function tagName(platform, sha, now) {
  return `${RELEASES[platform].prefix}${now.toISOString().slice(0, 10)}-${sha.slice(0, 7)}`
}

/** A tag of this platform's that already points at the commit, from `git ls-remote --tags`. */
export function existingTag(lsRemote, platform, sha) {
  for (const line of lsRemote.split('\n')) {
    const [hash, ref] = line.split('\t')
    if (!ref) continue
    const name = ref.replace(/^refs\/tags\//, '').replace(/\^\{\}$/, '')
    if (hash === sha && name.startsWith(RELEASES[platform].prefix)) return name
  }
  return null
}

/**
 * Why a build of this native code must not start now, or null. Guards the minute between a tag
 * push and EAS listing its run, and a plan made before an earlier build showed up.
 */
export function underway({ runs, builds }) {
  // Anything not finished counts, including WAITING and ACTION_REQUIRED
  const running = runs.find((run) => !['SUCCESS', 'FAILURE', 'CANCELED'].includes(run.status))
  if (running) {
    return {
      retry: true,
      text: `EAS run ${running.id} of this workflow is still ${running.status}`,
    }
  }
  const built = builds.find((build) =>
    ['NEW', 'IN_QUEUE', 'IN_PROGRESS', 'FINISHED'].includes(build.status)
  )
  if (built) {
    const name = built.appBuildVersion ?? built.id
    return { retry: false, text: `build ${name} already has this native code (${built.status})` }
  }
  return null
}

/** The EAS run this tag started, from `eas workflow:runs --json`. */
export function runForTag(runs, tag) {
  return runs.find(
    (run) => run.triggerType === 'GitHub' && run.trigger?.startsWith(`refs/tags/${tag}@`)
  )
}

function git(args) {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed:\n${result.stderr}`)
  return result.stdout
}

function npxJson(args, env = process.env) {
  const result = spawnSync('npx', ['--yes', ...args], {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    maxBuffer: 64 << 20,
  })
  if (result.status !== 0) {
    throw new Error(`npx ${args.join(' ')} failed:\n${result.stderr}${result.stdout}`.trim())
  }
  return JSON.parse(result.stdout)
}

const workflowRuns = (workflow) =>
  npxJson(['eas-cli@latest', 'workflow:runs', '--workflow', workflow, '--limit', '10', '--json'])

/** Builds on this platform's channel with the checkout's native code. */
function buildsOfThisCode(platform) {
  const { channel } = RELEASES[platform]
  const easJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'))
  const { runtimeVersion } = npxJson(
    ['expo-updates', 'runtimeversion:resolve', '--platform', platform],
    runtimeEnv(easJson, channel)
  )
  return npxJson([
    'eas-cli@latest',
    'build:list',
    '--platform',
    platform,
    '--channel',
    channel,
    '--runtime-version',
    runtimeVersion,
    '--limit',
    '10',
    '--json',
    '--non-interactive',
  ])
}

async function main() {
  const { platform, sha, dryRun, waitSeconds } = parseArgs(process.argv.slice(2))
  const { workflow } = RELEASES[platform]
  const already = existingTag(git(['ls-remote', '--tags', 'origin']), platform, sha)
  if (already) {
    console.log(`${already} already points at ${sha.slice(0, 8)}: not building it again.`)
    return
  }
  // Fails closed: if EAS can't be read, no tag is pushed (a dry run only warns)
  let reason = null
  try {
    reason = underway({ runs: workflowRuns(workflow), builds: buildsOfThisCode(platform) })
  } catch (error) {
    if (!dryRun) throw error
    console.warn(`Dry run: couldn't read EAS (${error.message.split('\n')[0]}).`)
  }
  if (reason && reason.retry && !dryRun) {
    // Red, so the approval isn't silently used up: re-run this job once the other run ends
    throw new Error(`Not building ${platform} yet: ${reason.text}. Re-run this job when it ends.`)
  }
  if (reason) {
    console.log(`Not building ${platform}: ${reason.text}.`)
    return
  }
  const tag = tagName(platform, sha, new Date())
  if (dryRun) {
    console.log(`Dry run: would push ${tag} (${sha.slice(0, 8)}), which runs ${workflow} on EAS.`)
    return
  }
  git(['tag', tag, sha])
  git(['push', 'origin', `refs/tags/${tag}`])
  console.log(`Pushed ${tag}. Waiting for EAS to start ${workflow}…`)

  const deadline = Date.now() + waitSeconds * 1000
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 15000))
    let runs = []
    try {
      runs = workflowRuns(workflow)
    } catch (error) {
      console.warn(error.message)
    }
    const run = runForTag(runs, tag)
    if (run) {
      console.log(`EAS run ${run.id} started (${run.status}).`)
      console.log(`https://expo.dev/accounts/amazinaz/projects/asra-fit/workflows/${run.id}`)
      return
    }
  }
  throw new Error(
    `EAS didn't start ${workflow} for ${tag} within ${waitSeconds}s. The tag is pushed: ` +
      'check expo.dev before doing anything else. Only if no run exists there, start one by hand ' +
      `with the full SHA: npx eas-cli workflow:run .eas/workflows/${workflow} --ref ${sha}`
  )
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main()
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
