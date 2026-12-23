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

module.exports = { NODE_TEST_ROOTS, JEST_RN_ROOTS, JEST_NODE_FILES }
