import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { buildE2EPlan } from '../verify/run.mjs'
import { isRepeat, mainRepeat, newestConclusions, PROOF_CHECKS } from './main-repeat.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const { jobs, on } = parse(fs.readFileSync(path.join(root, '.github/workflows/checks.yml'), 'utf8'))
const allPassed = Object.fromEntries(PROOF_CHECKS.map((name) => [name, 'success']))

describe('isRepeat', () => {
  const push = {
    before: 'main1',
    parents: ['main1', 'branch'],
    tree: 't',
    branchTree: 't',
    level: true,
    changedFiles: ['components/Button.tsx'],
    checks: allPassed,
  }

  it('is a repeat when a passed branch was merged level with main', () => {
    expect(isRepeat(push).repeat).toBe(true)
  })

  it('is not one when anything about the push is different or unknown', () => {
    const others = {
      'direct commit': { parents: ['main1'] },
      'unknown parents': { parents: undefined },
      'two merges in one push': { before: 'main0' },
      'unknown previous main': { before: undefined },
      'branch behind main': { branchTree: 'other' },
      'something reverted on main since': { level: false },
      'unknown whether level': { level: undefined },
      'unreadable tree': { tree: '', branchTree: '' },
      'unknown files': { changedFiles: null },
      'new packages': { changedFiles: ['bun.lock'] },
      'pipeline change': { changedFiles: ['.github/workflows/checks.yml'] },
      'unknown checks': { checks: undefined },
    }
    const wrong = Object.keys(others).filter(
      (name) => isRepeat({ ...push, ...others[name] }).repeat
    )
    expect(wrong).toEqual([])
  })

  it('needs every one of those checks to have passed, and skipped is not passed', () => {
    const wrong = []
    for (const name of PROOF_CHECKS) {
      for (const result of ['skipped', 'cancelled', 'failure', 'neutral', null, undefined]) {
        if (isRepeat({ ...push, checks: { ...allPassed, [name]: result } }).repeat)
          wrong.push(`${name}: ${result}`)
      }
    }
    expect(wrong).toEqual([])
  })
})

it('takes the newest run of a check, and only from GitHub Actions', () => {
  const app = { slug: 'github-actions' }
  expect(
    newestConclusions([
      { id: 1, name: 'a', conclusion: 'success', app },
      { id: 3, name: 'a', conclusion: 'failure', app },
      { id: 2, name: 'a', conclusion: 'success', app },
      { id: 9, name: 'b', conclusion: 'success', app: { slug: 'someone-else' } },
    ])
  ).toEqual({ a: 'failure' })
})

describe('mainRepeat on a real repository', () => {
  let cwd
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()
  const commit = (file) => {
    fs.writeFileSync(path.join(cwd, file), file)
    git('add', '.')
    git('commit', '-qm', file)
  }
  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'main-repeat-'))
    git('init', '-qb', 'main')
    commit('start.ts')
    git('checkout', '-qb', 'branch')
    commit('feature.ts')
    git('checkout', '-q', 'main')
  })
  afterEach(() => fs.rmSync(cwd, { recursive: true, force: true }))
  const checkRuns = (conclusions) =>
    Object.entries(conclusions).map(([name, conclusion], id) => ({
      id,
      name,
      conclusion,
      app: { slug: 'github-actions' },
    }))
  // Answers as GitHub would, from the test's own repository
  const github =
    ({ mainChecks = allPassed } = {}) =>
    async (route) => {
      const compared = route.match(/^compare\/(\w+)\.\.\.(\w+)$/)
      if (compared)
        return { behind_by: Number(git('rev-list', '--count', `${compared[2]}..${compared[1]}`)) }
      const onMain = route.startsWith(`commits/${git('rev-parse', 'HEAD^1')}/`)
      return { check_runs: checkRuns(onMain ? mainChecks : allPassed) }
    }
  const read = github()
  const merged = () => {
    const env = { GITHUB_PUSH_BEFORE: git('rev-parse', 'HEAD') }
    git('merge', '-q', '--no-ff', '-m', 'merge', 'branch')
    return env
  }

  it('sees a repeat, and lists what the merge changed', async () => {
    const env = merged()
    const result = await mainRepeat({ cwd, env, read })
    expect([result.repeat, result.changedFiles, result.mainDeployed]).toEqual([
      true,
      ['feature.ts'],
      true,
    ])
  })

  it('says main was not deployed when its last web run was dropped or failed', async () => {
    const env = merged()
    const seen = []
    for (const mainChecks of [{}, { 'Web E2E (advisory)': 'failure' }]) {
      seen.push((await mainRepeat({ cwd, env, read: github({ mainChecks }) })).mainDeployed)
    }
    expect(seen).toEqual([false, false])
  })

  it('runs in full when main gained a change and lost it again', async () => {
    commit('other.ts')
    git('revert', '--no-edit', 'HEAD')
    const result = await mainRepeat({ cwd, env: merged(), read })
    expect(result).toMatchObject({ repeat: false, reason: 'the branch did not hold all of main' })
  })

  it('runs in full when main had moved on', async () => {
    commit('other.ts')
    expect((await mainRepeat({ cwd, env: merged(), read })).repeat).toBe(false)
  })

  it('runs in full when GitHub cannot be read', async () => {
    const down = async () => {
      throw new Error('GitHub answered 503')
    }
    const result = await mainRepeat({ cwd, env: merged(), read: down })
    expect(result).toEqual({
      repeat: false,
      reason: 'could not tell: GitHub answered 503',
      changedFiles: null,
    })
  })
})

