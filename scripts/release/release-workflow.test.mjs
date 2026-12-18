import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { CHANNELS } from './plan.mjs'
import { RELEASES } from './trigger-build.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const workflow = parse(read('.github/workflows/release-on-main.yml'))
const easJson = JSON.parse(read('eas.json'))

describe('release-on-main workflow', () => {
  it('runs on merges to main and dry-runs on pipeline pull requests', () => {
    expect(workflow.on.push.branches).toEqual(['main'])
    expect(workflow.on.pull_request.paths).toContain('scripts/release/**')
    expect(workflow.permissions).toEqual({ contents: 'read' })
  })

  it('keeps keys away from pull requests', () => {
    const { plan, update, web, build } = workflow.jobs
    for (const job of [plan, update, web, build]) expect(job.if).not.toContain("== 'pull_request'")
    expect(plan.if).toBe("github.event_name != 'pull_request'")
    const dryRun = workflow.jobs['plan-dry-run']
    expect(dryRun.if).toBe("github.event_name == 'pull_request'")
    expect(dryRun.environment).toBe(undefined)
    expect(JSON.stringify(dryRun)).not.toContain('secrets.')
  })

  it('ships updates and the web deploy on the merge, and gates builds behind Azhar’s tap', () => {
    const { update, web, build } = workflow.jobs
    expect(update.environment).toBe('release')
    expect(web.environment).toBe('release')
    expect(build.environment).toBe('native-build')
    expect(build.permissions).toEqual({ contents: 'write' })
    // Only the newest waiting build is kept; updates and deploys finish in order
    expect(build.concurrency).toEqual({ group: 'release-build', 'cancel-in-progress': true })
    expect(update.concurrency['cancel-in-progress']).toBe(false)
    expect(web.concurrency['cancel-in-progress']).toBe(false)
  })

  it('publishes through ota:publish, never plain eas update, and starts builds only by tag', () => {
    const text = read('.github/workflows/release-on-main.yml')
    expect(text).not.toMatch(/eas(-cli)?(@\S+)? update/)
    expect(text).not.toContain('workflow:run')
    expect(text).not.toContain('eas build')
    for (const [platform, channel] of Object.entries(CHANNELS)) {
      expect(text).toContain(`--channel ${channel} --platform ${platform}`)
    }
  })
})

describe('EAS release workflows', () => {
  it('start from a tag only, and build the profile on each platform’s update channel', () => {
    for (const [platform, { prefix, workflow: file }] of Object.entries(RELEASES)) {
      const eas = parse(read(`.eas/workflows/${file}`))
      expect(eas.on).toEqual({ push: { tags: [`${prefix}*`] } })
      const buildJob = Object.values(eas.jobs).find((job) => job.type === 'build')
      expect(buildJob.params.platform).toBe(platform)
      expect(easJson.build[buildJob.params.profile].channel).toBe(CHANNELS[platform])
    }
  })
})
