// Which runner owns each pure-Node test file. Shared by jest.config.js (CJS)
// and scripts/ci/run-bun-tests.mjs (ESM), so the two always split the Node
// tests the same way: Jest's `node` project runs JEST_NODE_FILES, `bun test`
// runs every other file under NODE_TEST_ROOTS.

// Every Node test file, whichever runner owns it: a directory and the file
// suffixes under it. Keep in step with the AGENTS.md testing table.
const NODE_TEST_ROOTS = [
  { dir: 'convex/__tests__', suffixes: ['.test.ts'] },
  { dir: 'lib/__tests__', suffixes: ['.test.ts'] },
  { dir: 'hooks/__tests__', suffixes: ['.test.ts'] },
  { dir: 'scripts', suffixes: ['.test.mjs'] },
  { dir: 'landing', suffixes: ['.test.mjs'] },
  { dir: 'babel/__tests__', suffixes: ['.test.mjs'] },
]

// React Native component/screen test roots executed by Jest's `react-native` project.
const JEST_RN_ROOTS = [
  { dir: 'app', suffixes: ['.test.ts', '.test.tsx'] },
  { dir: 'components', suffixes: ['.test.ts', '.test.tsx'] },
]

// Document why each suite needs the Node runtime or a parallel Jest shard.
const JEST_NODE_FILES = [
  // Real Chromium startup and its flows take too much of the Bun run's time budget.
  'scripts/verify/pw-runner.test.mjs',
  // Runs PostHog's recorder in real Chromium.
  'lib/__tests__/webReplayPrivacy.test.ts',
  // The shipped landing demo also runs in real Chromium.
  'landing/workout.test.mjs',
  // @jest-environment jsdom
  'landing/app.test.mjs',
  'landing/contact.test.mjs',
  // Bun 1.3.5 crashes or fails hoisting jest.mock('react-native' | 'expo-*')
  'hooks/__tests__/useEmailCodeSignIn.test.ts',
  'lib/__tests__/oauthRedirect.test.ts',
  'lib/__tests__/sentry.test.ts',
  'lib/__tests__/storeReview.test.ts',
  // jest.advanceTimersByTimeAsync
  'lib/__tests__/waitFor.test.ts',
]

// Seconds the slowest `bun test` files take in CI, so that they don't land in
// one process together: the times in its log, plus what a file works out before
// its first test (the middle of ten runs on 2026-12-25). Rough is fine: add a file
// that makes one process much slower than the others. A process's own total is on
// its "Ran" line; exerciseFigureMachines works for 11 seconds before its first test.
const SLOW_BUN_FILES = {
  'lib/__tests__/exerciseFigureMachines.test.ts': 25,
  'lib/__tests__/historyToys.test.ts': 22,
  'lib/__tests__/payoffSequence.test.ts': 21,
  'lib/__tests__/payoffSequenceTimeline.test.ts': 14,
  'lib/__tests__/payoffSequenceTaps.test.ts': 13,
  'lib/__tests__/payoffSequenceMarks.test.ts': 12,
  'convex/__tests__/homeWeights.test.ts': 11,
  'lib/__tests__/exerciseFigureCables.test.ts': 11,
  'lib/__tests__/payoffSequenceGlow.test.ts': 10,
  'lib/__tests__/workoutScreenState.test.ts': 10,
  'lib/__tests__/liveMoves.test.ts': 9,
  'lib/__tests__/exerciseFigurePonytail.test.ts': 8,
  'convex/__tests__/trainingDaysChange.test.ts': 6,
  'convex/__tests__/unloadedSets.test.ts': 6,
  'lib/__tests__/exerciseFigurePonytailGate.test.ts': 6,
  'lib/__tests__/brokenKit.test.ts': 5,
  'lib/__tests__/streakToy.test.ts': 5,
  'convex/__tests__/threeDayBalance.test.ts': 4,
  'convex/__tests__/trainingDaysRecord.test.ts': 4,
  'scripts/ci/ci.test.mjs': 4,
  'scripts/codemods/vitest-to-jest.test.mjs': 4,
  'convex/__tests__/homeSwapsSweep.test.ts': 3,
  'convex/__tests__/ladder.test.ts': 3,
  'convex/__tests__/ladderRule.test.ts': 3,
  'convex/__tests__/phaseWeights.test.ts': 3,
  'convex/__tests__/weeklySets.test.ts': 3,
  'lib/__tests__/drawingWorklets.test.ts': 3,
  'lib/__tests__/exerciseFigureSled.test.ts': 3,
  'lib/__tests__/streakPicture.test.ts': 3,
  'convex/__tests__/changeExperience.test.ts': 2,
  'convex/__tests__/changePosition.test.ts': 2,
  'convex/__tests__/e2e.test.ts': 2,
  'convex/__tests__/gearFit.test.ts': 2,
  'convex/__tests__/identityTransition.test.ts': 2,
  'convex/__tests__/planRefresh.test.ts': 2,
  'lib/__tests__/exerciseFigureEffort.test.ts': 2,
  'lib/__tests__/exerciseFigureFemale.test.ts': 2,
  'lib/__tests__/exerciseFigureMotion.test.ts': 2,
  'lib/__tests__/savesInLine.test.ts': 2,
  'lib/__tests__/timeWheel.test.ts': 2,
  'lib/__tests__/webKeyActivation.test.ts': 2,
  'scripts/ci/guidance-checks.test.mjs': 2,
  'scripts/ci/main-repeat.test.mjs': 2,
  'lib/__tests__/oneTrip.test.ts': 1,
}

