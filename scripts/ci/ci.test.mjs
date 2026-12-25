import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { parse } from 'yaml'
import TimedSequencer from '../../jest/timedSequencer.mjs'
import {
  formatDiffArgs,
  isFormattableFile,
  parseNullSeparatedPaths,
  resolveDiffBase,
  selectFormatTargets,
  root,
} from './check-format.mjs'
import { evaluateBudget, parseBudgetArgs } from './run-budgeted.mjs'
import {
  JEST_NODE_FILES,
  bunTestFiles,
  discoverJestTests,
  discoverNodeTests,
  parseArgs,
  splitFiles,
  SLOW_BUN_FILES,
  SLOW_JEST_FILES,
  takeProcesses,
  takeShard,
  selectFiles,
} from './run-bun-tests.mjs'
import { planTestRun } from './run-tests.mjs'

const checks = parse(fs.readFileSync(path.join(root, '.github/workflows/checks.yml'), 'utf8'))
const runWorkflow = parse(
  fs.readFileSync(path.join(root, '.github/workflows/web-e2e-run.yml'), 'utf8')
)
const androidWorkflow = parse(
  fs.readFileSync(path.join(root, '.github/workflows/android-e2e.yml'), 'utf8')
)
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const jestConfig = createRequire(import.meta.url)(path.join(root, 'jest.config.js'))

describe('run-budgeted', () => {
  it('parses name, max-seconds, and command after --', () => {
    expect(
      parseBudgetArgs([
        '--name',
        'Typecheck',
        '--max-seconds',
        '60',
        '--',
        'bun',
        'run',
        'typecheck',
      ])
    ).toEqual({
      name: 'Typecheck',
      maxSeconds: 60,
      command: ['bun', 'run', 'typecheck'],
    })
    expect(() => parseBudgetArgs(['--max-seconds', '60'])).toThrow(/Missing '--'/)
    expect(() => parseBudgetArgs(['--max-seconds', '0', '--', 'echo'])).toThrow(/positive number/)
    expect(() => parseBudgetArgs(['--unknown', '1', '--max-seconds', '5', '--', 'echo'])).toThrow(
      /Unknown flag/
    )
  })

  it('passes within budget, fails over budget, and preserves child exit status', () => {
    expect(
      evaluateBudget({ name: 'Typecheck', elapsedSeconds: 9.4, maxSeconds: 60, exitStatus: 0 })
    ).toEqual({
      ok: true,
      exitCode: 0,
      message: '[budget] Typecheck: 9.4s / 60s',
    })
    const over = evaluateBudget({
      name: 'Typecheck',
      elapsedSeconds: 61.2,
      maxSeconds: 60,
      exitStatus: 0,
    })
    expect(over.ok).toBe(false)
    expect(over.exitCode).toBe(1)
    expect(over.message).toContain('exceeding 60s budget')

    const failed = evaluateBudget({
      name: 'Unit',
      elapsedSeconds: 4.1,
      maxSeconds: 120,
      exitStatus: 2,
    })
    expect(failed.ok).toBe(false)
    expect(failed.exitCode).toBe(2)
  })
})

