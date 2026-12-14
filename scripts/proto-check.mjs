#!/usr/bin/env node
// Opens every Storybook story at 402×874 points in headless Chrome, writes one
// PNG each, and exits non-zero on any console error, page error, failed story
// (a render error or a play-function assertion) or axe-core color-contrast
// violation.
//
//   bun run proto:check                            # build, then basketball in both schemes
//   bun run proto:check -- --sport soccer          # one sport
//   bun run proto:check -- --sport all             # all 27 sports
//   bun run proto:check -- --scheme whiteboard     # one scheme only
//   bun run proto:check -- --no-build              # reuse dist/storybook
//   bun run proto:check -- --filter today          # stories whose id contains "today"
//
// Screenshots land in dist/proto-check/<sport>-<scheme>/<story id>.png.
// The static build is served on a free port. Chrome comes from
// /Applications/Google Chrome.app unless PROTO_CHROME names another binary.

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const VIEWPORT = { width: 402, height: 874 }
/** Every seeded sport, by slug: the keys of SPORT_ANIMATIONS in lib/sportAnimations.ts. */
export const SPORTS = [
  'basketball',
  'soccer',
  'track-sprints-jumps',
  'football',
  'baseball',
  'softball',
  'volleyball',
  'tennis',
  'badminton',
  'racquetball',
  'lacrosse',
  'field-hockey',
  'rugby',
  'ultimate-frisbee',
  'cricket',
  'ice-hockey',
  'swimming',
  'diving',
  'track-distance',
  'cross-country',
  'golf',
  'wrestling',
  'martial-arts',
  'gymnastics',
  'cheerleading',
  'weightlifting',
  'general-fitness',
]
export const DEFAULT_SPORT = 'basketball'
export const SCHEMES = ['chalkboard', 'whiteboard']
/** The browser colour scheme each sport scheme stands for (the app's useSportScheme). */
export const COLOR_SCHEME = { chalkboard: 'dark', whiteboard: 'light' }
const DEFAULT_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const STORY_TIMEOUT_MS = 15_000
/** Storybook channel events that mean a story failed to render or its play failed. */
const FAILURE_EVENTS = [
  'storyErrored',
  'storyThrewException',
  'playFunctionThrewException',
  'unhandledErrorsWhilePlaying',
  'storyMissing',
]

export const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  // dotlottie-web (the sport icons' web player) streams its wasm, which needs this type.
  '.wasm': 'application/wasm',
}

/** Parses the command line. Throws on an unknown flag or value. */
export function parseArgs(argv) {
  const options = { sports: [DEFAULT_SPORT], schemes: SCHEMES, build: true, filter: null }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const value = () => {
      const next = argv[++i]
      if (next === undefined) throw new Error(`${arg} needs a value`)
      return next
    }
    if (arg === '--sport') {
      const sport = value()
      if (sport === 'all') {
        options.sports = SPORTS
      } else if (SPORTS.includes(sport)) {
        options.sports = [sport]
      } else {
        throw new Error(
          `--sport must be "all" or a sport slug (${SPORTS.join('|')}), got "${sport}"`
        )
      }
    } else if (arg === '--scheme') {
      const scheme = value()
      if (!SCHEMES.includes(scheme)) {
        throw new Error(`--scheme must be one of ${SCHEMES.join('|')}, got "${scheme}"`)
      }
      options.schemes = [scheme]
    } else if (arg === '--filter') {
      options.filter = value()
    } else if (arg === '--no-build') {
      options.build = false
    } else {
      throw new Error(`Unknown argument "${arg}"`)
    }
  }
  return options
}

/** The stories in a Storybook index.json, optionally narrowed by id. */
export function storiesFromIndex(index, filter = null) {
  return Object.values(index.entries ?? {})
    .filter((entry) => entry.type === 'story')
    .filter((entry) => !filter || entry.id.includes(filter))
    .map((entry) => ({ id: entry.id, title: entry.title, name: entry.name }))
}

/** The iframe URL that renders one story alone, with the toolbar globals set. */
export function storyUrl(origin, id, { sport, scheme }) {
  const params = new URLSearchParams({ id, viewMode: 'story' })
  return `${origin}/iframe.html?${params}&globals=sport:${sport};scheme:${scheme}`
}

/**
 * The axe-core context for the contrast check: the whole document (sheets and
 * dialogs portal out of the story root), minus decorative nodes hidden from
 * assistive tech, such as the sport icons' Lottie players (DESIGN.md).
 */
export const AXE_CONTEXT = { include: [['body']], exclude: [['[aria-hidden="true"]']] }
export const AXE_OPTIONS = { runOnly: { type: 'rule', values: ['color-contrast'] } }

/** One line per element that fails color-contrast in an axe-core result. */
export function contrastProblems(results) {
  const problems = []
  for (const violation of results?.violations ?? []) {
    if (violation.id !== 'color-contrast') continue
    for (const node of violation.nodes ?? []) {
      const target = (node.target ?? []).join(' ')
      const data = node.any?.find((check) => check.id === 'color-contrast')?.data
      const detail = data
        ? `${data.contrastRatio}:1 (${data.fgColor} on ${data.bgColor}, needs ${data.expectedContrastRatio})`
        : (node.failureSummary?.split('\n').join(' ') ?? 'insufficient contrast')
      problems.push(`color-contrast: ${target} ${detail}`)
    }
  }
  return problems
}

