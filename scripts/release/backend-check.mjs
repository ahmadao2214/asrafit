#!/usr/bin/env node
/**
 * Does production Convex have every function the app calls?
 *
 *   CONVEX_DEPLOY_KEY=prod:... node scripts/release/backend-check.mjs
 *
 * An update or a web deploy that calls a function production doesn't have breaks
 * that screen for every tester. Convex deploys stay manual (they need Azhar's yes),
 * so the release pipeline holds instead and names what's missing. See docs/BUILDS.md.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

// Folders and files that never reach the app's bundle
const SKIP_DIRS = new Set([
  'node_modules',
  'convex',
  'scripts',
  'landing',
  'e2e',
  'e2e-artifacts',
  'jest',
  'dist',
  'ios',
  'android',
  '__tests__',
  '__mocks__',
])
const SOURCE = /\.(ts|tsx)$/
const NOT_SHIPPED = /\.(test|stories)\.(ts|tsx)$|\.d\.ts$/

/** Every .ts/.tsx file under `dir` that can reach the app. */
export function appSourceFiles(dir) {
  const files = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) files.push(...appSourceFiles(full))
    else if (SOURCE.test(entry.name) && !NOT_SHIPPED.test(entry.name)) files.push(full)
  }
  return files
}

/**
 * The Convex functions a source file calls, as function-spec names them:
 * `api.users.getCurrentUser` is `users.js:getCurrentUser`, and
 * `api.admin.users.list` is `admin/users.js:list`.
 */
export function functionRefs(source) {
  const refs = new Set()
  for (const match of source.matchAll(/(?<![\w$.])api((?:\.[A-Za-z_$][\w$]*){2,})/g)) {
    const parts = match[1].slice(1).split('.')
    const name = parts.pop()
    refs.add(`${parts.join('/')}.js:${name}`)
  }
  return refs
}

/** Public functions in `convex function-spec` output. */
export function deployedFunctions(spec) {
  return new Set(
    spec.functions
      .filter((fn) => fn.visibility?.kind === 'public')
      .map((fn) => fn.identifier.replace(/\.(ts|tsx|mjs)$/, '.js'))
  )
}

/** What the app calls that production lacks, sorted. */
export function missingFunctions(called, deployed) {
  return [...called].filter((ref) => !deployed.has(ref)).sort()
}

export function calledFunctions(root = ROOT) {
  const called = new Set()
  for (const file of appSourceFiles(root)) {
    for (const ref of functionRefs(fs.readFileSync(file, 'utf8'))) called.add(ref)
  }
  return called
}

/** Runs the check against the deployment CONVEX_DEPLOY_KEY points at. */
export function checkBackend({ root = ROOT, env = process.env } = {}) {
  if (!env.CONVEX_DEPLOY_KEY) throw new Error('CONVEX_DEPLOY_KEY is not set')
  const result = spawnSync('npx', ['convex', 'function-spec'], {
    cwd: root,
    env,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  if (result.status !== 0) throw new Error(`convex function-spec failed:\n${result.stderr}`)
  const spec = JSON.parse(result.stdout)
  const called = calledFunctions(root)
  return {
    url: spec.url,
    called: called.size,
    missing: missingFunctions(called, deployedFunctions(spec)),
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { url, called, missing } = checkBackend()
    if (missing.length > 0) {
      console.error(
        `${url} lacks ${missing.length} function(s) the app calls: ${missing.join(', ')}`
      )
      process.exit(1)
    }
    console.log(`${url} has all ${called} functions the app calls.`)
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
