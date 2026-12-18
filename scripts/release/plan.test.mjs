import {
  buildState,
  cycleSpend,
  cycleStart,
  latestUpdateGroup,
  liveCommit,
  outputLines,
  parseArgs,
  planRelease,
  reachesApp,
  summary,
} from './plan.mjs'

// changed: app code differs from what is live on that channel
const both = ({ native = false, building = false, changed = true } = {}) => ({
  ios: { native, building, changed },
  android: { native, building, changed },
})
const webChanged = { changed: true }

describe('release plan', () => {
  it('ships app code that is not live yet as an update on both platforms plus a web deploy', () => {
    const plan = planRelease({ platforms: both(), web: webChanged, missingFunctions: [] })
    expect(plan.update).toEqual({ ios: true, android: true })
    expect(plan.build).toEqual({ ios: false, android: false })
    expect(plan.web).toBe(true)
  })

  it('asks for one build per platform when native code changed, and holds the update', () => {
    const plan = planRelease({
      platforms: both({ native: true }),
      web: webChanged,
      missingFunctions: [],
    })
    expect(plan.build).toEqual({ ios: true, android: true })
    expect(plan.update).toEqual({ ios: false, android: false })
    // The web app has no native side
    expect(plan.web).toBe(true)
  })

  it('treats each platform on its own (iOS has a build, Android does not)', () => {
    const plan = planRelease({
      platforms: {
        ios: { native: false, changed: true },
        android: { native: true, changed: true },
      },
      web: webChanged,
      missingFunctions: [],
    })
    expect(plan.update).toEqual({ ios: true, android: false })
    expect(plan.build).toEqual({ ios: false, android: true })
  })

  it('never asks for a second build while one of the same native code is under way', () => {
    const plan = planRelease({
      platforms: both({ native: true, building: true }),
      web: webChanged,
      missingFunctions: [],
    })
    expect(plan.build).toEqual({ ios: false, android: false })
    expect(plan.update).toEqual({ ios: false, android: false })
    expect(plan.reasons.join(' ')).toContain('under way')
  })

  it('ships nothing when everything is already live', () => {
    const plan = planRelease({
      platforms: both({ changed: false }),
      web: { changed: false },
      missingFunctions: [],
    })
    expect(plan.update).toEqual({ ios: false, android: false })
    expect(plan.web).toBe(false)
    expect(plan.reasons).toEqual(['Everything that reaches the app is already live.'])
  })

  it('ships an app change even when the newest merge only touched docs', () => {
    // Review finding 1: the plan compares main with what is live, not with the previous commit.
    // Main's head is a docs commit, but the live update came from before the app change.
    const plan = planRelease({
      platforms: both({ changed: true }),
      web: webChanged,
      missingFunctions: [],
    })
    expect(plan.update).toEqual({ ios: true, android: true })
    expect(plan.web).toBe(true)
  })

  it('updates only the targets that are behind', () => {
    const plan = planRelease({
      platforms: {
        ios: { native: false, changed: false },
        android: { native: false, changed: true },
      },
      web: { changed: false },
      missingFunctions: [],
    })
    expect(plan.update).toEqual({ ios: false, android: true })
    expect(plan.web).toBe(false)
  })

  it('never asks for a build on a scheduled run, but still updates and deploys', () => {
    const plan = planRelease({
      platforms: {
        ios: { native: false, changed: true },
        android: { native: true, changed: true },
      },
      web: webChanged,
      missingFunctions: [],
      allowBuild: false,
    })
    expect(plan.build).toEqual({ ios: false, android: false })
    expect(plan.update.ios).toBe(true)
    expect(plan.reasons.join(' ')).toContain('next merge asks')
  })

  it('ships nothing while paused, even with changes and builds allowed', () => {
    const plan = planRelease({
      platforms: {
        ios: { native: false, changed: true },
        android: { native: true, changed: true },
      },
      web: webChanged,
      missingFunctions: [],
      paused: true,
    })
    expect(plan.update).toEqual({ ios: false, android: false })
    expect(plan.build).toEqual({ ios: false, android: false })
    expect(plan.web).toBe(false)
    expect(plan.reasons[0]).toContain('RELEASE_PAUSED')
  })

  it('counts only app code as reaching the app', () => {
    const notApp = [
      'docs/BUILDS.md',
      'README.md',
      '.maestro/web/today.yaml',
      'landing/index.html',
      '.github/workflows/checks.yml',
      'components/__tests__/Today.test.tsx',
      'lib/plan.test.ts',
      'scripts/ota/publish.mjs',
      // Outside the fingerprint, so it can't move a build; counting it would publish no-op updates
      'scripts/ci/android-preview.gradle',
    ]
    expect(notApp.filter(reachesApp)).toEqual([])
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
      platforms: both({ native: true }),
      web: webChanged,
      missingFunctions: ['users.js:setGender'],
    })
    expect(plan.update).toEqual({ ios: false, android: false })
    expect(plan.build).toEqual({ ios: false, android: false })
    expect(plan.web).toBe(false)
    expect(plan.reasons[0]).toContain('users.js:setGender')
  })

  it('ships nothing when main has moved on', () => {
    const plan = planRelease({
      platforms: both(),
      web: webChanged,
      missingFunctions: [],
      superseded: true,
    })
    expect(plan.web).toBe(false)
    expect(plan.update).toEqual({ ios: false, android: false })
  })

  it('says when the backend was not checked', () => {
    const plan = planRelease({ platforms: both(), web: webChanged, missingFunctions: null })
    expect(plan.web).toBe(true)
    expect(plan.reasons[0]).toContain('not checked')
  })

  it('finds the commit a channel runs: its newest update, else its newest finished build', () => {
    const builds = [
      { status: 'ERRORED', gitCommitHash: 'e' },
      { status: 'FINISHED', gitCommitHash: 'b81' },
      { status: 'FINISHED', gitCommitHash: 'b80' },
    ]
    expect(liveCommit({ update: { gitCommitHash: 'u1' }, builds })).toBe('u1')
    expect(liveCommit({ update: null, builds })).toBe('b81')
    expect(liveCommit({ update: { isRollBackToEmbedded: true }, builds })).toBe('b81')
    expect(liveCommit({ update: null, builds: [] })).toBe(null)
  })

  it('picks the newest update group for the platform and native code', () => {
    const list = {
      currentPage: [
        { group: 'old-rt', runtimeVersion: 'r0', platforms: 'android' },
        { group: 'ios-only', runtimeVersion: 'r1', platforms: 'ios' },
        { group: 'both', runtimeVersion: 'r1', platforms: 'android, ios' },
      ],
    }
    expect(latestUpdateGroup(list, 'android', 'r1')).toEqual({
      group: 'both',
      isRollBackToEmbedded: undefined,
    })
    expect(latestUpdateGroup(list, 'ios', 'r1')?.group).toBe('ios-only')
    expect(latestUpdateGroup(list, 'ios', 'r9')).toBe(null)
    expect(latestUpdateGroup({}, 'ios', 'r1')).toBe(null)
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
      platforms: {
        ios: { native: false, changed: true },
        android: { native: true, changed: true },
      },
      web: webChanged,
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