describe('check-format', () => {
  it('uses --no-renames and -z so moved and non-ASCII filenames are preserved without quoting', () => {
    expect(formatDiffArgs()).toEqual([
      'diff',
      '--no-renames',
      '--name-only',
      '-z',
      'HEAD^1',
      'HEAD',
    ])
    expect(formatDiffArgs('abc123', 'HEAD')).toEqual([
      'diff',
      '--no-renames',
      '--name-only',
      '-z',
      'abc123',
      'HEAD',
    ])
    expect(parseNullSeparatedPaths('lib/café.ts\0app/(athlete)/index.tsx\0')).toEqual([
      'lib/café.ts',
      'app/(athlete)/index.tsx',
    ])
    expect(isFormattableFile('lib/café.ts')).toBe(true)
  })

  it('uses the push event before SHA on multi-commit pushes and HEAD^1 otherwise', () => {
    const sha = 'a'.repeat(40)
    expect(resolveDiffBase({ eventName: 'push', pushBefore: sha })).toBe(sha)
    expect(resolveDiffBase({ eventName: 'push', pushBefore: '0'.repeat(40) })).toBe('HEAD^1')
    expect(resolveDiffBase({ eventName: 'push', pushBefore: '' })).toBe('HEAD^1')
    expect(resolveDiffBase({ eventName: 'pull_request', pushBefore: sha })).toBe('HEAD^1')
  })

  it('filters to formattable extensions and excludes generated/ignored folders', () => {
    expect(isFormattableFile('app/(athlete)/index.tsx')).toBe(true)
    expect(isFormattableFile('scripts/ci/check-format.mjs')).toBe(true)
    expect(isFormattableFile('package.json')).toBe(true)
    expect(isFormattableFile('README.md')).toBe(false)
    expect(isFormattableFile('convex/_generated/api.d.ts')).toBe(false)
    expect(isFormattableFile('docs/first-run-v2/prototype/athlete.js')).toBe(false)
    expect(isFormattableFile('assets/lottie/sports/basketball.json')).toBe(false)
    expect(isFormattableFile('tsconfig.base.json')).toBe(false)
    expect(isFormattableFile('bun.lock')).toBe(false)
  })

  it('errors when git diff is unavailable, skips non-formattable diffs, and checks existing changed files', () => {
    expect(selectFormatTargets({ changedFiles: null }).mode).toBe('error')
    expect(
      selectFormatTargets({ changedFiles: ['README.md', 'docs/BUILDS.md'], exists: () => true })
        .mode
    ).toBe('skip')
    expect(
      selectFormatTargets({
        changedFiles: ['app/(athlete)/index.tsx', 'lib/deleted.ts', 'README.md'],
        exists: (file) => file !== 'lib/deleted.ts',
      })
    ).toMatchObject({
      mode: 'check',
      files: ['app/(athlete)/index.tsx'],
    })
  })
})

