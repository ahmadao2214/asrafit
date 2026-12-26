// Where web flows live, where their evidence goes, and what CI calls each artifact.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const artifactsDir = path.join(root, 'e2e-artifacts')
export const webFlowsDir = path.join(root, '.maestro/web')
export const resultsFile = path.join(artifactsDir, 'web-results.json')
export const personaFile = path.join(artifactsDir, 'persona-latest.json')
// Personas whose account delete or password scrub still has to be retried.
// Separate from persona-latest.json, which the next create overwrites.
export const pendingFile = path.join(artifactsDir, 'persona-pending.json')

export function expectedAssistantAccess(value) {
  if (value === undefined || value === 'enabled') return 'enabled'
  if (value === 'closed') return value
  throw new Error('VERIFY_ASSISTANT_ACCESS must be closed or enabled')
}

// Every *.yaml directly under .maestro/web is one web flow. Journey steps
// live in .maestro/journeys, and shared subflows live in .maestro/subflows.
export function listWebFlows(dir = webFlowsDir) {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.yaml'))
    .map((entry) => entry.name.replace(/\.yaml$/, ''))
    .sort()
}

// Flows too slow for the per-PR web job (AGENTS.md: when the per-PR suite
// goes over 10 minutes, the slowest flows move to nightly). Pull request runs
// leave them out. The nightly run and local runs keep them, and so do main
// pushes, except one that repeats its pull request (scripts/ci/main-repeat.mjs).
export const nightlyOnlyFlows = ['workout-loop']

// The flows a run with no named flows covers. `set` is "pr" on pull request
// runs (VERIFY_FLOW_SET in checks.yml) and anything else for every flow.
export function defaultFlows(available, set) {
  return set === 'pr' ? available.filter((flow) => !nightlyOnlyFlows.includes(flow)) : available
}

export function webFlowFile(flow) {
  return path.join('.maestro/web', `${flow}.yaml`)
}

export function evidenceDirFor(flow, platform = 'web') {
  return path.join(artifactsDir, flow, platform)
}

export function artifactName(flow, platform = 'web') {
  return `e2e-${platform}-${flow}`
}

// The First Run makes its own account through the UI, at the end of the
// intake. History signs in as a persona with completed GPP sessions.
// Profile experience signs in as the same one: its finished workout must stay
// done after the level changes. Profile position does too, for the category.
// Reassessment signs in at the end of a GPP block with the check-in pending.
// Repeated week signs in at week 3 of a 5-week GPP block with weeks 1-2 done
// except one week-2 workout, which week 3 repeats.
// Equipment uses the Moderate Football assignment with a fixture-only swap.
// Every other flow signs in as an onboarded persona created before Maestro
// runs.
const flowPersonaModes = {
  'first-run': 'first-run',
  history: 'with-history',
  'profile-experience': 'with-history',
  'profile-position': 'with-history',
  reassessment: 'phase-end',
  'repeated-week': 'repeated-week',
  'workout-edit': 'equipment',
  'workout-equipment': 'equipment',
  // #352: an account with no program yet, signed in on the First Run opener.
  'signed-in-no-plan': 'new',
}

// Estimated run times (seconds) per flow under the Playwright runner on
// GitHub Ubuntu runners, persona create and delete included, used to balance
// parallel E2E shards via greedy LPT bin packing. Maestro's JVM start and
// settle waits are gone, so these are about 60% of the Maestro medians; replace
// them with the medians from web-results.json once a week of runs is in.
export const FLOW_DURATION_SECONDS = {
  'workout-loop': 105,
  feedback: 75,
  'first-run': 75,
  'app-tour': 48,
  'workout-log-finish': 60,
  'workout-exit-resume': 42,
  'workout-edit': 90,
  'workout-equipment': 48,
  'workout-own-weights': 50,
  'today-program': 40,
  reassessment: 36,
  'app-settings': 75,
  'settings-legal': 60,
  'settings-telemetry': 33,
  'whats-new': 30,
  profile: 30,
  'training-days': 40,
  'home-weights': 45,
  'profile-experience': 30,
  'profile-position': 30,
  'sign-in': 28,
  'signed-in-no-plan': 25,
  'screen-error': 28,
  history: 24,
  'repeated-week': 100,
}

export const DEFAULT_FLOW_SECONDS = 36

