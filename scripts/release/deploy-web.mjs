#!/usr/bin/env node
/**
 * Builds the web app and puts it live at app.asrafit.app (Vercel project wanderfit-web-beta).
 *
 *   node scripts/release/deploy-web.mjs --dry-run   # build, check and smoke-test; deploy nothing
 *   VERCEL_TOKEN=... node scripts/release/deploy-web.mjs
 *
 * The steps, each one learned the hard way on 2026-12-18:
 * - The Clerk key comes from eas.json. `eas env:exec production` doesn't supply it, and a build
 *   without it went live showing "Something went wrong".
 * - The export is opened in Chromium before anything is uploaded.
 * - The project has autoAssignCustomDomains off, so a production deployment doesn't take the
 *   domain by itself: this promotes it, then checks the domain serves this build.
 * - It prints the deployment to roll back to.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundleProblems, exportEnv } from '../ota/publish.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const PROJECT_ID = 'prj_mPxGaXhAkjy3TVtIANypio6psZML'
export const TEAM_ID = 'team_vBQ7AqcJwzU3VYfXKXhXFFCO'
export const DOMAIN = 'app.asrafit.app'
const PROFILE = 'production'
const ENV_MARK = 'OTA_ENV:'

/** The private founder page: only its own files, Clerk's sign-in, our data and GitHub's public list. */
const FOUNDER_CSP = [
  "default-src 'none'",
  "script-src 'self' https://clerk.asrafit.app https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://img.clerk.com",
  "font-src 'self' data:",
  "connect-src 'self' https://clerk.asrafit.app https://fleet-mallard-22.convex.site https://api.github.com",
  'worker-src blob:',
  'frame-src https://challenges.cloudflare.com',
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

/** The same routes as the live deployment's .vercel/output/config.json. */
export const VERCEL_CONFIG = {
  version: 3,
  routes: [
    {
      src: '/(.*)',
      headers: {
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Frame-Options': 'DENY',
      },
      continue: true,
    },
    {
      src: '/founders(?:/.*)?',
      headers: {
        'Content-Security-Policy': FOUNDER_CSP,
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex, nofollow',
      },
      continue: true,
    },
    { src: '/founders/?', dest: '/founders/index.html' },
    { handle: 'filesystem' },
    { src: '/(.*)', dest: '/index.html' },
  ],
}

export function parseArgs(argv) {
  const options = { dryRun: false }
  for (const arg of argv) {
    if (arg === '--dry-run') options.dryRun = true
    else throw new Error(`Unknown option ${arg}`)
  }
  return options
}

/** The env for the web build: what EAS stores, with eas.json's production profile on top. */
export function webEnv(easJson, printed) {
  const env = easJson.build[PROFILE]?.env
  if (!env?.EXPO_PUBLIC_CONVEX_URL || !env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    throw new Error(`eas.json profile "${PROFILE}" needs EXPO_PUBLIC_CONVEX_URL and the Clerk key`)
  }
  return { profileEnv: env, buildEnv: exportEnv(printed, env) }
}

/** Every JavaScript file the web export serves. */
export function webBundleFiles(outputDir) {
  const dir = path.join(outputDir, '_expo', 'static', 'js', 'web')
  if (!fs.existsSync(dir)) throw new Error('The export has no web bundle')
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.js'))
    .map((name) => path.join(dir, name))
}

/** The entry script index.html loads: the fingerprint of this build on the live domain. */
export function entryScript(html) {
  const match = html.match(/src="(\/_expo\/static\/js\/web\/entry-[^"]+\.js)"/)
  if (!match) throw new Error('index.html loads no web bundle')
  return match[1]
}

/** Problems a page showed in the smoke test, or an empty list. */
export function pageProblems({ bodyText, rootChildren, errors }) {
  const problems = []
  if (/something went wrong/i.test(bodyText)) problems.push('it shows "Something went wrong"')
  if (rootChildren === 0) problems.push('the page rendered nothing')
  for (const error of errors) problems.push(`page error: ${error}`)
  return problems
}

/** Writes the prebuilt layout `vercel deploy --prebuilt` uploads. */
export function stagePrebuilt(outputDir, stageDir) {
  const out = path.join(stageDir, '.vercel', 'output')
  fs.mkdirSync(out, { recursive: true })
  fs.cpSync(outputDir, path.join(out, 'static'), { recursive: true })
  fs.writeFileSync(path.join(out, 'config.json'), `${JSON.stringify(VERCEL_CONFIG, null, 2)}\n`)
  fs.writeFileSync(
    path.join(stageDir, '.vercel', 'project.json'),
    JSON.stringify({ projectId: PROJECT_ID, orgId: TEAM_ID })
  )
}

/** Serves an export as a single-page app, the way the Vercel routes do. */
function serve(dir) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    let file = path.join(dir, url)
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      file = path.join(dir, 'index.html')
    }
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' })
    fs.createReadStream(file).pipe(res)
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

/** Opens the export in Chromium and reports what a visitor would see. */
async function smokeTest(outputDir) {
  const { chromium } = await import('playwright-core')
  const server = await serve(outputDir)
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(3000)
    const seen = {
      bodyText: await page.locator('body').innerText(),
      rootChildren: await page.locator('#root > *').count(),
      errors,
    }
    return { ...seen, problems: pageProblems(seen) }
  } finally {
    await browser.close()
    server.close()
  }
}

