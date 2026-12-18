import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PROJECT_ID,
  deploymentCommit,
  TEAM_ID,
  VERCEL_CONFIG,
  entryScript,
  pageProblems,
  parseArgs,
  redact,
  responseJson,
  stagePrebuilt,
  webBundleFiles,
  webEnv,
} from './deploy-web.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const easJson = JSON.parse(fs.readFileSync(path.join(root, 'eas.json'), 'utf8'))
const printed = `noise\nOTA_ENV:${JSON.stringify({
  EXPO_PUBLIC_SENTRY_DSN: 'https://dsn',
  EXPO_PUBLIC_CONVEX_URL: 'https://wrong-backend-1.convex.cloud',
  SECRET_THING: 'never',
})}`

describe('deploy-web', () => {
  it('takes the Clerk key and backend from eas.json, over what EAS stores', () => {
    // env:exec production doesn't supply the Clerk key: a deploy without it showed "Something went wrong"
    const { buildEnv, profileEnv } = webEnv(easJson, printed)
    expect(buildEnv.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY).toBe(
      easJson.build.production.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY
    )
    expect(buildEnv.EXPO_PUBLIC_CONVEX_URL).toBe(
      easJson.build.production.env.EXPO_PUBLIC_CONVEX_URL
    )
    expect(buildEnv.EXPO_PUBLIC_SENTRY_DSN).toBe('https://dsn')
    expect(buildEnv.SECRET_THING).toBe(undefined)
    expect(buildEnv.EXPO_NO_DOTENV).toBe('1')
    expect(profileEnv).toBe(easJson.build.production.env)
  })

  it('refuses a profile with no Clerk key', () => {
    const broken = { build: { production: { env: { EXPO_PUBLIC_CONVEX_URL: 'https://x' } } } }
    expect(() => webEnv(broken, printed)).toThrow('Clerk key')
  })

  it('fails the smoke test on the error screen, a blank page or a page error', () => {
    expect(pageProblems({ bodyText: 'ASRAFIT\nStart', rootChildren: 1, errors: [] })).toEqual([])
    expect(
      pageProblems({ bodyText: 'Something went wrong', rootChildren: 1, errors: [] })
    ).toHaveLength(1)
    expect(pageProblems({ bodyText: '', rootChildren: 0, errors: ['boom'] })).toEqual([
      'the page rendered nothing',
      'page error: boom',
    ])
  })

  it('identifies a build by its entry bundle', () => {
    const html =
      '<script src="/_expo/static/js/web/__expo-metro-runtime-b6df.js" defer></script>' +
      '<script src="/_expo/static/js/web/entry-a6534ec5.js" defer></script>'
    expect(entryScript(html)).toBe('/_expo/static/js/web/entry-a6534ec5.js')
    expect(() => entryScript('<html></html>')).toThrow('no web bundle')
  })

  it('stages the export with the live routes and the project link', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-web-'))
    try {
      const out = path.join(dir, 'dist')
      fs.mkdirSync(path.join(out, '_expo/static/js/web'), { recursive: true })
      fs.writeFileSync(path.join(out, 'index.html'), '<html></html>')
      fs.writeFileSync(path.join(out, '_expo/static/js/web/entry-1.js'), 'x')
      fs.writeFileSync(path.join(out, '_expo/static/js/web/entry-1.js.map'), 'x')
      expect(webBundleFiles(out).map((file) => path.basename(file))).toEqual(['entry-1.js'])

      const stage = path.join(dir, 'stage')
      stagePrebuilt(out, stage)
      const read = (file) => JSON.parse(fs.readFileSync(path.join(stage, '.vercel', file), 'utf8'))
      expect(read('output/config.json')).toEqual(VERCEL_CONFIG)
      expect(read('project.json')).toEqual({ projectId: PROJECT_ID, orgId: TEAM_ID })
      expect(fs.existsSync(path.join(stage, '.vercel/output/static/index.html'))).toBe(true)
      // Single-page app: unknown paths fall back to index.html after real files
      expect(VERCEL_CONFIG.routes.at(-1)).toEqual({ src: '/(.*)', dest: '/index.html' })
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('reads the commit a deployment was built from, or null for an older manual one', () => {
    const sha = '9764a4e6aa719733e79ae684f4589ff8cf8c3b1c'
    expect(deploymentCommit({ meta: { gitSha: sha } })).toBe(sha)
    expect(deploymentCommit({ meta: { action: 'promote' } })).toBe(null)
    expect(deploymentCommit({ meta: { gitSha: 'main' } })).toBe(null)
  })

  it('has only a dry-run option', () => {
    expect(parseArgs(['--dry-run'])).toEqual({ dryRun: true })
    expect(() => parseArgs(['--prod'])).toThrow('Unknown option')
  })
})

describe('redact', () => {
  it('never prints the Vercel token in a failed command', () => {
    const line = 'npx vercel deploy --prebuilt --token tok_abc123 failed:\nbad tok_abc123'
    const safe = redact(line, ['tok_abc123'])
    expect(safe).not.toContain('tok_abc123')
    expect(safe).toContain('--token <redacted>')
    expect(redact('vercel --token=xyz', [])).toBe('vercel --token=<redacted>')
  })
})

describe('responseJson', () => {
  it('reads an empty Vercel response as null instead of failing the deploy', async () => {
    // Promote answered 201 with no body on the first live run (2026-12-18)
    expect(await responseJson(new Response('', { status: 201 }))).toBe(null)
    expect(await responseJson(new Response(null, { status: 204 }))).toBe(null)
    expect(await responseJson(new Response('{"deploymentId":"dpl_1"}'))).toEqual({
      deploymentId: 'dpl_1',
    })
  })
})
