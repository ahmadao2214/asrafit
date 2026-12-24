// Shared with the HTTP handler. These are product surfaces, never URLs, params,
// user input, sheet titles, or navigation history from the device.
export const BUG_SCREENS = {
  today: 'Today',
  program: 'Program',
  program_week: 'Week schedule',
  program_month: 'Month schedule',
  locked_week: 'Locked week',
  history: 'History',
  profile: 'Profile',
  settings: 'App settings',
  training_science: 'Training science',
  whats_new: 'What’s new',
  numbers: 'Understanding your numbers',
  workout_detail: 'Workout details',
  workout_review: 'Completed workout',
  workout_execute: 'Workout in progress',
  workout_finish: 'Session complete',
  warmup: 'Warm-up',
  warmup_preview: 'Warm-up preview',
  exercise: 'Exercise details',
  set_edit: 'Edit set',
  queue: 'Exercise list',
  pause: 'Pause workout',
  discard: 'Discard workout',
  check_in_prompt: 'Check-in reminder',
  check_in: 'Phase check-in',
  maxes: 'Update your maxes',
  results: 'Check-in results',
  edit_max: 'Edit max',
  rating: 'Rate the app',
  feature_request: 'Request a feature',
  health: 'Health disclaimer',
  delete_account: 'Delete account',
  welcome: 'Welcome',
  sport: 'Choose your sport',
  season: 'Season',
  days: 'Training days',
  about: 'About you',
  reveal: 'Your plan',
  save_plan: 'Save your plan',
  save_code: 'Verify your account',
  sign_in: 'Sign in',
  sign_in_code: 'Sign-in code',
  google_callback: 'Finish Google sign-in',
  startup: 'App startup',
  not_found: 'Page not found',
  flow_error: 'Screen error',
  root_error: 'App error',
} as const

export type BugScreen = keyof typeof BUG_SCREENS

export function isBugScreen(value: string): value is BugScreen {
  return Object.prototype.hasOwnProperty.call(BUG_SCREENS, value)
}

export const BUG_CONTROLS = {
  screen: 'Screen button',
  sheet: 'Sheet button',
  dialog: 'Dialog button',
  workout: 'Workout button',
  exercise: 'Exercise button',
  // Sent by app versions from before feedback moved to the flag
  profile: 'Feedback and support',
  error: 'Error screen button',
} as const
export type BugControl = keyof typeof BUG_CONTROLS

const routes = new Map<string, BugScreen>([
  ['', 'startup'],
  ['(athlete)', 'today'],
  ['(athlete)/program', 'program'],
  ['(athlete)/history', 'history'],
  ['(athlete)/profile', 'profile'],
  ['(athlete)/settings', 'settings'],
  ['(athlete)/training-science', 'training_science'],
  ['(athlete)/whats-new', 'whats_new'],
  ['(athlete)/workout/[id]', 'workout_detail'],
  ['(athlete)/workout/review/[id]', 'workout_review'],
  ['(athlete)/workout/execute/[id]', 'workout_execute'],
  ['(auth)/sign-in', 'sign_in'],
  ['(auth)/google-save-callback', 'google_callback'],
  ['(first-run)', 'welcome'],
  ['(first-run)/sport', 'sport'],
  // Position and equipment share a subject: a new one changes what the deployed backend accepts.
  ['(first-run)/position', 'sport'],
  ['(first-run)/season', 'season'],
  ['(first-run)/days', 'days'],
  ['(first-run)/equipment', 'days'],
  ['(first-run)/about', 'about'],
  ['(first-run)/reveal', 'reveal'],
  ['(reassessment)/celebration', 'check_in'],
  ['(reassessment)/maxes', 'maxes'],
  ['(reassessment)/results', 'results'],
  ['+not-found', 'not_found'],
])

export function bugScreenForSegments(segments: readonly string[]): BugScreen {
  const parts = segments.at(-1) === 'index' ? segments.slice(0, -1) : segments
  return routes.get(parts.join('/')) ?? 'not_found'
}
