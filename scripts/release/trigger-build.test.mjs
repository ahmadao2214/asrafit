import { RELEASES, existingTag, parseArgs, runForTag, tagName, underway } from './trigger-build.mjs'

const sha = '9764a4e6aa719733e79ae684f4589ff8cf8c3b1c'

describe('trigger-build', () => {
  it('needs a platform and a full commit SHA, never a branch name', () => {
    expect(parseArgs(['--platform', 'ios', '--sha', sha])).toEqual({
      platform: 'ios',
      sha,
      dryRun: false,
      waitSeconds: 300,
    })
    expect(() => parseArgs(['--platform', 'ios', '--sha', 'main'])).toThrow('full 40-character')
    expect(() => parseArgs(['--platform', 'web', '--sha', sha])).toThrow('ios or android')
  })

  it('names tags so the EAS workflow for each platform picks them up', () => {
    const now = new Date('2026-12-18T17:13:00Z')
    expect(tagName('ios', sha, now)).toBe('testflight-2026-12-18-9764a4e')
    expect(tagName('android', sha, now)).toBe('android-preview-2026-12-18-9764a4e')
  })

  it('finds an existing tag for the commit, so a re-run never builds twice', () => {
    const lsRemote = [
      `${sha}\trefs/tags/testflight-2026-12-18b`,
      `1e50781cd5fde3290495022532aacca1514eafce\trefs/tags/testflight-2026-12-18`,
      `${sha}\trefs/tags/other-tag`,
    ].join('\n')
    expect(existingTag(lsRemote, 'ios', sha)).toBe('testflight-2026-12-18b')
    expect(existingTag(lsRemote, 'android', sha)).toBe(null)
  })

  it('matches the EAS run the tag started, not a manual run of the same commit', () => {
    const runs = [
      { id: 'manual', triggerType: 'Manual', trigger: 'amazinaz' },
      {
        id: 'tag',
        triggerType: 'GitHub',
        trigger: 'refs/tags/testflight-2026-12-18b@9764a4e6aa71',
      },
    ]
    expect(runForTag(runs, 'testflight-2026-12-18b')?.id).toBe('tag')
    expect(runForTag(runs, 'testflight-2026-12-18')).toBe(undefined)
  })

  it('refuses while a run is starting or a build of this native code exists', () => {
    expect(underway({ runs: [], builds: [] })).toBe(null)
    expect(
      underway({
        runs: [{ id: 'r', status: 'SUCCESS' }],
        builds: [{ status: 'ERRORED' }, { status: 'CANCELED' }],
      })
    ).toBe(null)
    expect(underway({ runs: [{ id: 'r1', status: 'IN_PROGRESS' }], builds: [] })).toContain('r1')
    expect(
      underway({ runs: [], builds: [{ appBuildVersion: '81', status: 'FINISHED' }] })
    ).toContain('81')
    expect(underway({ runs: [], builds: [{ id: 'b', status: 'IN_QUEUE' }] })).toContain('IN_QUEUE')
  })

  it('covers both platforms', () => {
    expect(Object.keys(RELEASES)).toEqual(['ios', 'android'])
  })
})
