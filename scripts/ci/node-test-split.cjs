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
// its first test. Rough is fine: add a file that makes one process much slower
// than the others.
const SLOW_BUN_FILES = {
  'lib/__tests__/payoffSequence.test.ts': 32,
  'lib/__tests__/payoffSequenceTimeline.test.ts': 21,
  'lib/__tests__/payoffSequenceMarks.test.ts': 20,
  'lib/__tests__/exerciseFigurePonytailGate.test.ts': 12,
  'convex/__tests__/trainingDaysChange.test.ts': 12,
  'lib/__tests__/exerciseFigureMachines.test.ts': 26,
  'lib/__tests__/payoffSequenceTaps.test.ts': 16,
  'lib/__tests__/payoffSequenceGlow.test.ts': 12,
  'lib/__tests__/brokenKit.test.ts': 9,
  'convex/__tests__/unloadedSets.test.ts': 6,
  'convex/__tests__/trainingDaysRecord.test.ts': 5,
  'lib/__tests__/exerciseFigurePonytail.test.ts': 5,
  'scripts/codemods/vitest-to-jest.test.mjs': 5,
  'lib/__tests__/exerciseFigureFemale.test.ts': 4,
  'convex/__tests__/e2e.test.ts': 3,
}

module.exports = { NODE_TEST_ROOTS, JEST_RN_ROOTS, JEST_NODE_FILES, SLOW_BUN_FILES }