// Pure: distribute flows across up to `maxShards` shards so the longest shard
// finishes as quickly as possible (longest-processing-time-first).
export function balanceShards(flows, maxShards = 4, durations = FLOW_DURATION_SECONDS) {
  const unique = [...new Set(flows || [])]
  if (!unique.length) return []
  const count = Math.max(1, Math.min(maxShards, unique.length))
  const shards = Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    flows: [],
    estimatedSeconds: 0,
  }))
  const sorted = [...unique].sort((a, b) => {
    const diff = (durations[b] ?? DEFAULT_FLOW_SECONDS) - (durations[a] ?? DEFAULT_FLOW_SECONDS)
    return diff !== 0 ? diff : a.localeCompare(b)
  })
  for (const flow of sorted) {
    shards.sort((a, b) => a.estimatedSeconds - b.estimatedSeconds || a.id - b.id)
    shards[0].flows.push(flow)
    shards[0].estimatedSeconds += durations[flow] ?? DEFAULT_FLOW_SECONDS
  }
  for (const shard of shards) shard.flows.sort()
  return shards.sort((a, b) => a.id - b.id)
}

// Files that cannot affect the rendered web app or E2E flows.
const IGNORED_E2E_PATTERNS = [
  /\.md$/i,
  /^docs\//,
  /^tasks\//,
  /^research\//,
  /^\.claude\//,
  /^\.cursor\//,
  /^\.agents\//,
  /^\.eas\//,
  /^scripts\/sim\//,
  /^scripts\/codemods\//,
  /^scripts\/lottie\//,
  /^jest\//,
  /^jest\.config\.js$/,
  /^biome\.json$/,
  /^\.gitignore$/,
  /(^|\/)__tests__\//,
  /\.(test|spec)\.[cm]?[jt]sx?$/,
]

// Files strictly scoped to specific journeys (never shared across other routes
// or Convex backend modules). Any non-ignored file that is in `runtimeFiles` or
// does NOT match one of these narrow rules forces the full PR flow set.
const EXECUTE_FLOWS = [
  'workout-edit',
  'workout-equipment',
  'workout-exit-resume',
  'workout-log-finish',
  'workout-own-weights',
]
const PROFILE_FLOWS = [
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
]