/** Serves a directory on a free port. Resolves to { origin, close }. */
export function serveStatic(root) {
  const base = resolve(root)
  const server = createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    // Chrome asks for /favicon.ico on every page; a 404 would log a console error.
    if (pathname === '/favicon.ico') {
      res.writeHead(204).end()
      return
    }
    const file = normalize(join(base, pathname === '/' ? 'index.html' : pathname))
    if (file !== base && !file.startsWith(base + sep)) {
      res.writeHead(403).end()
      return
    }
    try {
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject)
    // Port 0: the OS picks a free port.
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      resolvePromise({
        origin: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(() => done())),
      })
    })
  })
}

/** Renders one story, waits for it to finish (play included), checks contrast, screenshots it. */
async function checkStory(context, url, screenshotPath, axePath) {
  const page = await context.newPage()
  const problems = []
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console.error: ${message.text()}`)
  })
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`))
  // Chrome's own "Failed to load resource" console error doesn't say which one.
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`HTTP ${response.status()}: ${response.url()}`)
  })
  // Storybook's channel says when a render ends and whether it failed. storyFinished
  // reports status "success" outside its test runner even after a throw, so the
  // failure events are recorded separately.
  await page.addInitScript((failureEvents) => {
    const record = { finished: false, failures: [] }
    window.__protoCheck = record
    let channel
    Object.defineProperty(window, '__STORYBOOK_ADDONS_CHANNEL__', {
      configurable: true,
      get: () => channel,
      set: (value) => {
        channel = value
        channel.on('storyFinished', () => {
          record.finished = true
        })
        for (const name of failureEvents) {
          channel.on(name, (event) => {
            const detail = event?.message ?? event?.title ?? JSON.stringify(event)
            record.failures.push(`${name}: ${detail}`)
          })
        }
      },
    })
  }, FAILURE_EVENTS)
  try {
    await page.goto(url, { waitUntil: 'load' })
    const record = await page
      .waitForFunction(() => (window.__protoCheck.finished ? window.__protoCheck : false), null, {
        timeout: STORY_TIMEOUT_MS,
        polling: 100,
      })
      .then((handle) => handle.jsonValue())
      .catch(() => null)
    if (!record) problems.push(`story did not finish in ${STORY_TIMEOUT_MS / 1000}s`)
    else problems.push(...record.failures)
    await page.evaluate(() => document.fonts.ready)
    await page.addScriptTag({ path: axePath })
    const results = await page.evaluate(
      ([axeContext, axeOptions]) => window.axe.run(axeContext, axeOptions),
      [AXE_CONTEXT, AXE_OPTIONS]
    )
    problems.push(...contrastProblems(results))
    await page.screenshot({ path: screenshotPath })
  } finally {
    await page.close()
  }
  return problems
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const outDir = resolve('dist/storybook')
  const shotsDir = resolve('dist/proto-check')
  const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js')

  if (options.build) {
    const build = spawnSync('bun', ['run', 'storybook:build'], { stdio: 'inherit' })
    if (build.status !== 0) {
      console.error('proto:check: storybook:build failed')
      process.exit(build.status ?? 1)
    }
  }
  if (!existsSync(join(outDir, 'index.json'))) {
    console.error('proto:check: no dist/storybook/index.json; run without --no-build')
    process.exit(1)
  }

  const index = JSON.parse(await readFile(join(outDir, 'index.json'), 'utf8'))
  const stories = storiesFromIndex(index, options.filter)
  if (stories.length === 0) {
    console.error('proto:check: no stories matched')
    process.exit(1)
  }

  const { chromium } = await import('playwright-core')
  const executablePath = process.env.PROTO_CHROME || DEFAULT_CHROME
  const server = await serveStatic(outDir)
  const browser = await chromium.launch({ executablePath, headless: true })
  await rm(shotsDir, { recursive: true, force: true })

  let failures = 0
  let checked = 0
  try {
    for (const sport of options.sports) {
      for (const scheme of options.schemes) {
        const dir = join(shotsDir, `${sport}-${scheme}`)
        await mkdir(dir, { recursive: true })
        const context = await browser.newContext({
          viewport: VIEWPORT,
          deviceScaleFactor: 3,
          colorScheme: COLOR_SCHEME[scheme],
        })
        for (const story of stories) {
          const url = storyUrl(server.origin, story.id, { sport, scheme })
          const png = join(dir, `${story.id}.png`)
          const problems = await checkStory(context, url, png, axePath)
          checked++
          const label = `${sport}-${scheme} ${story.id}`
          if (problems.length === 0) {
            console.log(`ok    ${label}`)
          } else {
            failures++
            console.log(`FAIL  ${label}`)
            for (const problem of problems) console.log(`        ${problem.split('\n')[0]}`)
          }
        }
        await context.close()
      }
    }
  } finally {
    await browser.close()
    await server.close()
  }

  console.log(`\n${checked - failures}/${checked} passed; screenshots in ${shotsDir}`)
  process.exit(failures === 0 ? 0 : 1)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