describe('CI workflow speed and budgets', () => {
  it('does not fail the advisory E2E check when the run was cancelled', () => {
    const advisory = checks.jobs['web-e2e']
    expect(advisory.if).toContain('!cancelled()')
    expect(advisory.if).not.toContain('always()')
  })

  it('splits unit tests into three Bun and four Jest shards, and checks static in one job', () => {
    expect(checks.jobs.unit).toBeUndefined()
    expect(checks.jobs.typecheck).toBeUndefined()
    expect(checks.jobs.lint).toBeUndefined()
    for (const name of [
      'unit-bun-shard',
      'unit-bun',
      'unit-rn',
      'static',
      'progression',
      'e2e-plan',
      'web-e2e',
    ]) {
      expect(checks.jobs[name]['timeout-minutes']).toBeGreaterThan(0)
    }

    const bun = checks.jobs['unit-bun-shard']
    expect(bun.name).toBe('Unit tests (Bun ${{ matrix.shard }}/3)')
    expect(bun.strategy['fail-fast']).toBe(false)
    expect(bun.strategy.matrix.shard).toEqual([1, 2, 3])
    const bunRun = bun.steps.find((s) => (s.run || '').includes('test:unit'))
    expect(bunRun.run).toContain('run-budgeted.mjs')
    expect(bunRun.run).toContain(
      '--max-seconds 45 -- bun run test:unit --shard ${{ matrix.shard }}/3 --processes 4 --randomize'
    )
    // The required check. A skipped job counts as passed, so it always runs and reads the result.
    const gate = checks.jobs['unit-bun']
    expect(gate.name).toBe('Unit tests (Bun)')
    expect(gate.needs).toEqual(['e2e-plan', 'unit-bun-shard'])
    expect(gate.if).toBe(
      "${{ always() && (github.event_name != 'push' || needs.e2e-plan.outputs.repeat != 'true') }}"
    )
    expect(gate.steps.map((s) => s.run)).toEqual([
      'test "${{ needs.unit-bun-shard.result }}" = success',
    ])

    const rn = checks.jobs['unit-rn']
    expect(rn.name).toBe('Unit tests (Jest RN ${{ matrix.shard }}/4)')
    expect(rn.strategy['fail-fast']).toBe(false)
    expect(rn.strategy.matrix.shard).toEqual([1, 2, 3, 4])
    const jestCache = rn.steps.find((s) => s.with?.path === '.jest-cache')
    expect(jestCache.uses).toMatch(/^actions\/cache@/)
    // Babel's output depends on the Node version and the configs, so a cache from others is no use
    expect(rn.steps.find((s) => s.id === 'node').uses).toMatch(/^actions\/setup-node@/)
    const sameOutput =
      "jest-${{ runner.os }}-${{ steps.node.outputs.node-version }}-${{ hashFiles('bun.lock', 'jest.config.js', 'babel.config.js') }}-"
    expect(jestCache.with.key).toBe(sameOutput + 'shard-${{ matrix.shard }}')
    expect(jestCache.with['restore-keys'].trim().split('\n')).toEqual([
      sameOutput,
      'jest-${{ runner.os }}-',
    ])
    const rnRun = rn.steps.find((s) => (s.run || '').includes('jest'))
    expect(rnRun.run).toContain('run-budgeted.mjs')
    expect(rnRun.run).toContain(
      '--max-seconds 75 -- ./node_modules/.bin/jest --ci --randomize --cacheDirectory=.jest-cache --shard=${{ matrix.shard }}/4'
    )

    const stat = checks.jobs.static
    expect(stat.name).toBe('Typecheck, lint & format')
    expect(stat['timeout-minutes']).toBe(3)
    expect(stat.steps[0].with['fetch-depth']).toBe(
      "${{ github.event_name == 'push' && '0' || '2' }}"
    )
    const staticRun = stat.steps.find((s) => (s.run || '').includes('bun run lint'))
    expect(staticRun.run).toContain('run-budgeted.mjs')
    expect(staticRun.run).toContain('--max-seconds 45')
    expect(staticRun.run).toContain('bun run typecheck && bun run lint && bun run format:check')
    expect(staticRun.env.GITHUB_EVENT_NAME).toBe('${{ github.event_name }}')
    expect(staticRun.env.GITHUB_PUSH_BEFORE).toBe('${{ github.event.before }}')

    const backendCache = checks.jobs.progression.steps.find((s) => s.id === 'convex-backend-cache')
    expect(backendCache.uses).toMatch(/^actions\/cache@/)
    expect(backendCache.with.key).toContain(
      'fcc51faa1168011819eec9aba85bf6959a6a7ce3929381cdc21c7da29f4bf3d5'
    )
    const download = checks.jobs.progression.steps.find((s) =>
      (s.run || '').includes('sha256sum --check')
    )
    expect(download.if).toBe("steps.convex-backend-cache.outputs.cache-hit != 'true'")

    expect(pkg.scripts.typecheck).toBe('tsgo --noEmit')
    expect(pkg.scripts['typecheck:tsc']).toBe('tsc --noEmit')
    expect(pkg.scripts['test:unit']).toBe('node scripts/ci/run-bun-tests.mjs')
    expect(pkg.scripts['test:jest']).toBe('jest')
    expect(pkg.scripts.test).toBe('node scripts/ci/run-tests.mjs')
    expect(pkg.scripts['test:ci']).toBe(
      'node scripts/ci/run-bun-tests.mjs --randomize && jest --ci --randomize'
    )

    for (const current of [
      bun,
      rn,
      stat,
      checks.jobs.progression,
      runWorkflow.jobs['e2e-build'],
      runWorkflow.jobs['e2e-shard'],
    ]) {
      expect(current.steps.some((s) => s.uses === './.github/actions/install')).toBe(true)
      expect(current.steps[0].with?.filter).toBe('blob:none')
    }
  })

  it('installs packages in one place, with one retry and no Bun package cache', () => {
    const install = fs.readFileSync(path.join(root, '.github/actions/install/action.yml'), 'utf8')
    const { run } = parse(install).runs.steps.find((s) => s.run)
    // `bun` here logs its call, then exits with the next code in $CODES.
    const runInstall = (codes) => {
      const bun = `bun() { echo "bun $*"; set -- $CODES; CODES="\${*:2}"; return "$1"; }; sleep() { :; }`
      const { status, stdout } = spawnSync('bash', ['-e', '-c', `${bun}\n${run}`], {
        env: { ...process.env, CODES: codes },
        encoding: 'utf8',
      })
      return [
        status,
        stdout.split('\n').filter((l) => l === 'bun install --frozen-lockfile').length,
      ]
    }
    expect(runInstall('0')).toEqual([0, 1])
    expect(runInstall('1 0')).toEqual([0, 2])
    expect(runInstall('1 1')).toEqual([1, 2])

    // android-e2e.yml is left alone: gallery-android.mjs trusts one exact version of it
    for (const file of ['checks', 'web-e2e-run', 'nightly-e2e']) {
      const text = fs.readFileSync(path.join(root, `.github/workflows/${file}.yml`), 'utf8')
      expect(text).toContain('uses: ./.github/actions/install')
      expect(text).not.toMatch(/bun install|setup-bun|\.bun\/install/)
    }
    // Jest, Convex, Metro and the browsers keep their caches
    const keep = [
      checks.jobs['unit-rn'],
      checks.jobs.progression,
      runWorkflow.jobs['e2e-build'],
      runWorkflow.jobs['e2e-shard'],
    ]
    const cached = (job) => job.steps.some((s) => String(s.uses).startsWith('actions/cache@'))
    expect(keep.map(cached)).toEqual([true, true, true, true])
  })

  it('pins the Node 24 majors of the GitHub actions in checks and Android E2E', () => {
    const want = {
      'actions/checkout': 'v7',
      'actions/cache': 'v6',
      'actions/setup-node': 'v7',
      'actions/upload-artifact': 'v7',
      'actions/download-artifact': 'v8',
      'actions/setup-java': 'v6',
    }
    const stale = []
    for (const [file, workflow] of [
      ['checks.yml', checks],
      ['android-e2e.yml', androidWorkflow],
    ]) {
      for (const [jobName, job] of Object.entries(workflow.jobs)) {
        for (const step of job.steps || []) {
          const [action, version] = String(step.uses || '').split('@')
          if (want[action] && version !== want[action]) {
            stale.push(`${file} ${jobName}: ${step.uses}`)
          }
          if (action === 'actions/setup-node') expect(step.with['node-version']).toBe(22)
        }
      }
    }
    expect(stale).toEqual([])
  })

  it('ships valid oxlint, oxfmt, and hk configs', () => {
    const oxlint = JSON.parse(fs.readFileSync(path.join(root, '.oxlintrc.json'), 'utf8'))
    expect(oxlint.categories.correctness).toBe('error')
    expect(oxlint.categories.suspicious).toBe('error')

    const oxfmt = JSON.parse(fs.readFileSync(path.join(root, '.oxfmtrc.json'), 'utf8'))
    expect(oxfmt.semi).toBe(false)
    expect(oxfmt.singleQuote).toBe(true)

    const hk = fs.readFileSync(path.join(root, 'hk.pkl'), 'utf8')
    expect(hk).toContain('Builtins.oxfmt')
    expect(hk).toContain('Builtins.oxlint')
    expect(hk).toContain('bun run typecheck')
  })
})

