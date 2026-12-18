import {
  buildState,
  cycleSpend,
  cycleStart,
  outputLines,
  parseArgs,
  planRelease,
  reachesApp,
  summary,
} from './plan.mjs'

const js = ['components/Today.tsx']
const both = (native, building = false) => ({
  ios: { native, building },
  android: { native, building },
})

describe('release plan', () => {
  it('ships a JavaScript-only merge as an update on both platforms plus a web deploy', () => {
    const plan = planRelease({ changedFiles: js, platforms: both(false), missingFunctions: [] })
    expect(plan.update).toEqual({ ios: true, android: true })
    expect(plan.build).toEqual({ ios: false, android: false })
    expect(plan.web).toBe(true)
  })

  it('asks for one build per platform when native code changed, and holds the update', () => {
    const plan = planRelease({
      changedFiles: ['app.config.ts'],
      platforms: both(true),
      missingFunctions: [],
    })
    expect(plan.build).toEqual({ ios: true, android: true })
    expect(plan.update).toEqual({ ios: false, android: false })
    // The web app has no native side
    expect(plan.web).toBe(true)
  })

  it('treats each platform on its own (iOS has a build, Android does not)', () => {
    const plan = planRelease({
      changedFiles: js,
      platforms: { ios: { native: false }, android: { native: true } },
      missingFunctions: [],
    })
    expect(plan.update).toEqual({ ios: true, android: false })
    expect(plan.build).toEqual({ ios: false, android: true })
  })

  it('never asks for a second build while one of the same native code is under way', () => {
    const plan = planRelease({
      changedFiles: js,
      platforms: both(true, true),
      missingFunctions: [],
    })
    expect(plan.build).toEqual({ ios: false, android: false })
    expect(plan.update).toEqual({ ios: false, android: false })
    expect(plan.reasons.join(' ')).toContain('already under way')
  })

  it('ships nothing for docs, tests, CI or landing changes', () => {
    const changedFiles = [
      'docs/BUILDS.md',
      'README.md',
      '.maestro/web/today.yaml',
      'landing/index.html',
      '.github/workflows/checks.yml',
      'components/__tests__/Today.test.tsx',
      'lib/plan.test.ts',
      'scripts/ota/publish.mjs',
    ]
    const plan = planRelease({ changedFiles, platforms: both(true), missingFunctions: [] })
    expect(plan.update).toEqual({ ios: false, android: false })
    expect(plan.build).toEqual({ ios: false, android: false })
    expect(plan.web).toBe(false)
  })

  it('counts app code, config and Convex as reaching the app', () => {
    const files = [
      'app/_layout.tsx',
      'lib/oauthReturn.ts',
      'app.config.ts',
      'package.json',
      'convex/users.ts',
      'assets/icon.png',
    ]
    expect(files.filter((file) => !reachesApp(file))).toEqual([])
  })

  it('holds everything when production Convex lacks a function the app calls', () => {
    const plan = planRelease({
      changedFiles: js,
      platforms: both(true),
      missingFunctions: ['users.js:setGender'],
    })
    expect(plan.update).toEqual({ ios: false, android: false })
    expect(plan.build).toEqual({ ios: false, android: false })
    expect(plan.web).toBe(false)
    expect(plan.reasons[0]).toContain('users.js:setGender')
  })

  it('ships nothing when main has moved on', () => {
    const plan = planRelease({
      changedFiles: js,
      platforms: both(false),
      missingFunctions: [],
      superseded: true,
    })
    expect(plan.web).toBe(false)
    expect(plan.update).toEqual({ ios: false, android: false })
  })

  it('says when the backend was not checked', () => {
    const plan = planRelease({ changedFiles: js, platforms: both(false), missingFunctions: null })
    expect(plan.web).toBe(true)
    expect(plan.reasons[0]).toContain('not checked')
  })

  it('reads build state from EAS builds of the same fingerprint', () => {
    expect(buildState([])).toEqual({ native: true, building: false })
    expect(buildState([{ status: 'ERRORED' }, { status: 'CANCELED' }])).toEqual({
      native: true,
      building: false,
    })
    expect(buildState([{ status: 'IN_PROGRESS' }])).toEqual({ native: true, building: true })
    expect(buildState([{ status: 'IN_QUEUE' }, { status: 'FINISHED' }])).toEqual({
      native: false,
      building: false,
    })
  })

  it('counts this cycle’s spend from the 13th, including builds that errored or were cancelled late', () => {
    const now = new Date('2026-12-18T18:00:00Z')
    expect(cycleStart(now).toISOString()).toBe('2026-12-13T00:00:00.000Z')
    expect(cycleStart(new Date('2027-01-05T00:00:00Z')).toISOString()).toBe(
      '2026-12-13T00:00:00.000Z'
    )
    const builds = [
      { platform: 'IOS', status: 'FINISHED', createdAt: '2026-12-15T06:51:41Z' },
      { platform: 'IOS', status: 'ERRORED', createdAt: '2026-12-18T16:53:43Z' },
      {
        platform: 'IOS',
        status: 'CANCELED',
        createdAt: '2026-12-18T17:13:23Z',
        metrics: { buildDuration: 370020 },
      },
      { platform: 'IOS', status: 'CANCELED', createdAt: '2026-12-18T16:52:08Z', metrics: null },
      { platform: 'ANDROID', status: 'FINISHED', createdAt: '2026-12-18T15:38:31Z' },
      { platform: 'IOS', status: 'FINISHED', createdAt: '2026-12-10T00:00:00Z' },
    ]
    expect(cycleSpend(builds, now)).toEqual({ ios: 3, android: 1, dollars: 7 })
  })

  it('writes GitHub outputs and a readable summary', () => {
    const plan = planRelease({
      changedFiles: js,
      platforms: { ios: { native: false }, android: { native: true } },
      missingFunctions: [],
    })
    expect(outputLines(plan)).toEqual([
      'update_ios=true',
      'update_android=false',
      'build_ios=false',
      'build_android=true',
      'build=true',
      'web=true',
    ])
    const text = summary(plan, { head: '9764a4e6aa71', spend: { ios: 5, android: 3, dollars: 13 } })
    expect(text).toContain('Release plan for 9764a4e6')
    expect(text).toContain('$13 of the $45 credit')
  })

  it('only compares fingerprints with a base commit in a dry run', () => {
    expect(parseArgs([])).toEqual({ base: null, fingerprints: 'builds', dryRun: false })
    expect(parseArgs(['--base', 'abc', '--fingerprints', 'base', '--dry-run']).fingerprints).toBe(
      'base'
    )
    expect(() => parseArgs(['--fingerprints', 'base'])).toThrow('dry runs')
    expect(() => parseArgs(['--fingerprints', 'git'])).toThrow('builds or base')
    expect(() => parseArgs(['--base'])).toThrow('needs a value')
  })
})
