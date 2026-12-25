/**
 * Is this push to main a repeat of tests its pull request already passed?
 *
 * A merge of a branch that was level with main holds exactly the files the pull request tested, so
 * running everything again finds nothing new. Anything unclear answers "no", and main runs in full.
 */
import { spawnSync } from 'node:child_process'

/** The checks a pull request needs before it can merge, as branch protection names them. */
export const REQUIRED_CHECKS = [
  'Unit tests (Bun)',
  'Unit tests (Jest RN 1/4)',
  'Unit tests (Jest RN 2/4)',
  'Unit tests (Jest RN 3/4)',
  'Unit tests (Jest RN 4/4)',
  'Typecheck, lint & format',
  'Web E2E (advisory)',
]

// Only a run on main can save a cache every branch can read, so main runs in full when a cache
// key changes (the Jest, Metro and browser caches in checks.yml and web-e2e-run.yml)
const CACHE_KEY_FILES =
  /^(bun\.lock|package\.json|jest\.config\.js|babel\.config\.js|babel\/|metro\.config\.js|tamagui\.config\.ts|app\.json|app\.config\.|\.github\/)/

/**
 * Pure. `parents` and `tree` describe the pushed commit, `branchTree` the merged branch's head,
 * `before` what main was, and `checks` the newest check run of each name on that head.
 */
export function isRepeat({ before, parents, tree, branchTree, changedFiles, checks }) {
  const no = (reason) => ({ repeat: false, reason })
  if (parents?.length !== 2) return no('not a merge of one branch')
  if (parents[0] !== before) return no('more than one merge in this push')
  if (!tree || tree !== branchTree) return no('the branch was not level with main')
  if (!Array.isArray(changedFiles)) return no('the changed files are unknown')
  const cacheFile = changedFiles.find((file) => CACHE_KEY_FILES.test(file))
  if (cacheFile) return no(`main has to save new caches or run a new pipeline (${cacheFile})`)
  // Skipped, cancelled or missing is not passed
  const unproven = REQUIRED_CHECKS.find((name) => checks?.[name] !== 'success')
  if (unproven) return no(`"${unproven}" did not pass on the branch`)
  return { repeat: true, reason: `its pull request passed on the same files (${parents[1]})` }
}

/** The newest GitHub Actions run of each check: { name: conclusion }. */
export function newestConclusions(checkRuns) {
  const newest = {}
  for (const run of checkRuns) {
    if (run.app?.slug !== 'github-actions') continue
    if (!newest[run.name] || run.id > newest[run.name].id) newest[run.name] = run
  }
  return Object.fromEntries(Object.entries(newest).map(([name, run]) => [name, run.conclusion]))
}

async function readChecks(sha, env) {
  const url = `${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/commits/${sha}/check-runs`
  const runs = []
  for (let page = 1; page <= 10; page += 1) {
    const response = await fetch(`${url}?per_page=100&page=${page}`, {
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(15_000),
    })
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`)
    const { check_runs: found } = await response.json()
    runs.push(...found)
    if (found.length < 100) return newestConclusions(runs)
  }
  throw new Error('too many check runs')
}

/** Reads git and GitHub for the checked-out push. Never throws: a failed read means "not a repeat". */
export async function mainRepeat({ cwd, env = process.env, checksFor = readChecks }) {
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
    if (result.status !== 0) throw new Error(`git ${args[0]} failed`)
    return result.stdout.trim()
  }
  try {
    const parents = git('rev-list', '--parents', '-n1', 'HEAD').split(' ').slice(1)
    if (parents.length !== 2) return { ...isRepeat({ parents }), changedFiles: null }
    const changedFiles = git('diff', '--no-renames', '--name-only', 'HEAD^1', 'HEAD')
      .split('\n')
      .filter(Boolean)
    const facts = {
      before: env.GITHUB_PUSH_BEFORE,
      parents,
      tree: git('rev-parse', 'HEAD^{tree}'),
      branchTree: git('rev-parse', 'HEAD^2^{tree}'),
      changedFiles,
    }
    return { ...isRepeat({ ...facts, checks: await checksFor(parents[1], env) }), changedFiles }
  } catch (error) {
    return { repeat: false, reason: `could not tell: ${error.message}`, changedFiles: null }
  }
}