describe('what the plan skips', () => {
  const available = ['sign-in', 'today-program']
  const plan = (options) =>
    buildE2EPlan({ available, runtimeFiles: ['convex/a.ts'], changedFiles: [], ...options })
  const repeat = {
    repeat: true,
    reason: 'same files',
    changedFiles: ['components/Button.tsx'],
    mainDeployed: true,
  }

  it('leaves the web flows out of a draft, and runs them once it is ready', () => {
    const pr = { eventName: 'pull_request', changedFiles: ['components/Button.tsx'] }
    expect(plan({ ...pr, draft: true }).runE2E).toBe(false)
    expect(plan({ ...pr, draft: false }).runE2E).toBe(true)
  })

  it('skips a repeat on main, but not its web flows when the backend changed', () => {
    const skip = (options) => {
      const { repeat: tests, runE2E } = plan(options)
      return { tests, runE2E }
    }
    expect(skip({ eventName: 'push', repeat })).toEqual({ tests: true, runE2E: false })
    expect(
      skip({ eventName: 'push', repeat: { ...repeat, changedFiles: ['convex/a.ts'] } })
    ).toEqual({ tests: true, runE2E: true })
    // Main's last web run was dropped, so its functions may not be on wander-fit-e2e yet
    expect(skip({ eventName: 'push', repeat: { ...repeat, mainDeployed: false } })).toEqual({
      tests: true,
      runE2E: true,
    })
    expect(skip({ eventName: 'push', repeat: { repeat: false } })).toEqual({
      tests: false,
      runE2E: true,
    })
  })

  it('never skips anything else for a pull request or a manual run', () => {
    for (const eventName of ['pull_request', 'workflow_dispatch']) {
      const changedFiles = ['components/Button.tsx']
      const { repeat: tests, runE2E } = plan({ eventName, changedFiles, repeat })
      expect({ eventName, tests, runE2E }).toEqual({ eventName, tests: false, runE2E: true })
    }
  })
})

describe('checks.yml', () => {
  it('starts a full run when a draft is marked ready', () => {
    expect(on.pull_request.types).toEqual(['opened', 'synchronize', 'reopened', 'ready_for_review'])
  })

  it('never reports the required web check from a draft', () => {
    expect(jobs['web-e2e'].name).toBe(
      "${{ github.event.pull_request.draft && 'Web E2E (waits until ready)' || 'Web E2E (advisory)' }}"
    )
  })

  // The event is in the workflow itself, so no script can skip a pull request's tests
  it('skips a test job only on a push, and only on the plan’s own word', () => {
    for (const name of ['unit-bun-shard', 'unit-rn', 'static', 'progression']) {
      expect({ name, if: jobs[name].if }).toEqual({
        name,
        if: "${{ !cancelled() && (github.event_name != 'push' || needs.e2e-plan.outputs.repeat != 'true') }}",
      })
    }
  })

  it('knows every required check by the name its job reports', () => {
    const names = Object.values(jobs).flatMap(({ name, strategy }) =>
      (strategy?.matrix.shard ?? ['']).map((shard) => name.replace('${{ matrix.shard }}', shard))
    )
    const missing = PROOF_CHECKS.filter(
      (check) => !names.some((name) => name === check || name.includes(`'${check}'`))
    )
    expect(missing).toEqual([])
  })

  it('skips no job on main whose result on the pull request it does not read', () => {
    const skipped = Object.entries(jobs).filter(([, job]) => job.if?.includes('outputs.repeat'))
    const unread = skipped.flatMap(([id, { name, strategy }]) =>
      // The Bun shards report through "Unit tests (Bun)", which fails when one of them does
      id === 'unit-bun-shard'
        ? []
        : (strategy?.matrix.shard ?? [''])
            .map((shard) => name.replace('${{ matrix.shard }}', shard))
            .filter((check) => !PROOF_CHECKS.includes(check))
    )
    // GitHub also skips a job that needs a skipped one, so such a job has to say so itself
    const ids = skipped.map(([id]) => id)
    const dragged = Object.entries(jobs).filter(
      ([id, { needs }]) => !ids.includes(id) && [needs].flat().some((need) => ids.includes(need))
    )
    expect(dragged).toEqual([])
    expect(skipped.length).toBeGreaterThan(4)
    expect(unread).toEqual([])
  })
})
