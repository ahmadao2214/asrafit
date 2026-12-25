#!/usr/bin/env node
// Runs the pure-Node unit tests natively on `bun test`, which is many times
// faster than Jest's Babel-transformed `node` project. The few files that still
// need Jest (jsdom, jest.mock hoisting of React Native/Expo, async fake timers)
// are listed in node-test-split.cjs and stay in Jest's `node` project, so the
// two runners split the Node tests exactly (checked in ci.test.mjs).
//
// Usage:
//   node scripts/ci/run-bun-tests.mjs [bun test flags] [path patterns]
//   node scripts/ci/run-bun-tests.mjs --randomize
//   node scripts/ci/run-bun-tests.mjs --processes 4   (CI: share the files between processes)
//   node scripts/ci/run-bun-tests.mjs --shard 1/3     (CI: run one share of the files)
//   node scripts/ci/run-bun-tests.mjs convex/__tests__/userPrograms
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import split from './node-test-split.cjs'

export const { NODE_TEST_ROOTS, JEST_RN_ROOTS, JEST_NODE_FILES, SLOW_BUN_FILES, SLOW_JEST_FILES } =
  split
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const IGNORED_DIRS = new Set(['node_modules', '.claude', '.git'])

function walk(absDir, suffixes, out) {
  let entries
  try {
    entries = fs.readdirSync(absDir, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return out
    throw error
  }
  for (const entry of entries) {
    const full = path.join(absDir, entry.name)
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) walk(full, suffixes, out)
    } else if (suffixes.some((suffix) => entry.name.endsWith(suffix))) {
      out.push(full)
    }
  }
  return out
}

// Every Node test file (both runners), sorted, as repo-relative POSIX paths.
export function discoverNodeTests(cwd = root) {
  const found = new Set()
  for (const { dir, suffixes } of NODE_TEST_ROOTS) {
    for (const file of walk(path.join(cwd, dir), suffixes, [])) {
      found.add(path.relative(cwd, file).split(path.sep).join('/'))
    }
  }
  return [...found].sort()
}

// Every test file owned by Jest across its `react-native` and `node` projects.
export function discoverJestTests(cwd = root) {
  const found = new Set()
  for (const { dir, suffixes } of JEST_RN_ROOTS) {
    for (const file of walk(path.join(cwd, dir), suffixes, [])) {
      const rel = path.relative(cwd, file).split(path.sep).join('/')
      if (/(?:^|\/)__tests__\//.test(rel)) found.add(rel)
    }
  }
  for (const file of JEST_NODE_FILES) {
    if (fs.existsSync(path.join(cwd, file))) found.add(file)
  }
  return [...found].sort()
}

export function bunTestFiles(cwd = root) {
  const jestOwned = new Set(JEST_NODE_FILES)
  return discoverNodeTests(cwd).filter((file) => !jestOwned.has(file))
}

// bun test flags that take the next argument as their value.
// `--bail` takes an optional numeric threshold (`--bail 3`), so bare `--bail <path>`
// must not consume `<path>` as its value.
const FLAGS_WITH_VALUE = new Set([
  '--timeout',
  '--seed',
  '--rerun-each',
  '-t',
  '--test-name-pattern',
  '--coverage-reporter',
  '--coverage-dir',
  '--reporter',
  '--reporter-outfile',
  '--preload',
  '--max-concurrency',
])

const OPTIONAL_NUMERIC_FLAGS = new Set(['--bail', '-b'])

// Splits CLI args into runner flags and path patterns that narrow discovered files.
export function parseArgs(argv, { extraValueFlags = [] } = {}) {
  const valueFlags = new Set([...FLAGS_WITH_VALUE, ...extraValueFlags])
  const flags = []
  const patterns = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--') continue
    if (arg.startsWith('-')) {
      flags.push(arg)
      if (valueFlags.has(arg) && i + 1 < argv.length) {
        flags.push(argv[++i])
      } else if (
        OPTIONAL_NUMERIC_FLAGS.has(arg) &&
        i + 1 < argv.length &&
        /^\d+$/.test(argv[i + 1])
      ) {
        flags.push(argv[++i])
      }
    } else {
      patterns.push(arg)
    }
  }
  return { flags, patterns }
}

