import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parse } from 'yaml'
import {
  artifactName,
  balanceShards,
  defaultFlows,
  evidenceDirFor,
  listWebFlows,
  nightlyOnlyFlows,
  personaMode,
  root,
  selectAffectedFlows,
} from './flows.mjs'
import { loadMergedResults, renderSummary } from './summary.mjs'

const checks = parse(fs.readFileSync(path.join(root, '.github/workflows/checks.yml'), 'utf8'))
const runWorkflow = parse(
  fs.readFileSync(path.join(root, '.github/workflows/web-e2e-run.yml'), 'utf8')
)
const planJob = checks.jobs['e2e-plan']
const runCallerJob = checks.jobs['e2e-run']
const buildJob = runWorkflow.jobs['e2e-build']
const shardJob = runWorkflow.jobs['e2e-shard']
const job = checks.jobs['web-e2e']

function expandFlow(file, seen = new Set()) {
  const full = path.resolve(file)
  if (seen.has(full)) throw new Error(`runFlow cycle at ${full}`)
  seen.add(full)
  const text = fs.readFileSync(full, 'utf8')
  return text.replace(/runFlow:\s*(\S+\.yaml)/g, (_, relative) => {
    return expandFlow(path.resolve(path.dirname(full), relative), seen)
  })
}