// The same for Jest: seconds its slowest files take in CI (the middle of ten runs
// on 2026-12-24). jest/timedSequencer.mjs deals the files out by these, so no one
// shard gets most of the slow ones.
const SLOW_JEST_FILES = {
  'components/finish/__tests__/FinishPicture.test.tsx': 48,
  'landing/workout.test.mjs': 32,
  'app/__tests__/first-run-account-change.test.tsx': 28,
  'app/__tests__/first-run-save.test.tsx': 22,
  'app/__tests__/first-run-edit.test.tsx': 20,
  'components/screens/training/__tests__/FinishScreen.test.tsx': 18,
  'app/__tests__/workout.test.tsx': 18,
  'components/tour/__tests__/AppTour.test.tsx': 17,
  'components/settings/__tests__/TrainingEquipmentSheet.test.tsx': 17,
  'app/__tests__/profile-position.test.tsx': 14,
  'app/__tests__/athlete-screen-error.test.tsx': 14,
  'components/screens/record/__tests__/HistoryLiftScreen.test.tsx': 13,
  'app/__tests__/program-route.test.tsx': 12,
  'app/__tests__/workout-queue-reorder.test.tsx': 11,
  'scripts/verify/pw-runner.test.mjs': 10,
  'components/streak/__tests__/StreakPicture.test.tsx': 10,
  'app/__tests__/history-sessions.test.tsx': 10,
  'components/screens/training/__tests__/TodayStreak.test.tsx': 9,
  'app/__tests__/profile-training-days.test.tsx': 9,
  'components/feedback/__tests__/FeedbackSheetKeyboard.test.tsx': 9,
  'components/screens/record/__tests__/HistoryTape.test.tsx': 9,
  'components/screens/onboarding/__tests__/EquipmentArt.test.tsx': 9,
  'components/feedback/__tests__/FeedbackProvider.test.tsx': 8,
  'app/__tests__/settings-telemetry.test.tsx': 8,
  'app/__tests__/settings-assistant.test.tsx': 8,
  'components/screens/training/__tests__/TodayProgram.test.tsx': 8,
  'app/__tests__/workout-execution-order.test.tsx': 7,
  'components/calendar/__tests__/MonthCalendar.test.tsx': 7,
  'components/position/__tests__/PositionPicker.test.tsx': 7,
  'components/failed/__tests__/FailedScreen.test.tsx': 7,
  'components/failed/__tests__/BrokenKit.test.tsx': 7,
  'app/__tests__/first-run-intake.test.tsx': 7,
  'app/__tests__/today-card.test.tsx': 7,
  'app/__tests__/profile-progress.test.tsx': 6,
  'components/screens/onboarding/__tests__/FirstRunIntake.test.tsx': 6,
  'components/feedback/__tests__/FeedbackSheets.test.tsx': 6,
  'app/__tests__/workout-finish.test.tsx': 6,
}

module.exports = {
  NODE_TEST_ROOTS,
  JEST_RN_ROOTS,
  JEST_NODE_FILES,
  SLOW_BUN_FILES,
  SLOW_JEST_FILES,
}
