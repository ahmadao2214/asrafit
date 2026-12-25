#!/usr/bin/env node
// Runs only the tests a branch can have changed: `bun run test:changed`.
// CI still runs every test, so this is the quick local check, not the gate.
//
// A test counts as affected when a changed file is the test itself, a file it imports
// (through any number of files), or a file whose path it names in order to read it.
// A test that lists a folder, itself or through a helper, always runs: a new file can break it.
//
// Usage:
//   node scripts/ci/affected-tests.mjs                 branch and uncommitted work against origin/main
//   node scripts/ci/affected-tests.mjs --list          print the files and why, run nothing
//   node scripts/ci/affected-tests.mjs --base HEAD~1   compare with another commit
//   node scripts/ci/affected-tests.mjs --workers 1     Jest workers, 2 unless you say otherwise
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { discoverJestTests, discoverNodeTests, root } from './run-bun-tests.mjs'
import split from './node-test-split.cjs'

const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/
const IGNORED = /^(?:\.claude|docs|e2e-artifacts|dist[^/]*)\//
// Files every test of a runner goes through. The graph can't narrow these down.
const SHARED = [
  /^(?:package\.json|bun\.lock|bunfig\.toml|jest\.config\.js|babel\.config\.js|tamagui\.config\.ts|tsconfig[^/]*\.json)$/,
  /^patches\//,
  /^babel\/[^/]+$/,
  /^jest\/(?:importMetaPlugin|reanimatedPackageMock|reanimatedMock|skiaMock|timedSequencer)\.\w+$/,
  // Says which runner a test belongs to.
  /^scripts\/ci\/node-test-split\.cjs$/,
]
// These list folders too, but each starts Chromium, so they run only when something they name changed.
const STARTS_BROWSER = new Set([
  'scripts/verify/pw-runner.test.mjs',
  'landing/workout.test.mjs',
  'lib/__tests__/webReplayPrivacy.test.ts',
])
const PLATFORMS = ['', '.native', '.ios', '.android', '.web']
const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json']

export const isShared = (file) => SHARED.some((pattern) => pattern.test(file))