describe('web flows', () => {
  it('lists the entry files directly under the folder', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-flows-'))
    try {
      fs.writeFileSync(path.join(dir, 'sign-up.yaml'), '')
      fs.writeFileSync(path.join(dir, 'sign-in.yaml'), '')
      fs.writeFileSync(path.join(dir, 'notes.md'), '')
      fs.mkdirSync(path.join(dir, 'shared'))
      fs.writeFileSync(path.join(dir, 'shared/login.yaml'), '')
      expect(listWebFlows(dir)).toEqual(['sign-in', 'sign-up'])
      expect(listWebFlows(path.join(dir, 'missing'))).toEqual([])
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  it('includes sign-in and the First Run, and no longer sign-up or activation', () => {
    expect(listWebFlows()).toContain('sign-in')
    expect(listWebFlows()).toContain('first-run')
    expect(listWebFlows()).not.toContain('sign-up')
    expect(listWebFlows()).not.toContain('activation')
    expect(listWebFlows()).toContain('history')
    expect(listWebFlows()).toContain('workout-exit-resume')
  })

  it('keeps launch on the web entry and a parseable header on the shared files', () => {
    const entry = fs.readFileSync(path.join(root, '.maestro/web/sign-in.yaml'), 'utf8')
    expect(entry.startsWith('url: ${VERIFY_URL}\n')).toBe(true)
    expect(entry).toContain('launchApp:')
    expect(entry.indexOf('launchApp:')).toBeLessThan(
      entry.indexOf('runFlow: ../journeys/sign-in.yaml')
    )
    expect(entry).not.toContain('appId:')
    expect(entry).not.toContain('inputText:')
    const shared = [
      '.maestro/journeys/sign-in.yaml',
      '.maestro/subflows/_sign-in.yaml',
      '.maestro/subflows/_evidence-start.yaml',
      '.maestro/subflows/_evidence-stop.yaml',
    ]
    for (const file of shared) {
      const text = fs.readFileSync(path.join(root, file), 'utf8')
      expect(text).toMatch(/^url: \$\{VERIFY_URL\}\n---\n/)
      expect(text).not.toMatch(/^appId:/m)
      expect(text).not.toContain('launchApp')
      expect(text).not.toMatch(/^env:/m)
    }
    const notes = fs.readFileSync(path.join(root, '.maestro/flow-layout.md'), 'utf8')
    expect(notes).toContain('matches a React Native Web `testID` with `id:`')
    expect(notes).toContain('copies the header of the file that contains `launchApp`')
    expect(notes).toContain('left Chromium at `data:,`')
  })

  it('records sign-in through sign-out in App settings', () => {
    const flow = expandFlow(path.join(root, '.maestro/web/sign-in.yaml'))
    const screen = [
      fs.readFileSync(path.join(root, 'app/(athlete)/index.tsx'), 'utf8'),
      fs.readFileSync(path.join(root, 'components/screens/training/TodayScreen.tsx'), 'utf8'),
    ].join('\n')
    const signOutButton = fs.readFileSync(path.join(root, 'components/SignOutButton.tsx'), 'utf8')
    const signOutScroll = fs.readFileSync(path.join(root, 'lib/signOutScroll.ts'), 'utf8')
    expect(screen).toContain('testID={`${testID}-workout-card`}')
    expect(screen).toContain('testID="today-heading"')
    expect(signOutButton).toContain('nativeID="sign-out"')
    expect(signOutButton).toContain('hashchange')
    expect(signOutButton).toContain('noteUserScroll')
    expect(signOutScroll).toContain('scrollTop')
    const start = flow.indexOf('startRecording: recording')
    const welcome = flow.indexOf('id: "today-heading|[A-Z][a-z]+day, [A-Z][a-z]{2} \\\\d+"')
    const today = flow.indexOf('assertVisible: "Today"')
    const card = flow.indexOf('id: today-workout-card')
    const workout = flow.indexOf('assertVisible: "Start Workout"')
    const shot = flow.indexOf('takeScreenshot: 03-today')
    const signOut = flow.indexOf('settings#sign-out')
    const signOutLabel = flow.indexOf('visible: "Sign out"')
    const settingsShot = flow.indexOf('takeScreenshot: 04-settings')
    const signedOut = flow.lastIndexOf(
      `id: "first-run-promise-tagline|Earn your spot. Keep getting better."`
    )
    const stop = flow.lastIndexOf('stopRecording')
    expect(start).toBeGreaterThan(flow.indexOf('launchApp'))
    expect(today).toBeGreaterThan(welcome)
    expect(card).toBeGreaterThan(today)
    expect(workout).toBeGreaterThan(card)
    expect(shot).toBeGreaterThan(workout)
    expect(signOut).toBeGreaterThan(shot)
    expect(signOutLabel).toBeGreaterThan(signOut)
    expect(settingsShot).toBeGreaterThan(signOutLabel)
    expect(signedOut).toBeGreaterThan(settingsShot)
    expect(stop).toBeGreaterThan(flow.indexOf('takeScreenshot: 05-signed-out'))
  })

  it('keeps the First Run entry thin and its journey launch-free', () => {
    const entry = fs.readFileSync(path.join(root, '.maestro/web/first-run.yaml'), 'utf8')
    expect(entry.startsWith('url: ${VERIFY_URL}\n')).toBe(true)
    expect(entry).toContain('clearState: true')
    expect(entry.indexOf('launchApp:')).toBeGreaterThan(-1)
    expect(entry.indexOf('launchApp:')).toBeLessThan(
      entry.indexOf('runFlow: ../journeys/first-run.yaml')
    )
    expect(entry).not.toContain('appId:')
    expect(entry).not.toContain('inputText:')
    const journey = fs.readFileSync(path.join(root, '.maestro/journeys/first-run.yaml'), 'utf8')
    expect(journey).toMatch(/^url: \$\{VERIFY_URL\}\n---\n/)
    expect(journey).not.toMatch(/^appId:/m)
    expect(journey).not.toContain('launchApp')
    expect(journey).not.toMatch(/^env:/m)
  })

  it('records the First Run from the promise through sign-up to Program and Today', () => {
    const flow = expandFlow(path.join(root, '.maestro/web/first-run.yaml'))
    const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
    const screens = [
      read('app/(first-run)/index.tsx'),
      read('app/(first-run)/sport.tsx'),
      read('app/(first-run)/season.tsx'),
      read('app/(first-run)/days.tsx'),
      read('app/(first-run)/equipment.tsx'),
      read('app/(first-run)/about.tsx'),
      read('app/(first-run)/reveal.tsx'),
      read('components/screens/onboarding/SplashScreen.tsx'),
      read('components/screens/onboarding/FirstRunShell.tsx'),
      read('components/screens/onboarding/FirstRunStage.tsx'),
      read('components/screens/onboarding/FirstRunScorebug.tsx'),
      read('components/screens/onboarding/FirstRunSportScreen.tsx'),
      read('components/screens/onboarding/FirstRunSeasonScreen.tsx'),
      read('components/screens/onboarding/FirstRunDaysScreen.tsx'),
      read('components/screens/onboarding/FirstRunEquipmentScreen.tsx'),
      read('components/screens/onboarding/FirstRunAboutScreen.tsx'),
      read('components/screens/onboarding/BirthFields.tsx'),
      read('components/screens/onboarding/FirstRunRevealScreen.tsx'),
      read('components/screens/onboarding/SavePlanSheet.tsx'),
      read('components/screens/onboarding/PlanAcceptance.tsx'),
      read('components/screens/onboarding/PaywallScreen.tsx'),
      read('components/screens/training/TodayScreen.tsx'),
      read('components/screens/training/ProgramWeekScheduleScreen.tsx'),
      read('components/tour/TourOverlay.tsx'),
    ].join('\n')
    // Every testID the journey taps exists in the screens (either verbatim or
    // via `${testID}-<suffix>` when `testID="save-plan"` is passed in reveal.tsx).
    const ids = [...flow.matchAll(/id: (?:([a-z0-9-]+)|"(save-plan-[a-z0-9-]+)\|[^"]+")$/gim)].map(
      (m) => m[1] ?? m[2]
    )
    const missing = [...new Set(ids)].filter((id) => {
      if (screens.includes(id)) return false
      if (id === 'tour-hint-week') {
        return !(
          screens.includes('tour-hint-${step.id}') &&
          read('components/tour/targets.tsx').includes("id: 'week'")
        )
      }
      if (id === 'today-workout-card') {
        return !(screens.includes("testID = 'today'") && screens.includes('${testID}-workout-card'))
      }
      if (id === 'program-week-title') {
        return !(screens.includes("testID = 'program-week'") && screens.includes('${testID}-title'))
      }
      if (id.startsWith('save-plan-')) {
        return !screens.includes('${testID}-' + id.slice('save-plan-'.length))
      }
      // The reveal's parts: `${testID}-<part>` under testID="first-run-reveal" in reveal.tsx.
      if (id.startsWith('first-run-reveal-')) {
        return !(
          screens.includes('testID="first-run-reveal"') &&
          screens.includes('${testID}-' + id.slice('first-run-reveal-'.length))
        )
      }
      // The scorebug's cells: `${testID}-val-${cell.key}` under testID="first-run-progress".
      if (id.startsWith('first-run-progress-val-')) {
        return !(
          screens.includes("testID = 'first-run-progress'") &&
          screens.includes('${testID}-val-${cell.key}')
        )
      }
      return true
    })
    // The equipment step is answered by id, and so is a row to edit on the finish.
    expect(screens).toContain('testID={`first-run-equipment-${value}`}')
    expect(screens).toContain('testID={`first-run-equipment-gear-${item}`}')
    expect(screens).toContain('testID={`${testID}-${id}`}')
    for (const answer of ['days', 'season', 'about']) expect(screens).toContain(`id: '${answer}'`)
    expect(screens).toContain('testID={`${testID}-phase-${i}`}')
    // The about screen is answered by id: the two years rows, then the birth fields
    // and their sheets.
    expect(screens).toContain('testID={`birth-${which}-field`}')
    expect(screens).toContain('testID={`birth-month-${value}`}')
    expect(screens).toContain('testID={`birth-year-${value}`}')
    expect(screens).toContain('testID={`${choiceID}-${option.value}`}')
    for (const row of ['years-choice', 'strength-years-choice', 'about-gender'])
      expect(screens).toContain(`choiceID="${row}"`)
    expect(missing).toEqual([])
    const order = [
      'startRecording: recording',
      `id: "first-run-promise-tagline|Earn your spot. Keep getting better."`,
      'assertNotVisible: "WELCOME BACK"',
      'tapOn: "Choose your sport"',
      'assertVisible: "1/7"',
      'id: "Basketball"',
      'visible: "What do you play most?"',
      'assertVisible: "2/7"',
      'id: "position-picker-guard|',
      'visible: "GUARD"',
      'takeScreenshot: 02a-position',
      'id: "Pickleball"',
      'visible: "1/6"',
      'id: "Back. Step 2 of 6.*Target date, not answered.*"',
      'id: "Back. Step 2 of 6.*Target date, in .*"',
      'tapOn: "No date yet"',
      'id: "Back. Step 2 of 6.*Target date, No date yet.*"',
      'id: "day-toggle-2|Tuesday"',
      'visible: ".*, added to your week"',
      'notVisible: ".*, added to your week"',
      'visible: "What can you train with?"',
      'assertVisible: "4/6"',
      'id: "first-run-equipment-home|Some equipment.*"',
      'id: "first-run-equipment-gear-dumbbell|Dumbbells"',
      'visible: "1 selected"',
      'id: "first-run-equipment-bodyweight|Bodyweight.*"',
      'visible: "Tell us about your training"',
      'id: "years-choice-new|Years of pickleball training, under 1 year"',
      'id: "strength-years-choice-1-2|Years of strength training, 1–2 years"',
      'id: "Equipment, Bodyweight. Edit"',
      'id: "birth-month-field|Birth month, not answered"',
      'id: "birth-month-1|January"',
      'id: "birth-year-field|Birth year, not answered"',
      'id: "birth-year-2001|2001"',
      'id: "about-gender-female|Gender, Female"',
      'visible: "ROTATION · NOVICE"',
      'assertVisible: "12-week plan"',
      'id: "first-run-reveal-phase-1|Train, weeks 5 to 8"',
      'tapOn: "Preview Week 1"',
      'assertVisible: "Your phases"',
      'tapOn: "Done"',
      'tapOn: "Edit answers"',
      'id: "first-run-reveal-about|About you: .*Female. Edit"',
      'id: "first-run-reveal-season|Target date: No date yet. Edit"',
      'assertVisible: "Bodyweight"',
      'id: "first-run-reveal-days|Training days: .*"',
      'visible: "Edit answers"',
      'id: "first-run-reveal-days|Training days: Mon / Wed / Fri. Edit"',
      'id: "first-run-reveal-season|Target date: .*"',
      'tapOn: "Save my plan"',
      'id: "save-plan-google|Continue with Google"',
      'assertVisible: "Save your plan"',
      'assertNotVisible: "Skip"',
      'id: "save-plan-email|Continue with email"',
      'assertVisible: "Check this box to continue"',
      'id: "save-plan-accept|I agree to the Terms.*"',
      'id: "save-plan-email-input|Email address"',
      'inputText: ${PERSONA_EMAIL}',
      'id: "save-plan-submit|Continue"',
      'visible: "Check your email"',
      'id: "save-plan-code-digit-0"',
      'id: "save-plan-code-digit-5"',
      'id: "save-plan-code|Verification code"',
      'inputText: "424242"',
      'visible: "Up next · .*"',
      'id: program-week-title',
      'assertNotVisible: "WARMUP"',
      'id: "tour-hint-week"',
      'takeScreenshot: 09-program',
      'tapOn: "Skip"',
      'id: "tab-today|Today"',
      'id: today-workout-card',
      'assertVisible: "Start Workout"',
      'takeScreenshot: 10-first-workout',
      'stopRecording',
    ]
    // Jest's expect takes no message, so failures name the steps in the diff.
    expect(order.filter((needle) => !flow.includes(needle))).toEqual([])
    const positions = order.map((needle) => flow.indexOf(needle))
    const outOfOrder = order.filter((needle, i) => i > 0 && positions[i] <= positions[i - 1])
    expect(outOfOrder).toEqual([])
    expect(flow.indexOf('launchApp')).toBeLessThan(positions[0])
    // One Space takes Tuesday away again, and nothing scrolls the focus off it first (#181).
    const between = (from, to) => flow.slice(flow.indexOf(from), flow.indexOf(to))
    const added = between('id: "day-toggle-2|Tuesday"', 'visible: ".*, added to your week"')
    const removed = between(
      'visible: ".*, added to your week"',
      'notVisible: ".*, added to your week"'
    )
    expect(removed.match(/^- inputText: " "$/gm)).toHaveLength(1)
    expect(added).not.toContain('inputText')
    expect(added + removed).not.toMatch(/^\s*- (swipe|scroll|tapOn)/m)
  })

  it('has an upload step in the checks workflow for every web flow', () => {
    const uploads = shardJob.steps
      .filter((step) => String(step.uses || '').startsWith('actions/upload-artifact@'))
      .map((step) => ({ name: step.with.name, path: step.with.path, if: step.if }))
    for (const flow of listWebFlows()) {
      const evidence = `${path.relative(root, evidenceDirFor(flow))}/`
      const expected = {
        name: artifactName(flow),
        path: evidence,
        if: `always() && hashFiles('${evidence}.scrubbed') != ''`,
      }
      // A missing step shows up as this flow's expected entry in the diff.
      expect(uploads).toContainEqual(expected)
    }
  })
})

describe('web E2E job', () => {
  it('plans, holds the backend lock across build and parallel shards, summarizes under Web E2E (advisory), and does not cancel main', () => {
    expect(checks.concurrency['cancel-in-progress']).toBe(
      "${{ github.event_name == 'pull_request' }}"
    )
    expect(planJob.outputs).toMatchObject({
      mode: '${{ steps.plan.outputs.mode }}',
      run_e2e: '${{ steps.plan.outputs.run_e2e }}',
      shards: '${{ steps.plan.outputs.shards }}',
    })
    expect(JSON.stringify(planJob)).not.toContain('secrets.')

    // Concurrency lives on the reusable-workflow caller job so the lock spans
    // both e2e-build and every parallel e2e-shard without serializing shards
    // of the same run against each other.
    expect(runCallerJob.needs).toBe('e2e-plan')
    expect(runCallerJob.uses).toBe('./.github/workflows/web-e2e-run.yml')
    expect(runCallerJob.concurrency).toEqual({
      group:
        "${{ needs.e2e-plan.outputs.mode == 'preview' && format('e2e-preview-pr-{0}', github.event.pull_request.number) || 'e2e-backend' }}",
      'cancel-in-progress': false,
      queue: 'max',
    })
    expect(runWorkflow.concurrency).toBeUndefined()
    expect(buildJob.concurrency).toBeUndefined()
    expect(shardJob.concurrency).toBeUndefined()

    expect(shardJob.needs).toBe('e2e-build')
    expect(shardJob.strategy['fail-fast']).toBe(false)
    expect(shardJob.strategy.matrix.shard).toBe('${{ fromJson(inputs.shards) }}')

    expect(job.name).toContain("|| 'Web E2E (advisory)'")
    expect(job.needs).toEqual(['e2e-plan', 'e2e-run'])
  })

  it('passes only the key each step needs across build and shard jobs', () => {
    const callerPreviewName =
      "${{ needs.e2e-plan.outputs.mode == 'preview' && format('pr-{0}', github.event.pull_request.number) || '' }}"
    expect(runCallerJob.with.preview_name).toBe(callerPreviewName)
    expect(runCallerJob.secrets).toEqual({
      CLERK_SECRET_KEY: '${{ secrets.CLERK_SECRET_KEY }}',
      CONVEX_DEPLOY_KEY_E2E: '${{ secrets.CONVEX_DEPLOY_KEY_E2E }}',
      CONVEX_PREVIEW_DEPLOY_KEY_E2E: '${{ secrets.CONVEX_PREVIEW_DEPLOY_KEY_E2E }}',
    })

    const previewOnly =
      "${{ inputs.mode == 'preview' && secrets.CONVEX_PREVIEW_DEPLOY_KEY_E2E || '' }}"
    const nonPreviewDev = "${{ inputs.mode != 'preview' && secrets.CONVEX_DEPLOY_KEY_E2E || '' }}"

    const deploy = buildJob.steps.find((step) => (step.run || '').endsWith('run.mjs deploy'))
    expect(deploy.id).toBe('backend')
    expect(deploy.env.VERIFY_BACKEND_MODE).toBe('${{ inputs.mode }}')
    expect(deploy.env.EXPO_PUBLIC_CONVEX_URL_E2E).toBe('${{ vars.EXPO_PUBLIC_CONVEX_URL_E2E }}')
    expect(deploy.env.CONVEX_DEPLOY_KEY_E2E).toBe(nonPreviewDev)
    expect(deploy.env.CONVEX_PREVIEW_DEPLOY_KEY_E2E).toBe(previewOnly)
    expect(deploy.env.CONVEX_PREVIEW_NAME_E2E).toBe('${{ inputs.preview_name }}')

    const exportStep = buildJob.steps.find((step) => (step.run || '').endsWith('run.mjs export'))
    expect(exportStep.env.EXPO_PUBLIC_CONVEX_URL_E2E).toBe(
      '${{ steps.backend.outputs.convex_url }}'
    )

    const shardSteps = shardJob.steps.filter((step) =>
      /run\.mjs (all\b|teardown$)/.test(step.run || '')
    )
    expect(shardSteps.length).toBe(2)
    for (const step of shardSteps) {
      expect(step.env.EXPO_PUBLIC_CONVEX_URL_E2E).toBe('${{ needs.e2e-build.outputs.convex_url }}')
      expect(step.env.CONVEX_DEPLOY_KEY_E2E).toBe(nonPreviewDev)
      expect(step.env.CONVEX_PREVIEW_DEPLOY_KEY_E2E).toBe(previewOnly)
      expect(step.env.CONVEX_PREVIEW_NAME_E2E).toBe('${{ inputs.preview_name }}')
    }
    expect(buildJob.env).not.toHaveProperty('EXPO_PUBLIC_CONVEX_URL_E2E')
    expect(shardJob.env).not.toHaveProperty('EXPO_PUBLIC_CONVEX_URL_E2E')
  })

  it('is skipped on fork pull requests', () => {
    expect(planJob.if).toContain(
      'github.event.pull_request.head.repo.full_name == github.repository'
    )
    expect(job.if).toContain('github.event.pull_request.head.repo.full_name == github.repository')
  })

  it('runs on pull requests and pushes to main', () => {
    expect(checks.on).toHaveProperty('pull_request')
    expect(checks.on.push.branches).toEqual(['main'])
  })

  it('deploys and exports in build, downloads and tears down before uploading in shards, and summarizes last', () => {
    const buildRuns = buildJob.steps.map((step) => step.run || step.uses || '')
    expect(buildRuns.findIndex((r) => r.includes('run.mjs deploy'))).toBeLessThan(
      buildRuns.findIndex((r) => r.includes('run.mjs export'))
    )
    expect(buildRuns.findIndex((r) => r.includes('run.mjs export'))).toBeLessThan(
      buildRuns.findIndex((r) => r.includes('actions/upload-artifact@'))
    )

    const shardRuns = shardJob.steps.map((step) => step.run || step.uses || '')
    const index = (text) => shardRuns.findIndex((run) => run.includes(text))
    expect(index('actions/download-artifact@')).toBeLessThan(index('run.mjs all'))
    expect(index('run.mjs all')).toBeLessThan(index('run.mjs teardown'))
    expect(index('run.mjs teardown')).toBeLessThan(index('actions/upload-artifact@'))

    const summaryRuns = job.steps.map((step) => step.run || step.uses || '')
    expect(summaryRuns.some((r) => r.includes('summary.mjs'))).toBe(true)
  })

  it('keeps secrets out of the install steps', () => {
    for (const current of [planJob, buildJob, shardJob, job]) {
      expect(JSON.stringify(current.env || {})).not.toContain('secrets.')
      for (const step of current.steps) {
        const usesSecrets = JSON.stringify(step.env || {}).includes('secrets.')
        if (usesSecrets)
          expect(step.run).toMatch(/^node scripts\/verify\/run\.mjs (deploy|all\b|teardown)/)
      }
    }
  })
})

describe('summary', () => {
  it("links each flow's artifact and marks missing flows", () => {
    const markdown = renderSummary({
      flows: ['sign-in', 'sign-up'],
      results: [{ flow: 'sign-in', status: 'passed', seconds: 41, artifact: 'e2e-web-sign-in' }],
      artifacts: { 'e2e-web-sign-in': 'https://github.com/o/r/actions/runs/1/artifacts/9' },
      runUrl: 'https://github.com/o/r/actions/runs/1',
    })
    expect(markdown).toContain(
      '| sign-in | ✅ passed | 41s | [e2e-web-sign-in](https://github.com/o/r/actions/runs/1/artifacts/9) |  |'
    )
    expect(markdown).toContain('| sign-up | ⚪ not run |  | e2e-web-sign-up (not uploaded) |  |')
  })

  it('shows the error and escapes table pipes', () => {
    const markdown = renderSummary({
      flows: ['sign-in'],
      results: [{ flow: 'sign-in', status: 'failed', seconds: 3, error: 'a | b\nc' }],
      artifacts: {},
      runUrl: '',
    })
    expect(markdown).toContain(
      '| sign-in | ❌ failed | 3s | e2e-web-sign-in (not uploaded) | a \\| b c |'
    )
  })

  it('says when no flow ran', () => {
    const markdown = renderSummary({ flows: ['sign-in'], results: null, artifacts: {}, runUrl: '' })
    expect(markdown).toContain('No flow ran.')
    expect(markdown).toContain('| sign-in | ⚪ not run |')
    expect(markdown).toContain('startRecording/recording.mp4')
  })
})

describe('persona modes per flow', () => {
  it('makes the First Run account through the UI and signs in onboarded otherwise', () => {
    expect(personaMode('first-run')).toBe('first-run')
    expect(personaMode('app-tour')).toBe('onboarded')
    expect(personaMode('workout-equipment')).toBe('equipment')
    expect(personaMode('history')).toBe('with-history')
    expect(personaMode('sign-in')).toBe('onboarded')
  })
})

function readNativeWorkoutSources() {
  return [
    'app/(athlete)/index.tsx',
    'app/(athlete)/workout/[id].tsx',
    'app/(athlete)/workout/execute/[id].tsx',
    'components/screens/training/TodayScreen.tsx',
    'components/screens/training/TodayPausedScreen.tsx',
    'components/screens/training/WorkoutScreen.tsx',
    'components/screens/training/WorkoutEditor.tsx',
    'components/screens/training/WorkoutTimeClock.tsx',
    'components/screens/training/WarmupScreen.tsx',
    'components/screens/training/ExecuteView.tsx',
    'components/screens/training/ExecutePauseScreen.tsx',
    'components/screens/training/ExecuteQueueScreen.tsx',
    'components/exercise-figure/figureTurn.tsx',
  ]
    .map((file) => fs.readFileSync(path.join(root, file), 'utf8'))
    .join('\n')
}

function hasScreenTestId(sources, id) {
  if (sources.includes(`testID="${id}"`)) return true
  if (sources.includes(`testID = '${id}'`)) return true
  if (/^execute-set-\d+-done$/.test(id)) {
    return sources.includes('testID={isDone ? `${testID}-set-${set.number}-done` : undefined}')
  }
  for (const prefix of ['workout-detail-', 'execute-pause-', 'execute-']) {
    if (id.startsWith(prefix)) {
      const suffix = id.slice(prefix.length)
      if (sources.includes('testID={`${testID}-' + suffix + '`}')) return true
    }
  }
  return false
}

describe('native reorder flow', () => {
  const flowText = fs.readFileSync(path.join(root, '.maestro/native/workout-reorder.yaml'), 'utf8')

  it('only uses testIDs that exist in the screens it drives', () => {
    const sources = readNativeWorkoutSources()
    const ids = [...new Set([...flowText.matchAll(/id: (\S+)/g)].map((m) => m[1]))]
    const missing = ids.filter((id) => !hasScreenTestId(sources, id))
    expect(missing).toEqual([])
  })

  it('logs a set, restarts, resumes, and checks the set stayed on the first exercise', () => {
    const steps = parse(flowText.split(/^---$/m)[1])
    const at = (predicate) => steps.findIndex(predicate)
    const logged = at((s) => s.tapOn?.id === 'execute-primary')
    const exit = at((s) => s === 'stopApp')
    const resume = at((s) => s.tapOn === 'Resume Workout')
    const finalCheck = steps.length - 2
    expect([logged > 0, exit > logged, resume > exit]).toEqual([true, true, true])
    expect(steps[finalCheck].assertVisible).toEqual({ id: 'execute-set-1-done' })
  })
})

describe('native queue reorder flow', () => {
  const flowText = fs.readFileSync(
    path.join(root, '.maestro/native/workout-queue-reorder.yaml'),
    'utf8'
  )

  it('only uses testIDs that exist in the screens it drives', () => {
    const sources = readNativeWorkoutSources()
    const ids = [...new Set([...flowText.matchAll(/id: (\S+)/g)].map((m) => m[1]))]
    const missing = ids.filter((id) => !hasScreenTestId(sources, id))
    expect(missing).toEqual([])
  })

  it('checks both moved lifts in the drawer, then that Execute agrees, then the drawer again', () => {
    const steps = parse(flowText.split(/^---$/m)[1])
    const at = (predicate) => steps.findIndex(predicate)
    const second = at((s) => s.assertVisible?.text === '(?i)${SECOND_UPCOMING}')
    const close = at((s) => s.tapOn === 'Close exercises')
    const next = at((s) => s.assertVisible?.id === 'execute-next')
    const reopen = at((s) => s.tapOn?.id === 'execute-queue-tab')
    expect([second >= 0, close > second, next > close, reopen > next]).toEqual([
      true,
      true,
      true,
      true,
    ])
    expect(
      steps.slice(reopen).some((s) => s.assertVisible?.text === '(?i)${SECOND_UPCOMING}')
    ).toBe(true)
  })
})

describe('native Workout detail scroll flow (#407)', () => {
  const flowText = fs.readFileSync(
    path.join(root, '.maestro/native/workout-detail-scroll.yaml'),
    'utf8'
  )

  it('only uses testIDs that exist in the screens it drives', () => {
    const sources = readNativeWorkoutSources()
    const ids = [...new Set([...flowText.matchAll(/id: (\S+)/g)].map((m) => m[1]))]
    const missing = ids.filter((id) => !hasScreenTestId(sources, id))
    expect(missing).toEqual([])
  })

  it('starts its first drag on a lift row and checks the page moved', () => {
    const steps = parse(flowText.split(/^---$/m)[1])
    const drag = steps.findIndex((s) => s.swipe)
    expect(steps.slice(0, drag)).toContainEqual({ assertVisible: 'Move .+' })
    expect(steps[drag].swipe).toEqual({ from: { text: '${FIRST_LIFT}' }, direction: 'UP' })
    expect(steps.slice(0, drag)).toContainEqual({ assertNotVisible: '${LAST_LIFT}' })
    const moved = {
      when: { notVisible: '${LAST_LIFT}' },
      commands: [{ assertNotVisible: { id: 'workout-detail-warmup' } }],
    }
    expect(steps[drag + 1].runFlow).toEqual(moved)
    expect(steps.slice(drag + 1)).toContainEqual({ assertVisible: '${LAST_LIFT}' })
    // A flick on a grip is a scroll too: the order after it is the order before
    const flick = steps.findIndex((s) => s.swipe?.from?.text === 'Move .+')
    const order = {
      assertVisible: { text: '${SECOND_LIFT}', below: { text: '${FIRST_LIFT}' } },
    }
    expect(steps[flick - 1]).toEqual(order)
    expect(steps.slice(flick + 1)).toContainEqual(order)
  })
})

describe('Android Back flow (#446)', () => {
  const steps = parse(
    fs
      .readFileSync(path.join(root, '.maestro/native/subflows/_back-from-screens.yaml'), 'utf8')
      .split(/^---$/m)[1]
  )

  it('presses Back with the sheet open, then without it, and lands on details, then Today', () => {
    const landings = steps.flatMap((step, i) =>
      step === 'back' ? [steps.slice(i + 1, i + 3)] : []
    )
    expect(landings[0]).toEqual([
      { extendedWaitUntil: { notVisible: { id: 'workout-detail-warmup-sheet' }, timeout: 15000 } },
      { assertVisible: { id: 'workout-detail-primary' } },
    ])
    expect(landings[1][0].extendedWaitUntil.visible).toEqual({ id: 'today-open-workout' })
  })
})

describe('native Save your plan keyboard flow (#457)', () => {
  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
  const flowText = read('.maestro/native/save-plan-send-code.yaml')

  it('only uses save-plan testIDs that exist in the sheet', () => {
    const sheet = ['SavePlanSheet', 'PlanAcceptance']
      .map((name) => read(`components/screens/onboarding/${name}.tsx`))
      .join('\n')
    const ids = [...flowText.matchAll(/id: save-plan-(\S+)/g)].map((m) => m[1])
    expect(ids.length).toBeGreaterThan(0)
    expect(ids.filter((id) => !sheet.includes(`\${testID}-${id}`))).toEqual([])
  })

  it('taps Continue straight after typing, with the keyboard still open', () => {
    const steps = parse(flowText.split(/^---$/m)[1])
    const typed = steps.findIndex((s) => s.inputText === 'missing-domain')
    const sent = steps.findIndex((s) => s.tapOn?.id === 'save-plan-submit')
    expect(typed).toBeGreaterThan(0)
    expect(steps.slice(typed + 1, sent)).toEqual([
      'waitForAnimationToEnd',
      { takeScreenshot: 'save-plan-send-code-keyboard-open' },
    ])
  })
})

describe('native no-auto-advance flow', () => {
  const flowPath = path.join(root, '.maestro/native/workout-no-auto-advance.yaml')
  const flowText = fs.readFileSync(flowPath, 'utf8')

  it('parses with an appId header and does not launch', () => {
    const [header] = flowText.split(/^---$/m)
    expect(parse(header).appId).toBe('com.offseason.asrafit')
    expect(flowText).not.toContain('launchApp')
  })

  it('only uses testIDs that exist in the screens it drives', () => {
    const sources = readNativeWorkoutSources()
    const ids = [...new Set([...flowText.matchAll(/id: (\S+)/g)].map((m) => m[1]))]
    const missing = ids.filter((id) => !hasScreenTestId(sources, id))
    expect(missing).toEqual([])
  })

  it('waits past the old 1.5 s delay before checking the exercise stayed', () => {
    const steps = parse(flowText.split(/^---$/m)[1])
    const wait = steps.find((s) => s.extendedWaitUntil)?.extendedWaitUntil
    expect(wait.timeout).toBeGreaterThan(1500)
    expect(wait.optional).toBe(true)
    const waitIndex = steps.findIndex((s) => s.extendedWaitUntil)
    const nextIndex = steps.findIndex((s) => s.tapOn?.id === 'execute-next')
    expect(steps[waitIndex + 1].assertVisible.text).toBe('${maestro.copiedText}')
    expect(nextIndex).toBeGreaterThan(waitIndex)
  })
})

describe('native set keypad flow (#390)', () => {
  const flowText = fs.readFileSync(
    path.join(root, '.maestro/native/workout-set-keypad.yaml'),
    'utf8'
  )

  it('only uses testIDs that exist in the screens it drives', () => {
    const sources = readNativeWorkoutSources()
    const editor = fs.readFileSync(
      path.join(root, 'components/screens/training/SetEditScreen.tsx'),
      'utf8'
    )
    const ids = [...new Set([...flowText.matchAll(/id: (\S+)/g)].map((m) => m[1]))]
    const missing = ids.filter((id) => {
      if (id === 'execute-set-1-edit') return !sources.includes('-set-${set.number}-edit`')
      const part = id.match(/^execute-set-edit(-.+)$/)?.[1]
      if (!part) return !hasScreenTestId(sources, id)
      // The load field is a Stepper: `${testID}-load`, then `${testID}-value` inside it
      const names = part === '-load-value' ? ['-load', '-value'] : [part]
      return names.some((name) => !editor.includes(`\${testID}${name}`))
    })
    expect(missing).toEqual([])
  })

  it('taps Log Set with the number pad still open, then checks the set is done', () => {
    const steps = parse(flowText.split(/^---$/m)[1])
    const focus = steps.findIndex((s) => s.tapOn?.id === 'execute-set-edit-load-value')
    const log = steps.findIndex((s) => s.tapOn?.id === 'execute-set-edit-primary')
    expect(focus).toBeGreaterThan(0)
    expect(log).toBeGreaterThan(focus)
    const between = steps.slice(focus + 1, log)
    expect(between.filter((s) => s === 'hideKeyboard' || s.tapOn || s.pressKey)).toEqual([])
    expect(steps[log + 1]).toEqual({
      assertVisible: 'Set 1, .*, (no load|Bodyweight), Done.*',
    })
  })
})

describe('app settings skin tone journey (#250)', () => {
  // Every command of a journey in order, with the commands inside repeat and runFlow blocks.
  // A repeat's `while` condition is its own step, so a scroll loop's target is checked too.
  const journeySteps = (name) => {
    const text = fs.readFileSync(path.join(root, `.maestro/journeys/${name}.yaml`), 'utf8')
    const steps = []
    const walk = (commands) => {
      for (const command of commands || []) {
        const name = typeof command === 'string' ? command : Object.keys(command)[0]
        const args = typeof command === 'string' ? null : command[name]
        const target = args?.visible || args?.notVisible || args
        steps.push({
          name,
          id: target?.id,
          gone: Boolean(args?.notVisible),
          value: typeof args === 'string' ? args : undefined,
        })
        const condition = args?.while?.visible || args?.while?.notVisible
        if (condition?.id) steps.push({ name: 'while', id: condition.id, gone: false })
        if (name === 'repeat' || name === 'runFlow') walk(args?.commands)
      }
    }
    walk(parse(text.split(/^---$/m)[1]))
    return steps
  }
  // Steps that check what the screen shows, rather than act on it
  const CHECKS = new Set(['assertVisible', 'assertNotVisible', 'extendedWaitUntil', 'while'])
  const inOrder = (steps, order) => {
    let from = 0
    return order.map((predicate) => {
      const at = steps.findIndex((s, i) => i >= from && predicate(s))
      if (at >= 0) from = at + 1
      return at >= 0
    })
  }
  const steps = journeySteps('app-settings')
  const skinIds = [
    ...new Set(
      steps
        .map((s) => s.id)
        .filter(
          (id) => id?.startsWith('settings-skin-tone') || id?.startsWith('Figure skin tone, ')
        )
    ),
  ]

  it('chooses a tone, sees it on the row, and restores the default', () => {
    const row = (tone) => `settings-skin-tone|Figure skin tone, ${tone}`
    const value = (tone) => `Figure skin tone, ${tone}`
    const reset = 'settings-skin-tone-reset|Use default skin tone, Medium light'
    const order = [
      (s) => s.name === 'assertVisible' && s.id === value('Medium light'),
      (s) => s.name === 'tapOn' && s.id === row('Medium light'),
      (s) => s.name === 'assertNotVisible' && s.id === reset,
      (s) => s.name === 'tapOn' && s.id === 'settings-skin-tone-d|Medium dark skin tone',
      (s) => s.name === 'assertVisible' && s.id === reset,
      (s) => s.name === 'tapOn' && s.id === 'settings-skin-tone-done|Done',
      (s) => s.name === 'extendedWaitUntil' && !s.gone && s.id === value('Medium dark'),
      (s) => s.name === 'tapOn' && s.id === row('Medium dark'),
      (s) => s.name === 'tapOn' && s.id === reset,
      (s) => s.name === 'extendedWaitUntil' && s.gone && s.id === reset,
      (s) => s.name === 'tapOn' && s.id === 'settings-skin-tone-done|Done',
      (s) => s.name === 'extendedWaitUntil' && !s.gone && s.id === value('Medium light'),
      (s) => s.name === 'assertNotVisible' && s.id === value('Medium dark'),
    ]
    expect(inOrder(steps, order)).toEqual(order.map(() => true))
  })

  it("checks the row's tone by its label alone, never through the row's fixed testID", () => {
    // "settings-skin-tone|Figure skin tone, Dark" also matches the row's testID, which is the same
    // for every tone, so a check written that way passes with the wrong tone on screen.
    for (const name of ['app-settings', 'workout-log-finish']) {
      const loose = journeySteps(name)
        .filter((s) => CHECKS.has(s.name) && s.id?.startsWith('settings-skin-tone|'))
        .map((s) => `${name}: ${s.name} ${s.id}`)
      expect(loose).toEqual([])
    }
  })

  it('switches the appearance, finds it kept after a reload, and goes back to the device (#261)', () => {
    const option = { system: 'Use device', whiteboard: 'Whiteboard', chalkboard: 'Chalkboard' }
    const pick = (id) => (s) =>
      s.name === 'tapOn' && s.id === `settings-appearance-${id}|${option[id]}.*`
    const says = (label) => (s) => CHECKS.has(s.name) && !s.gone && s.id === `Appearance, ${label}`
    const order = [
      says('Use device'),
      pick('whiteboard'),
      pick('chalkboard'),
      says('Chalkboard'),
      (s) => s.name === 'openLink',
      says('Chalkboard'),
      pick('system'),
      says('Use device'),
    ]
    expect(inOrder(steps, order)).toEqual(order.map(() => true))
    // the row's testID is the same for every choice, so a check through it proves nothing
    expect(
      steps.filter((s) => CHECKS.has(s.name) && s.id?.startsWith('settings-appearance|'))
    ).toEqual([])
  })

  it('chooses a tone off the default in Settings before the workout reaches Execute', () => {
    const workout = journeySteps('workout-log-finish')
    const order = [
      (s) => s.name === 'runFlow' && s.value === '../subflows/_open-app-settings.yaml',
      (s) => s.name === 'tapOn' && s.id === 'settings-skin-tone-e|Dark skin tone',
      (s) => s.name === 'tapOn' && s.id === 'settings-skin-tone-done|Done',
      (s) => s.name === 'extendedWaitUntil' && !s.gone && s.id === 'Figure skin tone, Dark',
      (s) => s.name === 'takeScreenshot' && s.value === '00-skin-tone-dark',
      // the reload, then Settings again: the tone must come back from the device
      (s) => s.name === 'openLink',
      (s) => s.name === 'runFlow' && s.value === '../subflows/_open-app-settings.yaml',
      (s) => s.name === 'assertVisible' && s.id === 'Figure skin tone, Dark',
      (s) => s.name === 'assertNotVisible' && s.id === 'Figure skin tone, Medium light',
      (s) => s.name === 'takeScreenshot' && s.value === '00b-skin-tone-after-reload',
      (s) => s.name === 'extendedWaitUntil' && !s.gone && s.id === 'today-workout-card',
      (s) => s.name === 'tapOn' && s.id?.startsWith('today-open-workout|'),
      (s) => s.name === 'extendedWaitUntil' && !s.gone && s.id === 'execute-title',
      (s) => s.name === 'takeScreenshot' && s.value === '01c-execute-demo',
    ]
    expect(inOrder(workout, order)).toEqual(order.map(() => true))
    // Dark is not the default, so the screenshot can't pass on the default tone
    const toneSource = fs.readFileSync(path.join(root, 'lib/exerciseFigure/skinTone.ts'), 'utf8')
    expect(toneSource).toContain("DEFAULT_SKIN_TONE: SkinTone = 'b'")
    expect(toneSource).toMatch(/^ {2}e: \{\n {4}label: 'Dark'/m)
  })

  it('only names skin-tone testIDs and labels the Settings screen and sheet render', () => {
    const sheet = fs.readFileSync(path.join(root, 'components/settings/SkinToneSheet.tsx'), 'utf8')
    const screen = fs.readFileSync(
      path.join(root, 'components/screens/record/SettingsScreen.tsx'),
      'utf8'
    )
    const toneSource = fs.readFileSync(path.join(root, 'lib/exerciseFigure/skinTone.ts'), 'utf8')
    const labels = Object.fromEntries(
      [...toneSource.matchAll(/^ {2}([a-e]): \{\n {4}label: '([^']+)'/gm)].map((m) => [m[1], m[2]])
    )
    expect(Object.keys(labels)).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(toneSource).toContain("DEFAULT_SKIN_TONE: SkinTone = 'b'")
    expect(screen).toContain("testID = 'settings'")
    expect(screen).toContain('testID={`${testID}-skin-tone`}')
    expect(sheet).toContain('testID={`settings-skin-tone-${tone}`}')
    expect(sheet).toContain('accessibilityLabel={`${skinToneLabel(tone)} skin tone`}')
    expect(sheet).toContain('testID="settings-skin-tone-done"')
    expect(sheet).toContain('testID="settings-skin-tone-reset"')
    expect(sheet).toContain(
      'accessibilityLabel={`Use default skin tone, ${skinToneLabel(DEFAULT_SKIN_TONE)}`}'
    )
    const known = new Set([
      'settings-skin-tone-done|Done',
      `settings-skin-tone-reset|Use default skin tone, ${labels.b}`,
      ...Object.values(labels).map((label) => `settings-skin-tone|Figure skin tone, ${label}`),
      ...Object.values(labels).map((label) => `Figure skin tone, ${label}`),
      ...Object.entries(labels).map(
        ([tone, label]) => `settings-skin-tone-${tone}|${label} skin tone`
      ),
    ])
    const workoutIds = journeySteps('workout-log-finish')
      .map((s) => s.id)
      .filter((id) => id?.startsWith('settings-skin-tone') || id?.startsWith('Figure skin tone, '))
    expect(skinIds.length).toBeGreaterThan(0)
    expect(workoutIds.length).toBeGreaterThan(0)
    expect([...skinIds, ...workoutIds].filter((id) => !known.has(id))).toEqual([])
  })
})

describe('nightly-only flows', () => {
  it('leaves the nightly-only flows out of pull request runs and keeps them everywhere else', () => {
    const available = listWebFlows()
    expect(available).toContain('workout-loop')
    expect(defaultFlows(available, 'pr')).not.toContain('workout-loop')
    expect(defaultFlows(available, 'pr')).toEqual(
      available.filter((flow) => !nightlyOnlyFlows.includes(flow))
    )
    expect(defaultFlows(available, 'all')).toEqual(available)
    expect(defaultFlows(available, undefined)).toEqual(available)
  })

  it('names only flows that exist, so a rename cannot silently drop a flow from PRs', () => {
    expect(nightlyOnlyFlows.filter((flow) => !listWebFlows().includes(flow))).toEqual([])
  })

  it('plans PR runs via run.mjs plan and passes shard flows to run.mjs all', () => {
    const planStep = planJob.steps.find((s) => (s.run || '').endsWith('run.mjs plan'))
    expect(planStep).toBeDefined()
    const shardStep = shardJob.steps.find((s) => /run\.mjs all /.test(s.run || ''))
    expect(shardStep.run).toBe(
      "node scripts/verify/run.mjs all ${{ join(matrix.shard.flows, ' ') }}"
    )
  })
})

describe('sharding and affected-flow selection', () => {
  it('balances flows across shards by recorded duration', () => {
    const shards = balanceShards(
      ['first-run', 'workout-exit-resume', 'reassessment', 'app-settings', 'sign-in', 'history'],
      4
    )
    expect(shards).toHaveLength(4)
    expect(shards.flatMap((s) => s.flows).sort()).toEqual([
      'app-settings',
      'first-run',
      'history',
      'reassessment',
      'sign-in',
      'workout-exit-resume',
    ])
    expect(Math.max(...shards.map((s) => s.estimatedSeconds))).toBeLessThanOrEqual(130)
    expect(balanceShards([], 4)).toEqual([])
  })

  it('skips docs/test PRs, narrows isolated screen PRs, and fails safe on shared/backend/unknown changes', () => {
    const available = listWebFlows()
    const prAll = defaultFlows(available, 'pr')
    expect(
      selectAffectedFlows(['README.md', 'docs/BUILDS.md', 'lib/__tests__/foo.test.ts'], {
        available,
      }).flows
    ).toEqual([])
    expect(selectAffectedFlows(['app/(first-run)/sport.tsx'], { available }).flows).toEqual([
      'first-run',
    ])
    expect(
      selectAffectedFlows(['components/tour/AppTourProvider.tsx'], { available }).flows
    ).toEqual(['app-tour', 'first-run'])
    expect(selectAffectedFlows(['app/(reassessment)/results.tsx'], { available }).flows).toEqual([
      'reassessment',
    ])
    // Execute and workout detail run the journeys that start, log, leave and finish a workout.
    for (const file of [
      'app/(athlete)/workout/execute/[id].tsx',
      'app/(athlete)/workout/execute/_layout.tsx',
      'app/(athlete)/workout/[id].tsx',
      'components/screens/training/ExecuteScreen.tsx',
      'components/screens/training/ExecuteView.tsx',
      'components/screens/training/ExecuteQueueScreen.tsx',
      'components/screens/training/ExecutePauseScreen.tsx',
      'components/screens/training/SetEditScreen.tsx',
      'components/screens/training/FinishScreen.tsx',
      'components/finish/FinishPicture.tsx',
      'lib/finish/play.ts',
    ]) {
      expect({ file, flows: selectAffectedFlows([file], { available }).flows }).toEqual({
        file,
        flows: [
          'workout-edit',
          'workout-equipment',
          'workout-exit-resume',
          'workout-log-finish',
          'workout-own-weights',
        ],
      })
    }
    // History review: History opens a finished session's review.
    for (const file of [
      'app/(athlete)/workout/review/[id].tsx',
      'app/(athlete)/history.tsx',
      'components/screens/record/HistoryScreen.tsx',
      'components/screens/record/HistoryEmptyScreen.tsx',
      'components/screens/record/HistoryTape.tsx',
      'components/screens/record/ChooseLiftsSheet.tsx',
    ]) {
      expect({ file, flows: selectAffectedFlows([file], { available }).flows }).toEqual({
        file,
        flows: file.includes('/review/') ? ['history'] : ['app-tour', 'history'],
      })
    }
    // The calendar is on Program's month schedule, and History draws the same marks and rows.
    for (const file of [
      'components/calendar/MonthCalendar.tsx',
      'components/screens/record/SessionRow.tsx',
    ]) {
      expect({ file, flows: selectAffectedFlows([file], { available }).flows }).toEqual({
        file,
        flows: ['app-tour', 'history', 'today-program'],
      })
    }
    for (const file of [
      'app/(athlete)/settings.tsx',
      'components/settings/DeleteAccountSheet.tsx',
    ]) {
      expect({ file, flows: selectAffectedFlows([file], { available }).flows }).toEqual({
        file,
        flows: [
          'app-settings',
          'app-tour',
          'home-weights',
          'settings-legal',
          'settings-telemetry',
          'sign-in',
          'whats-new',
        ],
      })
    }
    // A journey's own files run that journey and nothing else.
    for (const flow of available) {
      for (const file of [`.maestro/web/${flow}.yaml`, `.maestro/journeys/${flow}.yaml`]) {
        expect({ file, flows: selectAffectedFlows([file], { available }).flows }).toEqual({
          file,
          flows: [flow],
        })
      }
    }
    // Profile hosts the maxes, the training answers and the App settings row.
    for (const file of [
      'app/(athlete)/profile.tsx',
      'components/screens/record/ProfileScreen.tsx',
    ]) {
      expect({ file, flows: selectAffectedFlows([file], { available }).flows }).toEqual({
        file,
        flows: [
          'app-settings',
          'app-tour',
          'home-weights',
          'profile',
          'profile-experience',
          'profile-position',
          'settings-legal',
          'settings-telemetry',
          'sign-in',
          'training-days',
          'whats-new',
        ],
      })
    }
    expect(
      selectAffectedFlows(['components/screens/record/MaxSheet.tsx'], { available }).flows
    ).toEqual(['profile'])
    expect(
      selectAffectedFlows(['components/equipment/WeightRack.tsx', 'lib/homeRack.ts'], { available })
        .flows
    ).toEqual(['home-weights', 'workout-own-weights'])
    expect(
      selectAffectedFlows(
        ['components/screens/record/TrainingDaysSheet.tsx', 'hooks/useTrainingDays.ts'],
        { available }
      ).flows
    ).toEqual(['training-days'])
    expect(
      selectAffectedFlows(['components/screens/record/ExperienceSheet.tsx'], { available }).flows
    ).toEqual(['profile-experience'])
    expect(
      selectAffectedFlows(['components/screens/record/PositionSheet.tsx'], { available }).flows
    ).toEqual(['profile-position'])
    expect(
      selectAffectedFlows(['components/position/PositionPicker.tsx', 'lib/positionFields.ts'], {
        available,
      }).flows
    ).toEqual(['first-run', 'profile-position'])
    expect(
      selectAffectedFlows(
        [
          'app/(athlete)/whats-new.tsx',
          'components/screens/record/WhatsNewScreen.tsx',
          'lib/whatsNew.ts',
          'lib/whatsNewStorage.web.ts',
        ],
        { available }
      ).flows
    ).toEqual(['whats-new'])
    // Shared workout pieces and the workout stack's layout run the full PR suite.
    expect(
      selectAffectedFlows(['components/screens/training/WorkoutReviewScreen.tsx'], { available })
        .flows
    ).toEqual(prAll)
    expect(selectAffectedFlows(['app/(athlete)/workout/_layout.tsx'], { available }).flows).toEqual(
      prAll
    )
    // The feedback sheets are also opened from workout screens and the crash screen.
    expect(
      selectAffectedFlows(['components/feedback/SendFeedbackSheet.tsx'], { available }).flows
    ).toEqual(prAll)
    // Shared/backend helpers must ALWAYS force the full PR suite
    expect(selectAffectedFlows(['lib/firstRunRoutes.ts'], { available }).flows).toEqual(prAll)
    expect(selectAffectedFlows(['lib/executionOrder.ts'], { available }).flows).toEqual(prAll)
    expect(selectAffectedFlows(['lib/sessionTiming.ts'], { available }).flows).toEqual(prAll)
    expect(selectAffectedFlows(['lib/weeksOnPlan.ts'], { available }).flows).toEqual(prAll)
    expect(selectAffectedFlows(['hooks/useFirstRunDraft.ts'], { available }).flows).toEqual(prAll)
    expect(selectAffectedFlows(['components/SignOutButton.tsx'], { available }).flows).toEqual(
      prAll
    )
    // Any file in runtimeFiles forces the full PR suite even if it matches a narrow path
    expect(
      selectAffectedFlows(['lib/sportFields.ts'], {
        available,
        runtimeFiles: ['lib/sportFields.ts'],
      }).flows
    ).toEqual(prAll)
    expect(selectAffectedFlows(['convex/workoutCalendar.ts'], { available }).flows).toEqual(prAll)
    expect(selectAffectedFlows(['app/_layout.tsx'], { available }).flows).toEqual(prAll)
    expect(selectAffectedFlows(null, { available }).flows).toEqual(prAll)
    expect(selectAffectedFlows(['README.md'], { available, eventName: 'push' }).flows).toEqual(
      available
    )
  })

  it('merges shard results from disk and renders a skipped summary cleanly', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-shards-'))
    try {
      fs.mkdirSync(path.join(dir, 'e2e-results-shard-1'), { recursive: true })
      fs.mkdirSync(path.join(dir, 'e2e-results-shard-2'), { recursive: true })
      fs.writeFileSync(
        path.join(dir, 'e2e-results-shard-1/web-results.json'),
        JSON.stringify({ flows: [{ flow: 'first-run', status: 'passed', seconds: 120 }] })
      )
      fs.writeFileSync(
        path.join(dir, 'e2e-results-shard-2/web-results.json'),
        JSON.stringify({ flows: [{ flow: 'sign-in', status: 'passed', seconds: 45 }] })
      )
      const merged = loadMergedResults({ file: path.join(dir, 'missing.json'), resultsDir: dir })
      expect(merged.map((f) => f.flow).sort()).toEqual(['first-run', 'sign-in'])
      const skipped = renderSummary({
        flows: ['sign-in'],
        results: [],
        artifacts: {},
        runUrl: '',
        skippedReason: 'docs only',
      })
      expect(skipped).toContain('Skipped on this PR: docs only')
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('E2E workflow runtimes', () => {
  const nightly = parse(
    fs.readFileSync(path.join(root, '.github/workflows/nightly-e2e.yml'), 'utf8')
  )
  const android = parse(
    fs.readFileSync(path.join(root, '.github/workflows/android-e2e.yml'), 'utf8')
  )
  const webJobs = [
    ['web-e2e-run e2e-build', buildJob],
    ['web-e2e-run e2e-shard', shardJob],
    ['nightly web-e2e', nightly.jobs['web-e2e']],
  ]
  const metroKey =
    "metro-${{ runner.os }}-${{ hashFiles('bun.lock', 'babel.config.js', 'babel/**', 'metro.config.js', 'tamagui.config.ts', 'app.json', 'app.config.*') }}-${{ github.sha }}"

  it('runs web flows under Playwright, with no Java or Maestro install', () => {
    for (const [name, current] of webJobs) {
      const steps = current.steps || []
      const leftovers = steps
        .filter(
          (step) =>
            String(step.uses || '').startsWith('actions/setup-java@') ||
            /maestro/i.test(`${step.name || ''} ${step.run || ''}`)
        )
        .map((step) => step.name || step.uses)
      expect({ name, leftovers }).toEqual({ name, leftovers: [] })
      expect(JSON.stringify(current.env || {})).not.toContain('VERIFY_ENGINE')
    }
  })

  it('keeps Maestro, pinned and cached, for the native Android flows', () => {
    const steps = android.jobs[Object.keys(android.jobs)[0]].steps
    const install = steps.find((step) => step.name === 'Install Maestro')
    expect(install.run).toBe('bash scripts/ci/install-maestro.sh')
    expect(steps.some((step) => step.name === 'Cache Maestro')).toBe(true)
  })

  it('uses the Node 24 majors of the GitHub actions', () => {
    const allowed = {
      'actions/checkout': 'v7',
      'actions/cache': 'v6',
      'actions/setup-node': 'v7',
      'actions/upload-artifact': 'v7',
      'actions/download-artifact': 'v8',
    }
    const stale = [...Object.values(runWorkflow.jobs), ...Object.values(nightly.jobs)]
      .flatMap((current) => current.steps || [])
      .map((step) => String(step.uses || ''))
      .filter((uses) => {
        const [action, version] = uses.split('@')
        return allowed[action] !== undefined && allowed[action] !== version
      })
    expect(stale).toEqual([])
    for (const current of [...Object.values(runWorkflow.jobs), ...Object.values(nightly.jobs)]) {
      for (const step of current.steps || []) {
        if (String(step.uses || '').startsWith('actions/setup-node@')) {
          expect(step.with['node-version']).toBe(22)
        }
      }
    }
  })

  it('restores the Metro cache before exporting and keeps it through the export', () => {
    for (const [name, current, exportRun] of [
      ['e2e-build', buildJob, 'node scripts/verify/run.mjs export'],
      ['nightly web-e2e', nightly.jobs['web-e2e'], 'node scripts/verify/run.mjs all'],
    ]) {
      const steps = current.steps
      const cacheIndex = steps.findIndex((step) => step.name === 'Cache Metro transforms')
      const exportIndex = steps.findIndex((step) => step.run === exportRun)
      expect({ name, cacheIndex: cacheIndex > -1, before: cacheIndex < exportIndex }).toEqual({
        name,
        cacheIndex: true,
        before: true,
      })
      expect(steps[cacheIndex].uses).toBe('actions/cache@v6')
      expect(steps[cacheIndex].with.path).toBe('/tmp/metro-cache')
      expect(steps[cacheIndex].with.key).toBe(metroKey)
      const keep = { ...current.env, ...steps[exportIndex].env }
      expect(keep.VERIFY_EXPORT_CACHE).toBe('1')
    }
  })

  it('pins a Maestro version and checksum in the installer', () => {
    const script = fs.readFileSync(path.join(root, 'scripts/ci/install-maestro.sh'), 'utf8')
    expect(script).toMatch(/^MAESTRO_VERSION="\d+\.\d+\.\d+"$/m)
    expect(script).toMatch(/^MAESTRO_SHA256="[0-9a-f]{64}"$/m)
    expect(script).toMatch(/--retry-all-errors/)
  })
})