describe('Node test split between bun test and Jest', () => {
  const nodeProject = jestConfig.projects.find((p) => p.displayName === 'node')
  const jestNodeFiles = nodeProject.testMatch.map((m) => m.replace('<rootDir>/', '')).sort()

  it('gives every Node test file to exactly one runner', () => {
    const all = discoverNodeTests()
    const bun = bunTestFiles()
    expect(all.length).toBeGreaterThan(100)
    expect(jestNodeFiles).toEqual([...JEST_NODE_FILES].sort())

    const overlap = bun.filter((file) => jestNodeFiles.includes(file))
    expect(overlap).toEqual([])
    const missed = all.filter((file) => !bun.includes(file) && !jestNodeFiles.includes(file))
    expect(missed).toEqual([])
    const unknownJest = jestNodeFiles.filter((file) => !all.includes(file))
    expect(unknownJest).toEqual([])
    expect(bun.length + jestNodeFiles.length).toBe(all.length)
  })

  it('runs the Chromium integration suite on a Jest shard outside the Bun unit budget', () => {
    const file = 'scripts/verify/pw-runner.test.mjs'
    expect(planTestRun({ argv: [file] }).runs).toEqual([
      { runner: 'jest', args: ['--runTestsByPath', file] },
    ])
  })

  it('matches what Jest itself lists for its node project', () => {
    const listed = spawnSync(
      path.join(root, 'node_modules/.bin/jest'),
      ['--listTests', '--selectProjects', 'node'],
      { cwd: root, encoding: 'utf8' }
    )
    expect(listed.status).toBe(0)
    const files = listed.stdout
      .split('\n')
      // Jest also prints "Running one project: node" to stdout.
      .filter((line) => path.isAbsolute(line))
      .map((file) => path.relative(root, file).split(path.sep).join('/'))
      .sort()
    expect(files).toEqual([...JEST_NODE_FILES].sort())
  })

  it('forwards bun test flags and narrows files by path pattern', () => {
    expect(parseArgs(['--randomize', '--seed', '42', 'convex/__tests__/users'])).toEqual({
      flags: ['--randomize', '--seed', '42'],
      patterns: ['convex/__tests__/users'],
    })
    expect(parseArgs(['--', '--bail', './landing/app.test.mjs'])).toEqual({
      flags: ['--bail'],
      patterns: ['./landing/app.test.mjs'],
    })
    expect(parseArgs(['--bail', '3', 'convex/'])).toEqual({
      flags: ['--bail', '3'],
      patterns: ['convex/'],
    })
    expect(
      selectFiles(['convex/__tests__/users.test.ts', 'lib/__tests__/a.test.ts'], ['./lib/'])
    ).toEqual(['lib/__tests__/a.test.ts'])
    expect(selectFiles(['a.test.ts'], [])).toEqual(['a.test.ts'])
  })

  it('routes filtered `bun run test` patterns to the matching runner(s) and rejects zero matches', () => {
    const bunFiles = ['convex/__tests__/userPrograms.test.ts', 'lib/__tests__/coachSeal.test.ts']
    const jestFiles = [
      'landing/app.test.mjs',
      'app/(athlete)/__tests__/today.test.tsx',
      'components/board/__tests__/CoachSeal.test.tsx',
    ]

    expect(
      planTestRun({ argv: ['convex/__tests__/userPrograms.test.ts'], bunFiles, jestFiles })
    ).toEqual({
      error: null,
      runs: [{ runner: 'bun', args: ['test', './convex/__tests__/userPrograms.test.ts'] }],
    })

    expect(
      planTestRun({ argv: ['app/(athlete)/__tests__/today.test.tsx'], bunFiles, jestFiles })
    ).toEqual({
      error: null,
      runs: [
        { runner: 'jest', args: ['--runTestsByPath', 'app/(athlete)/__tests__/today.test.tsx'] },
      ],
    })

    expect(planTestRun({ argv: ['CoachSeal'], bunFiles, jestFiles })).toEqual({
      error: null,
      runs: [
        {
          runner: 'jest',
          args: ['--runTestsByPath', 'components/board/__tests__/CoachSeal.test.tsx'],
        },
      ],
    })

    expect(planTestRun({ argv: ['coachSeal'], bunFiles, jestFiles })).toEqual({
      error: null,
      runs: [{ runner: 'bun', args: ['test', './lib/__tests__/coachSeal.test.ts'] }],
    })

    expect(
      planTestRun({
        argv: ['convex/__tests__/userPrograms.test.ts', 'landing/app.test.mjs'],
        bunFiles,
        jestFiles,
      })
    ).toEqual({
      error: null,
      runs: [
        { runner: 'bun', args: ['test', './convex/__tests__/userPrograms.test.ts'] },
        { runner: 'jest', args: ['--runTestsByPath', 'landing/app.test.mjs'] },
      ],
    })

    const missing = planTestRun({ argv: ['does-not-exist'], bunFiles, jestFiles })
    expect(missing.error).toContain('No test files matched')
    expect(missing.runs).toEqual([])

    expect(planTestRun({ argv: [], bunFiles, jestFiles })).toEqual({
      error: null,
      runs: [
        {
          runner: 'bun',
          args: [
            'test',
            './convex/__tests__/userPrograms.test.ts',
            './lib/__tests__/coachSeal.test.ts',
          ],
        },
        { runner: 'jest', args: [] },
      ],
    })

    expect(
      planTestRun({
        argv: ['--ci', 'contact.test.'],
        bunFiles: ['convex/__tests__/contact.test.ts'],
        jestFiles: ['landing/contact.test.mjs'],
      })
    ).toEqual({
      error: null,
      runs: [
        { runner: 'bun', args: ['test', './convex/__tests__/contact.test.ts'] },
        { runner: 'jest', args: ['--ci', '--runTestsByPath', 'landing/contact.test.mjs'] },
      ],
    })

    expect(
      planTestRun({
        argv: ['--runInBand', 'convex/__tests__/userPrograms.test.ts', 'landing/app.test.mjs'],
        bunFiles,
        jestFiles,
      })
    ).toEqual({
      error: null,
      runs: [
        { runner: 'bun', args: ['test', './convex/__tests__/userPrograms.test.ts'] },
        { runner: 'jest', args: ['--runInBand', '--runTestsByPath', 'landing/app.test.mjs'] },
      ],
    })

    expect(planTestRun({ argv: ['--ci'], bunFiles, jestFiles })).toEqual({
      error: null,
      runs: [
        {
          runner: 'bun',
          args: [
            'test',
            './convex/__tests__/userPrograms.test.ts',
            './lib/__tests__/coachSeal.test.ts',
          ],
        },
        { runner: 'jest', args: ['--ci'] },
      ],
    })

    expect(planTestRun({ argv: ['--listTests'], bunFiles, jestFiles })).toEqual({
      error: null,
      runs: [{ runner: 'jest', args: ['--listTests'] }],
    })

    expect(
      planTestRun({
        argv: ['--listTests', 'convex/__tests__/userPrograms.test.ts'],
        bunFiles,
        jestFiles,
      })
    ).toEqual({
      error: null,
      runs: [{ runner: 'jest', args: ['--listTests', 'convex/__tests__/userPrograms.test.ts'] }],
    })

    expect(
      planTestRun({
        argv: ['--clearCache', 'convex/__tests__/userPrograms.test.ts'],
        bunFiles,
        jestFiles,
      })
    ).toEqual({
      error: null,
      runs: [{ runner: 'jest', args: ['--clearCache', 'convex/__tests__/userPrograms.test.ts'] }],
    })

    expect(
      planTestRun({
        argv: ['--listTests', 'landing/app.test.mjs'],
        bunFiles,
        jestFiles,
      })
    ).toEqual({
      error: null,
      runs: [{ runner: 'jest', args: ['--listTests', 'landing/app.test.mjs'] }],
    })

    expect(
      planTestRun({
        argv: ['--testTimeout', '10000'],
        bunFiles,
        jestFiles,
      })
    ).toEqual({
      error: null,
      runs: [
        {
          runner: 'bun',
          args: [
            'test',
            '--timeout',
            '10000',
            './convex/__tests__/userPrograms.test.ts',
            './lib/__tests__/coachSeal.test.ts',
          ],
        },
        { runner: 'jest', args: ['--testTimeout', '10000'] },
      ],
    })

    expect(
      planTestRun({
        argv: ['--testTimeout', '10000', 'convex/__tests__/userPrograms.test.ts'],
        bunFiles,
        jestFiles,
      })
    ).toEqual({
      error: null,
      runs: [
        {
          runner: 'bun',
          args: ['test', '--timeout', '10000', './convex/__tests__/userPrograms.test.ts'],
        },
      ],
    })

    expect(
      planTestRun({
        argv: ['--testTimeout=10000', 'landing/app.test.mjs'],
        bunFiles,
        jestFiles,
      })
    ).toEqual({
      error: null,
      runs: [
        {
          runner: 'jest',
          args: ['--testTimeout=10000', '--runTestsByPath', 'landing/app.test.mjs'],
        },
      ],
    })

    const unmatchedBun = spawnSync(
      'node',
      [path.join(root, 'scripts/ci/run-bun-tests.mjs'), 'does-not-exist-xyz'],
      { cwd: root, encoding: 'utf8' }
    )
    expect(unmatchedBun.status).toBe(1)
  })

  it('discovers the exact set of test files Jest itself lists across all projects', () => {
    const listed = spawnSync(path.join(root, 'node_modules/.bin/jest'), ['--listTests'], {
      cwd: root,
      encoding: 'utf8',
    })
    expect(listed.status).toBe(0)
    const files = listed.stdout
      .split('\n')
      .filter((line) => path.isAbsolute(line))
      .map((file) => path.relative(root, file).split(path.sep).join('/'))
      .sort()
    expect(discoverJestTests()).toEqual(files)
    // Starts Jest: about a second, but it has passed 5 s on a busy Mac.
  }, 30_000)

  it('gives every file to exactly one process', () => {
    const files = bunTestFiles()
    const groups = splitFiles(files, 4)
    expect(groups.length).toBe(4)
    expect(groups.flat().sort()).toEqual(files)
    expect(splitFiles(['a', 'b'], 4)).toEqual([['a'], ['b']])
  })

  it('gives a process with a slow file less else to do', () => {
    expect(splitFiles(['a', 'b', 'c', 'd', 'e'], 2, { b: 9, d: 5, e: 5 })).toEqual([
      ['b', 'a', 'c'],
      ['d', 'e'],
    ])
    // A renamed or deleted file would leave its time behind
    const files = bunTestFiles()
    expect(Object.keys(SLOW_BUN_FILES).filter((file) => !files.includes(file))).toEqual([])
  })

  it('starts what failed last time, then the slowest Jest files', () => {
    const [slowest, second] = Object.entries(SLOW_JEST_FILES)
      .sort(([, a], [, b]) => b - a)
      .map(([file]) => file)
    const names = ['no-time.test.ts', second, 'failed.test.ts', slowest]
    // The bigger file has no time, so going by size would put it before the slow ones
    const hasteFS = { getSize: (file) => (file.endsWith('no-time.test.ts') ? 9 : 1) }
    const context = { config: { cache: false }, hasteFS }
    const sequencer = new TimedSequencer()
    sequencer.hasFailed = (test) => test.path.endsWith('failed.test.ts')
    const sorted = sequencer.sort(names.map((file) => ({ path: path.join(root, file), context })))
    expect(sorted.map((test) => path.relative(root, test.path))).toEqual([
      'failed.test.ts',
      slowest,
      second,
      'no-time.test.ts',
    ])
  })

  it('shares the slow Jest files between the four shards', () => {
    expect(jestConfig.testSequencer).toBe('<rootDir>/jest/timedSequencer.mjs')
    const files = discoverJestTests()
    expect(Object.keys(SLOW_JEST_FILES).filter((file) => !files.includes(file))).toEqual([])
    // Each shard is a process of its own, and may find the files in another order
    const shards = [1, 2, 3, 4].map((shardIndex) => {
      const found = files.map((file) => ({ path: path.join(root, file) }))
      if (shardIndex % 2) found.reverse()
      return new TimedSequencer()
        .shard(found, { shardIndex, shardCount: 4 })
        .map((test) => path.relative(root, test.path).split(path.sep).join('/'))
    })
    expect(shards.flat().sort()).toEqual(files)
    const seconds = shards.map((shard) =>
      shard.reduce((sum, file) => sum + (SLOW_JEST_FILES[file] ?? 1), 0)
    )
    expect(Math.max(...seconds) - Math.min(...seconds)).toBeLessThanOrEqual(2)
  })

  it('reads --shard and passes the other args on', () => {
    expect(takeShard(['--shard', '2/2', '--randomize'])).toEqual({
      shard: 2,
      shards: 2,
      rest: ['--randomize'],
    })
    expect(takeShard(['--randomize'])).toEqual({ shard: 1, shards: 1, rest: ['--randomize'] })
    for (const bad of [['0/2'], ['3/2'], ['1'], ['--randomize'], []]) {
      expect(() => takeShard(['--shard', ...bad])).toThrow('--shard needs')
    }
    expect(() => takeShard(['--shard=1/2'])).toThrow('with a space')
  })

  it('runs every file in exactly one of the three shards', () => {
    const all = bunTestFiles()
    expect(splitFiles(all, 3).flat().sort()).toEqual([...all].sort())
    const files = [
      'lib/__tests__/weeksOnPlan.test.ts',
      'convex/__tests__/userMaxes.test.ts',
      'lib/__tests__/whatsNew.test.ts',
    ]
    const ran = (...args) => {
      const { status, stdout, stderr } = spawnSync(
        'node',
        [path.join(root, 'scripts/ci/run-bun-tests.mjs'), ...args, ...files],
        { cwd: root, encoding: 'utf8' }
      )
      expect(status).toBe(0)
      const [, tests, of] = /Ran (\d+) tests across (\d+) file/.exec(`${stdout}${stderr}`)
      return [Number(tests), Number(of)]
    }
    const shards = ['1/3', '2/3', '3/3'].map((shard) => ran('--shard', shard))
    const together = ran()
    expect([...shards, together].map(([, count]) => count)).toEqual([1, 1, 1, 3])
    // The files hold different numbers of tests, so the same one twice would not add up.
    const tests = shards.map(([count]) => count)
    expect(new Set(tests).size).toBe(3)
    expect(tests[0] + tests[1] + tests[2]).toBe(together[0])
  }, 30_000)

  it('reads --processes and passes the other args on', () => {
    expect(takeProcesses(['--processes', '4', '--randomize'])).toEqual({
      processes: 4,
      rest: ['--randomize'],
    })
    expect(takeProcesses(['--randomize'])).toEqual({ processes: 1, rest: ['--randomize'] })
    for (const bad of [['0'], ['1.5'], ['--randomize'], []]) {
      expect(() => takeProcesses(['--processes', ...bad])).toThrow('--processes needs')
    }
    expect(() => takeProcesses(['--processes=4'])).toThrow('with a space')
  })

  it('fails when one of several processes fails, and still shows every log', () => {
    const run = (...args) =>
      spawnSync('node', [path.join(root, 'scripts/ci/run-bun-tests.mjs'), ...args], {
        cwd: root,
        encoding: 'utf8',
      })
    const files = ['lib/__tests__/weeksOnPlan.test.ts', 'convex/__tests__/userMaxes.test.ts']
    const good = run('--processes', '2', ...files)
    expect(good.stdout).toContain('all 2 files passed in 2 processes')
    expect(good.status).toBe(0)
    // Only one of the two files has a test with this name; bun fails the other.
    const bad = run('--processes', '2', '-t', 'exactly 3 core lifts', ...files)
    expect(bad.status).toBe(1)
    expect(bad.stdout).toContain('process 1 of 2')
    // Bun's own output, not only the runner's headings.
    expect(bad.stdout).toContain('Ran 1 test across 1 file.')
    expect(bad.stdout).toContain('matched 0 tests')
    expect(bad.stdout).toContain('FAILED in process 2 of 2')
  }, 30_000)
})