/** What one source file imports, which paths it names, and whether it lists folders. */
export function readLinks(source) {
  // A type is gone before a test runs, so an `import type` can't break one.
  const code = source.replace(
    /\b(?:import|export)\s+type\s+(?:\{[^}]*\}|\*(?:\s+as\s+\w+)?|\w+)\s*from\s*(['"])[^'"]+\1/g,
    ''
  )
  const imports = new Set()
  const specifier =
    /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire(?:\.resolve|\.requireActual)?\s*\(\s*|\bjest\.\w+(?:<[^>]*>)?\s*\(\s*|\brequireActual(?:<[^(]*>)?\s*\(\s*)(['"`])([^'"`\n]+)\1/g
  for (const match of code.matchAll(specifier)) imports.add(match[2])

  const names = new Set()
  const usesFiles =
    /\b(?:readFile|readFileSync|readdirSync|readdir|existsSync|statSync|spawnSync|spawn|execFileSync|execSync|execFile|Bun\.file)\b/.test(
      code
    )
  if (usesFiles) {
    for (const match of code.matchAll(/(['"`])([^'"`\n]{2,200})\1/g)) {
      // `fixtures/${name}.json` names the folder.
      const written = match[2].replace(/\/[^/]*\$\{.*$/, '')
      const name = written.replace(/^(?:\.{1,2}\/)+/, '').replace(/\/$/, '')
      if (/[/.]/.test(name) && /^[\w@()[\].+/-]+$/.test(name)) names.add(name)
    }
  }
  return {
    imports: [...imports],
    names: [...names],
    listsFolders: /\b(?:readdirSync|readdir|opendirSync)\b|['"]ls-files['"]/.test(code),
  }
}

/**
 * For every file, the files it depends on. `read` returns a file's text. `files` has to hold the
 * deleted ones too, or nothing shows that an import of one is now broken.
 */
export function buildGraph(files, read) {
  const known = new Set(files)
  const byName = new Map()
  for (const file of files) {
    const name = path.posix.basename(file)
    byName.set(name, [...(byName.get(name) ?? []), file])
  }
  const under = new Map()
  for (const file of files)
    for (let dir = path.posix.dirname(file); dir !== '.'; dir = path.posix.dirname(dir))
      under.set(dir, [...(under.get(dir) ?? []), file])
  const folders = [...under.keys()]
  const resolve = (from, target) => {
    const base = target.startsWith('.')
      ? path.posix.join(path.posix.dirname(from), target)
      : path.posix.normalize(target)
    const found = known.has(base) ? [base] : []
    // Every platform's version counts: a test may load any of them.
    const stem = base.replace(/\.[cm]?[jt]sx?$/, '')
    for (const platform of PLATFORMS)
      for (const extension of EXTENSIONS)
        for (const file of [
          `${base}${platform}${extension}`,
          `${stem}${platform}${extension}`,
          `${base}/index${platform}${extension}`,
        ])
          if (known.has(file)) found.push(file)
    // convex/_generated/*.d.ts imports every backend file, but only for its types.
    return found.filter((file) => !file.endsWith('.d.ts'))
  }

  const graph = new Map()
  for (const file of files) {
    if (!SOURCE.test(file) || file.endsWith('.d.ts') || IGNORED.test(file)) continue
    const { imports, names, listsFolders } = readLinks(read(file) ?? '')
    const needs = new Set()
    for (const target of imports) for (const found of resolve(file, target)) needs.add(found)
    for (const name of names)
      for (const found of byName.get(path.posix.basename(name)) ?? [])
        if (found === name || found.endsWith(`/${name}`)) needs.add(found)
    for (const name of names)
      if (name.includes('/'))
        for (const folder of folders)
          if (folder === name || folder.endsWith(`/${name}`))
            for (const found of under.get(folder)) needs.add(found)
    // Two places load a whole folder: convex-test takes the backend through this helper, and the
    // landing tests serve the site they sit beside.
    if (file === 'jest/convexModules.ts')
      for (const found of files)
        if (/^convex\/(?!__tests__\/).*\.ts$/.test(found) && !found.endsWith('.d.ts'))
          needs.add(found)
    if (/^landing\/[^/]+\.test\.mjs$/.test(file))
      for (const found of files)
        if (found.startsWith('landing/') && !found.includes('.test.')) needs.add(found)
    needs.delete(file)
    graph.set(file, { needs, listsFolders: listsFolders && file !== 'jest/convexModules.ts' })
  }
  return graph
}

/** The tests to run for these changed files, each with the reason it was picked. */
export function affectedTests({ graph, tests, changed }) {
  const usedBy = new Map()
  for (const [file, { needs }] of graph)
    for (const need of needs) usedBy.set(need, [...(usedBy.get(need) ?? []), file])

  const cause = new Map(changed.map((file) => [file, file]))
  const queue = [...changed]
  while (queue.length) {
    const file = queue.shift()
    for (const user of usedBy.get(file) ?? [])
      if (!cause.has(user)) {
        cause.set(user, cause.get(file))
        queue.push(user)
      }
  }
  // Which files list a folder, themselves or through what they import.
  const lists = new Set([...graph].filter(([, links]) => links.listsFolders).map(([file]) => file))
  for (const file of lists) for (const user of usedBy.get(file) ?? []) lists.add(user)

  const picked = new Map()
  for (const test of tests) {
    if (cause.has(test)) picked.set(test, cause.get(test))
    else if (changed.length && lists.has(test) && !STARTS_BROWSER.has(test))
      picked.set(test, 'lists a folder')
  }
  return picked
}

function git(args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })
  if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr.trim()}`)
  return result.stdout.split('\0').filter(Boolean)
}

/** Everything different from where this branch left `base`, committed or not. */
function changedFiles(base) {
  const start = spawnSync('git', ['merge-base', base, 'HEAD'], { cwd: root, encoding: 'utf8' })
  if (start.status !== 0) throw new Error(`No common commit with ${base}. Run: git fetch origin`)
  return [
    ...new Set([
      ...git(['diff', '--no-renames', '--name-only', '-z', start.stdout.trim()]),
      ...git(['ls-files', '--others', '--exclude-standard', '-z']),
    ]),
  ].sort()
}

/** Reads the command line. An option it doesn't know is an error, or a typo would run the tests. */
export function parseOptions(argv) {
  const options = { list: false, base: 'origin/main', workers: '2' }
  const args = argv.flatMap((arg) => {
    const at = arg.startsWith('--') ? arg.indexOf('=') : -1
    return at === -1 ? [arg] : [arg.slice(0, at), arg.slice(at + 1)]
  })
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--list') options.list = true
    else if ((args[i] === '--base' || args[i] === '--workers') && args[i + 1])
      options[args[i].slice(2)] = args[++i]
    else if (args[i] !== '--') throw new Error(`Unknown option ${args[i]}`)
  }
  return options
}

function main(argv) {
  const { list, base, workers } = parseOptions(argv)
  const changed = changedFiles(base)
  const files = [...new Set([...git(['ls-files', '-z']), ...changed])]
  const graph = buildGraph(files, (file) => {
    const full = path.join(root, file)
    return fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : ''
  })
  const jestTests = new Set(discoverJestTests())
  const tests = [...new Set([...discoverNodeTests(), ...jestTests])]
  const picked = affectedTests({ graph, tests, changed })
  const names = [...picked.keys()].sort()
  const jest = names.filter((name) => jestTests.has(name))
  const bun = names.filter((name) => !jestTests.has(name))

  console.log(
    `[changed] ${changed.length} changed files, ${names.length} of ${tests.length} test files: ${bun.length} on bun test, ${jest.length} on Jest`
  )
  const shared = changed.filter(isShared)
  if (shared.length)
    console.log(
      `[changed] ${shared.join(', ')} can reach every test. CI runs them all; this doesn't.`
    )
  if (list) {
    for (const name of names) console.log(`${name}  <- ${picked.get(name)}`)
    return 0
  }

  // Both always run, so one call shows every failure.
  const run = (command, args) =>
    spawnSync(command, args, { cwd: root, stdio: 'inherit' }).status ?? 1
  const slow = (name) => split.SLOW_BUN_FILES[name] ?? 0
  const bunStatus = bun.length
    ? run('bun', ['test', ...bun.toSorted((a, b) => slow(a) - slow(b)).map((name) => `./${name}`)])
    : 0
  const jestStatus = jest.length
    ? run(path.join(root, 'node_modules/.bin/jest'), [
        `--maxWorkers=${workers}`,
        '--runTestsByPath',
        ...jest,
      ])
    : 0
  return bunStatus || jestStatus
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2))
}