export function selectFiles(files, patterns) {
  if (!patterns.length) return files
  const needles = patterns.map((p) => p.split(path.sep).join('/').replace(/^\.\//, ''))
  return files.filter((file) => needles.some((needle) => file.includes(needle)))
}

// Takes our own `--processes <n>` out of the args; the rest goes to bun test.
export function takeProcesses(argv) {
  if (argv.some((arg) => arg.startsWith('--processes='))) {
    throw new Error('Write --processes <n>, with a space.')
  }
  const at = argv.indexOf('--processes')
  if (at === -1) return { processes: 1, rest: argv }
  const processes = Number(argv[at + 1])
  if (!Number.isInteger(processes) || processes < 1) {
    throw new Error(`--processes needs a whole number from 1 (got ${argv[at + 1]}).`)
  }
  return { processes, rest: [...argv.slice(0, at), ...argv.slice(at + 2)] }
}

// Takes our own `--shard <i>/<n>` out of the args, as Jest writes it.
export function takeShard(argv) {
  if (argv.some((arg) => arg.startsWith('--shard='))) {
    throw new Error('Write --shard <i>/<n>, with a space.')
  }
  const at = argv.indexOf('--shard')
  if (at === -1) return { shard: 1, shards: 1, rest: argv }
  const [, shard, shards] = (/^(\d+)\/(\d+)$/.exec(argv[at + 1] ?? '') ?? []).map(Number)
  if (!(shard >= 1 && shard <= shards)) {
    throw new Error(`--shard needs <i>/<n>, such as 1/2 (got ${argv[at + 1]}).`)
  }
  return { shard, shards, rest: [...argv.slice(0, at), ...argv.slice(at + 2)] }
}

// Every file takes about this long, except the ones in SLOW_BUN_FILES.
const FILE_SECONDS = 0.2

// Deals the files out, slowest first, each to the group with the least to do.
export function splitFiles(files, count, slow = SLOW_BUN_FILES, usual = FILE_SECONDS) {
  const seconds = (file) => slow[file] ?? usual
  const groups = Array.from({ length: Math.min(count, files.length) }, () => ({
    files: [],
    seconds: 0,
  }))
  for (const file of files.toSorted((a, b) => seconds(b) - seconds(a))) {
    const group = groups.reduce((least, next) => (next.seconds < least.seconds ? next : least))
    group.files.push(file)
    group.seconds += seconds(file)
  }
  return groups.map((group) => group.files)
}

// Holds a process's output until it ends, so the logs don't mix. A hung process is
// killed before the CI job's own 3-minute limit, so its log still gets printed.
const PROCESS_TIMEOUT_MS = 90_000

function runGroup(args) {
  return new Promise((resolve) => {
    const child = spawn('bun', args, {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: PROCESS_TIMEOUT_MS,
      killSignal: 'SIGKILL',
    })
    const chunks = []
    child.stdout.on('data', (chunk) => chunks.push(chunk))
    child.stderr.on('data', (chunk) => chunks.push(chunk))
    child.on('error', (error) => {
      chunks.push(Buffer.from(`[bun test] failed to start: ${error.message}\n`))
      resolve({ status: 1, output: Buffer.concat(chunks) })
    })
    child.on('close', (status, signal) => {
      if (signal) chunks.push(Buffer.from(`[bun test] killed by ${signal}\n`))
      resolve({ status: status ?? 1, output: Buffer.concat(chunks) })
    })
  })
}

async function runInParallel(flags, files, processes) {
  const groups = splitFiles(files, processes)
  const statuses = await Promise.all(
    groups.map(async (group, i) => {
      const { status, output } = await runGroup(['test', ...flags, ...group.map((f) => `./${f}`)])
      process.stdout.write(
        `\n[bun test] process ${i + 1} of ${groups.length}: ${group.length} files\n`
      )
      process.stdout.write(output)
      return status
    })
  )
  const failed = statuses.flatMap((status, i) => (status === 0 ? [] : [i + 1]))
  console.log(
    failed.length
      ? `[bun test] FAILED in process ${failed.join(', ')} of ${groups.length}`
      : `[bun test] all ${files.length} files passed in ${groups.length} processes`
  )
  return failed.length ? 1 : 0
}

async function main() {
  const { shard, shards, rest: unsharded } = takeShard(process.argv.slice(2))
  const { processes, rest } = takeProcesses(unsharded)
  const { flags, patterns } = parseArgs(rest)
  const selected = selectFiles(bunTestFiles(), patterns)
  const files = splitFiles(selected, shards)[shard - 1] ?? []
  if (selected.length && !files.length) {
    console.log(`[bun test] no file falls to shard ${shard}/${shards}; nothing to run.`)
    return 0
  }
  if (!files.length) {
    console.log(`[bun test] no Node test file matches ${patterns.join(', ')}; nothing to run.`)
    return patterns.length > 0 ? 1 : 0
  }
  if (processes > 1) return runInParallel(flags, files, processes)
  // The ./ prefix makes bun treat each entry as a path, not a name filter.
  const result = spawnSync('bun', ['test', ...flags, ...files.map((f) => `./${f}`)], {
    cwd: root,
    stdio: 'inherit',
  })
  if (result.error) {
    console.error(`[bun test] failed to start: ${result.error.message}`)
    return 1
  }
  return result.status ?? 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main()
}
