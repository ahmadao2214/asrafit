/**
 * Is this push to main a repeat of tests its pull request already passed?
 *
 * A merge of a branch that was level with main holds exactly the files the pull request tested, so
 * running everything again finds nothing new. Anything unclear answers "no", and main runs in full.
 */
import { spawnSync } from 'node:child_process'

const WEB_CHECK = 'Web E2E (advisory)'

/**
 * What must have passed on the pull request before main may skip it: the checks branch protection
 * requires, and the progression model, which a pull request can merge without.
 */
export const PROOF_CHECKS = [
  'Unit tests (Bun)',
  'Unit tests (Jest RN 1/4)',
  'Unit tests (Jest RN 2/4)',
  'Unit tests (Jest RN 3/4)',
  'Unit tests (Jest RN 4/4)',
  'Typecheck, lint & format',
  'Workout progression model',
  WEB_CHECK,
]

// Only a run on main can save a cache every branch can read, so main runs in full when a cache
// key changes (the Jest, Metro and browser caches in checks.yml and web-e2e-run.yml)
const CACHE_KEY_FILES =
  /^(bun\.lock|package\.json|jest\.config\.js|babel\.config\.js|babel\/|metro\.config\.js|tamagui\.config\.ts|app\.json|app\.config\.|\.github\/)/

/**
 * Pure. `parents` and `tree` describe the pushed commit, `branchTree` the merged branch's head,
 * `before` what main was, `level` whether that head holds all of `before`, and `checks` the newest
 * check run of each name on it.
 */
export function isRepeat({ before, parents, tree, branchTree, level, changedFiles, checks }) {
  const no = (reason) => ({ repeat: false, reason })
  if (parents?.length !== 2) return no('not a merge of one branch')
  if (parents[0] !== before) return no('more than one merge in this push')
  if (!tree || tree !== branchTree) return no('the branch was not level with main')
  // The same files can also come from a revert on main, and then the pull request tested others
  if (level !== true) return no('the branch did not hold all of main')
  if (!Array.isArray(changedFiles)) return no('the changed files are unknown')
  const cacheFile = changedFiles.find((file) => CACHE_KEY_FILES.test(file))
  if (cacheFile) return no(`main has to save new caches or run a new pipeline (${cacheFile})`)
  // Skipped, cancelled or missing is not passed
  const unproven = PROOF_CHECKS.find((name) => checks?.[name] !== 'success')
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

async function readGitHub(route, env) {
  const response = await fetch(`${env.GITHUB_API_URL}/repos/${env.GITHUB_REPOSITORY}/${route}`, {
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
    },
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`)
  return response.json()
}

async function readChecks(sha, env, read) {
  const runs = []
  for (let page = 1; page <= 10; page += 1) {
    const route = `commits/${sha}/check-runs?per_page=100&page=${page}`
    const { check_runs: found } = await read(route, env)
    runs.push(...found)
    if (found.length < 100) return newestConclusions(runs)
  }
  throw new Error('too many check runs')
}

/**
 * Reads git and GitHub for the checked-out push. Never throws: a failed read means "not a repeat".
 * `mainDeployed` says whether main's last web run finished well, so wander-fit-e2e has its functions.
 */
export async function mainRepeat({ cwd, env = process.env, read = readGitHub }) {
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
    if (result.status !== 0) throw new Error(`git ${args[0]} failed`)
    return result.stdout.trim()
  }
  try {
    const parents = git('rev-list', '--parents', '-n1', 'HEAD').split(' ').slice(1)
    if (parents.length !== 2) return { ...isRepeat({ parents }), changedFiles: null }
    const [main, branch] = parents
    const [checks, mainChecks, comparison] = await Promise.all([
      readChecks(branch, env, read),
      readChecks(main, env, read),
      read(`compare/${main}...${branch}`, env),
    ])
    const changedFiles = git('diff', '--no-renames', '--name-only', 'HEAD^1', 'HEAD')
      .split('\n')
      .filter(Boolean)
    const answer = isRepeat({
      before: env.GITHUB_PUSH_BEFORE,
      parents,
      tree: git('rev-parse', 'HEAD^{tree}'),
      branchTree: git('rev-parse', 'HEAD^2^{tree}'),
      level: comparison.behind_by === 0,
      changedFiles,
      checks,
    })
    return { ...answer, changedFiles, mainDeployed: mainChecks[WEB_CHECK] === 'success' }
  } catch (error) {
    return { repeat: false, reason: `could not tell: ${error.message}`, changedFiles: null }
  }
}
