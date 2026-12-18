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
  it('runs on merges to main, hourly to catch up, and dry-runs on pipeline pull requests', () => {
    expect(workflow.on.push.branches).toEqual(['main'])
    expect(workflow.on.schedule).toHaveLength(1)
    // Plans against whatever commit is live, so it needs the full history
    expect(workflow.jobs.plan.steps[0].with['fetch-depth']).toBe(0)
    expect(workflow.on.pull_request.paths).toContain('scripts/release/**')
    expect(workflow.permissions).toEqual({ contents: 'read' })
  })

  it('lets a repository variable pause every run during a rollback', () => {
    const plan = workflow.jobs.plan.steps.find((step) => step.id === 'plan')
    expect(plan.env.RELEASE_PAUSED).toBe('${{ vars.RELEASE_PAUSED }}')
  })

  it('uploads web source maps to Sentry when the release environment has a token', () => {
    const deploy = workflow.jobs.web.steps.find((step) => step.run?.includes('deploy-web.mjs'))
    expect(deploy.env.SENTRY_AUTH_TOKEN).toBe('${{ secrets.SENTRY_AUTH_TOKEN }}')
    expect([deploy.env.SENTRY_ORG, deploy.env.SENTRY_PROJECT]).toEqual(['asrafit', 'wander-fit'])
  })

  it('checks the pause again in every shipping job, since a queued job starts late', () => {
    for (const job of ['update', 'web', 'build']) {
      const { steps } = workflow.jobs[job]
      expect({ job, first: steps[0].id }).toEqual({ job, first: 'pause' })
      const shipping = steps.filter((step) =>
        /ota:publish|deploy-web\.mjs|trigger-build\.mjs/.test(step.run ?? '')
      )
      const unguarded = shipping.filter((step) => !String(step.if).includes('steps.pause.outputs'))
      expect({ job, unguarded: unguarded.map((step) => step.run) }).toEqual({ job, unguarded: [] })
    }
  })

  it('keeps keys away from pull requests', () => {
    const { plan } = workflow.jobs
    // Every keyed job depends on plan, which never runs for a pull request
    for (const name of ['update', 'web', 'build-gate', 'build']) {
      expect([workflow.jobs[name].needs].flat()).toContain('plan')
    }
    expect(plan.if).toBe("github.event_name != 'pull_request'")
    const dryRun = workflow.jobs['plan-dry-run']
    expect(dryRun.if).toBe("github.event_name == 'pull_request'")
    expect(dryRun.environment).toBe(undefined)
    expect(JSON.stringify(dryRun)).not.toContain('secrets.')
  })

  it('ships updates and the web deploy on the merge, and gates builds behind Azhar’s tap', () => {
    const { update, web, build } = workflow.jobs
    const gate = workflow.jobs['build-gate']
    expect(update.environment).toBe('release')
    expect(web.environment).toBe('release')
    // Azhar approves at the gate; only the newest waiting gate is kept
    expect(gate.environment).toBe('native-build')
    expect(gate.concurrency).toEqual({ group: 'release-build-gate', 'cancel-in-progress': true })
    // Tag pushing is never cancelled midway, and needs the approved gate
    expect(build.needs).toEqual(['plan', 'build-gate'])
    expect(build.concurrency).toEqual({ group: 'release-build', 'cancel-in-progress': false })
    expect(build.permissions).toEqual({ contents: 'write' })
    expect(update.concurrency['cancel-in-progress']).toBe(false)
    expect(web.concurrency['cancel-in-progress']).toBe(false)
    // A failed iOS step doesn't stop Android
    const androidSteps = [...update.steps, ...build.steps].filter((step) =>
      /Android/.test(step.name ?? '')
    )
    for (const step of androidSteps) expect(step.if).toContain('!cancelled()')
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