const ROUTE_FLOW_RULES = [
  {
    match: /^components\/tour\//,
    flows: ['app-tour', 'first-run'],
  },
  {
    // A journey's own files run that journey: .maestro/web/<flow>.yaml and
    // .maestro/journeys/<flow>.yaml.
    match: /^\.maestro\/(web|journeys)\/[\w-]+\.yaml$/,
    flows: (file) => [path.basename(file, '.yaml')],
  },
  {
    // The opener's secondary action depends on whether the athlete is signed in.
    match: /^app\/\(first-run\)\/index\.tsx$/,
    flows: ['signed-in-no-plan'],
  },
  {
    match:
      /^(app\/\(first-run\)\/|components\/first-run\/|lib\/sportFields\.ts$|assets\/lottie\/sports\/)/,
    flows: ['first-run'],
  },
  {
    match: /^(app\/\(reassessment\)\/|components\/reassessment\/)/,
    flows: ['reassessment'],
  },
  {
    match:
      /^(app\/\(athlete\)\/history\.tsx$|components\/screens\/record\/(History\w*|ChooseLiftsSheet)\.tsx$)/,
    flows: ['app-tour', 'history'],
  },
  {
    // Program's month schedule is the calendar; History draws the same marks and rows.
    match: /^components\/(calendar\/|screens\/record\/SessionRow\.tsx$)/,
    flows: ['app-tour', 'history', 'today-program'],
  },
  {
    // History opens a finished session's review (/workout/review/[id]).
    match: /^app\/\(athlete\)\/workout\/review\//,
    flows: ['history'],
  },
  {
    match: /^(app\/\(athlete\)\/settings\.tsx$|components\/settings\/)/,
    // Replay app tour starts here, and Sign out ends the sign-in journey.
    flows: [
      'app-settings',
      'app-tour',
      'home-weights',
      'settings-telemetry',
      'settings-legal',
      'sign-in',
      'whats-new',
    ],
  },
  {
    match:
      /^(app\/\(athlete\)\/whats-new\.tsx|components\/screens\/record\/WhatsNewScreen\.tsx|hooks\/useHasNewChanges\.ts|lib\/whatsNew(Storage(\.web)?)?\.ts)$/,
    flows: ['whats-new'],
  },
  {
    // Profile hosts the maxes, the training answers and the App settings row.
    match: /^(app\/\(athlete\)\/profile\.tsx$|components\/screens\/record\/ProfileScreen\.tsx$)/,
    flows: PROFILE_FLOWS,
  },
  {
    match: /^components\/screens\/record\/MaxSheet\.tsx$/,
    flows: ['profile'],
  },
  {
    // The rack of dumbbells and kettlebells, in Profile and in a workout's place sheet.
    match: /^(components\/equipment\/|lib\/homeRack\.ts$|assets\/images\/equipment\/weights)/,
    flows: ['home-weights', 'workout-own-weights'],
  },
  {
    match:
      /^(components\/screens\/record\/TrainingDaysSheet\.tsx|hooks\/useTrainingDays\.ts|lib\/trainingDaysSheet\.ts)$/,
    flows: ['training-days'],
  },
  {
    match: /^components\/screens\/record\/ExperienceSheet\.tsx$/,
    flows: ['profile-experience'],
  },
  {
    match: /^(components\/screens\/record\/PositionSheet\.tsx|lib\/positionChange\.ts)$/,
    flows: ['profile-position'],
  },
  {
    // The drawn field: the First Run's own step, and Profile's sheet.
    match: /^(components\/position\/|lib\/positionFields\.ts$)/,
    flows: ['first-run', 'profile-position'],
  },
  {
    // The workout screen and Execute: the journeys that start, log, leave and
    // finish a workout. workout-loop is nightly only.
    match:
      /^(app\/\(athlete\)\/workout\/(\[id\]\.tsx$|execute\/)|components\/screens\/training\/(Execute(Screen|View|QueueScreen|PauseScreen)|SetEditScreen|FinishScreen|Workout(Screen|Editor|Row|TimeClock)|MovableRows|ExercisePicker|PlaceSheet)\.tsx$|components\/finish\/|lib\/finish\/)/,
    flows: EXECUTE_FLOWS,
  },
  {
    match: /^app\/\(auth\)\//,
    flows: ['sign-in', 'signed-in-no-plan'],
  },
]

function ruleFlows(rule, file) {
  return typeof rule.flows === 'function' ? rule.flows(file) : rule.flows
}

// Pure: choose which web flows a run must execute.
// - main / manual runs always execute every available flow.
// - pull requests skip E2E for docs/test-only diffs, run only the affected
//   flows for strictly journey-isolated screen/journey diffs, and fall back to
//   the full PR flow set whenever any backend runtime, shared, config, or
//   unknown file changed or the diff is unavailable.
export function selectAffectedFlows(
  changedFiles,
  { available = listWebFlows(), eventName = 'pull_request', runtimeFiles = [] } = {}
) {
  if (eventName !== 'pull_request') {
    return { flows: [...available], reason: `full suite (${eventName || 'local'})` }
  }
  const prFlows = defaultFlows(available, 'pr')
  if (!Array.isArray(changedFiles)) {
    return { flows: prFlows, reason: 'full PR suite (diff unavailable)' }
  }
  const runtimeSet = new Set(runtimeFiles)
  const relevant = changedFiles.filter(
    (file) => !IGNORED_E2E_PATTERNS.some((pattern) => pattern.test(file))
  )
  if (relevant.length === 0) {
    return { flows: [], reason: 'skipped (docs/tests/tooling only)' }
  }
  const selected = new Set()
  for (const file of relevant) {
    if (runtimeSet.has(file)) {
      return { flows: prFlows, reason: `full PR suite (backend runtime change: ${file})` }
    }
    const matched = ROUTE_FLOW_RULES.filter((rule) => rule.match.test(file))
    if (matched.length === 0) {
      return { flows: prFlows, reason: `full PR suite (shared change: ${file})` }
    }
    for (const rule of matched) {
      for (const flow of ruleFlows(rule, file)) {
        if (available.includes(flow)) selected.add(flow)
      }
    }
  }
  const flows = [...selected].sort()
  return {
    flows,
    reason: flows.length
      ? `affected flows (${flows.join(', ')})`
      : 'skipped (no matching web flow)',
  }
}

export function personaMode(flow) {
  return flowPersonaModes[flow] || 'onboarded'
}