/** A command line safe to print: the value after --token, and any known secret, become <redacted>. */
export function redact(text, secrets = [process.env.VERCEL_TOKEN]) {
  let safe = text.replace(/(--token[ =])\S+/g, '$1<redacted>')
  for (const secret of secrets) if (secret) safe = safe.split(secret).join('<redacted>')
  return safe
}

function run(command, args, { env = process.env, cwd = ROOT, quiet = false } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    maxBuffer: 64 << 20,
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(
      redact(`${command} ${args.join(' ')} failed${quiet ? `:\n${result.stderr}` : ''}`)
    )
  }
  return result.stdout
}

async function vercelApi(pathname, { method = 'GET', body } = {}) {
  const url = new URL(`https://api.vercel.com${pathname}`)
  url.searchParams.set('teamId', TEAM_ID)
  const response = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${process.env.VERCEL_TOKEN}`,
      'content-type': 'application/json',
    },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`Vercel ${method} ${pathname}: ${response.status}`)
  return responseJson(response)
}

/** A response's JSON, or null when the body is empty (Vercel's promote answers with none). */
export async function responseJson(response) {
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

const liveDeployment = async () => (await vercelApi(`/v4/aliases/${DOMAIN}`)).deploymentId

/** The commit the live web deployment was built from (set as `gitSha` meta), or null. */
export async function liveWebCommit() {
  const deployment = await vercelApi(`/v13/deployments/${await liveDeployment()}`)
  return deploymentCommit(deployment)
}

export function deploymentCommit(deployment) {
  const sha = deployment?.meta?.gitSha
  return /^[0-9a-f]{40}$/.test(sha ?? '') ? sha : null
}

async function main() {
  const { dryRun } = parseArgs(process.argv.slice(2))
  if (!dryRun && !process.env.VERCEL_TOKEN) throw new Error('VERCEL_TOKEN is not set')
  const easJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'))
  const printed = run(
    'npx',
    [
      '--yes',
      'eas-cli@latest',
      'env:exec',
      PROFILE,
      '--non-interactive',
      `node -e "console.log('\\n${ENV_MARK}' + JSON.stringify(process.env))"`,
    ],
    { quiet: true }
  )
  const { profileEnv, buildEnv } = webEnv(easJson, printed)

  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'asrafit-web-'))
  try {
    const outputDir = path.join(work, 'dist')
    run('node', ['scripts/build-web.mjs', '--output-dir', outputDir], {
      env: { ...process.env, ...buildEnv },
    })

    const bundle = Buffer.concat(webBundleFiles(outputDir).map((file) => fs.readFileSync(file)))
    const problems = bundleProblems(bundle, profileEnv)
    if (problems.length > 0) throw new Error(`Not deploying: ${problems.join('; ')}`)
    console.log(`Bundle checked: it talks to ${profileEnv.EXPO_PUBLIC_CONVEX_URL}`)

    const smoke = await smokeTest(outputDir)
    if (smoke.problems.length > 0)
      throw new Error(`Smoke test failed: ${smoke.problems.join('; ')}`)
    console.log(
      `Smoke test passed: the page renders (${smoke.bodyText.split('\n')[0].slice(0, 60)}…)`
    )

    const entry = entryScript(fs.readFileSync(path.join(outputDir, 'index.html'), 'utf8'))
    if (dryRun) {
      console.log(`Dry run: would deploy ${entry} to ${DOMAIN}. Nothing was deployed.`)
      return
    }

    // A merge run and an hourly run can plan the same commit; deploy it once
    const head = run('git', ['rev-parse', 'HEAD'], { quiet: true }).trim()
    if ((await liveWebCommit()) === head) {
      console.log(`${DOMAIN} already serves ${head.slice(0, 8)}. Skipping.`)
      return
    }
    const previous = await liveDeployment()
    const stageDir = path.join(work, 'stage')
    stagePrebuilt(outputDir, stageDir)
    const vercel = ['--yes', 'vercel@latest']
    const token = ['--token', process.env.VERCEL_TOKEN]
    // The plan reads this back to see which commit the web app is on
    const meta = ['--meta', `gitSha=${head}`]
    const url = run(
      'npx',
      [...vercel, 'deploy', '--prebuilt', '--prod', '--yes', ...meta, ...token],
      {
        cwd: stageDir,
        quiet: true,
      }
    )
      .trim()
      .split('\n')
      .pop()
    const deployment = await vercelApi(`/v13/deployments/${new URL(url).host}`)
    console.log(`Deployed ${deployment.id}; promoting it to ${DOMAIN}`)
    await vercelApi(`/v10/projects/${PROJECT_ID}/promote/${deployment.id}`, { method: 'POST' })

    // Promotion can take a few seconds to move the domain
    let live
    for (let attempt = 0; attempt < 20; attempt += 1) {
      live = await liveDeployment()
      if (live === deployment.id) break
      await new Promise((resolve) => setTimeout(resolve, 3000))
    }
    if (live !== deployment.id) {
      throw new Error(`${DOMAIN} still serves ${live}, not ${deployment.id}. Check the project.`)
    }
    const html = await (await fetch(`https://${DOMAIN}/`, { cache: 'no-store' })).text()
    if (entryScript(html) !== entry) throw new Error(`${DOMAIN} doesn't load this build's bundle`)

    console.log(`Live: ${DOMAIN} serves ${deployment.id} (${entry}).`)
    console.log(`Roll back: npx vercel@latest promote ${previous} --yes`)
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `## Web\n\n${DOMAIN} now serves \`${deployment.id}\`.\n\n` +
          `Roll back: \`npx vercel@latest promote ${previous} --yes\`\n`
      )
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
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
