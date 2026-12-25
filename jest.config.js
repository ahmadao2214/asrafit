// One Jest run, two projects:
// - node: the Chromium integration suite and tests that need Jest (jsdom,
//   mock hoisting, async fake timers). Every other Node test
//   (Convex functions, lib/, hooks/, scripts/, babel/) runs on `bun test` via
//   scripts/ci/run-bun-tests.mjs; scripts/ci/node-test-split.cjs owns the split.
// - react-native: components and screens, on the jest-expo preset (RN renderer,
//   native module mocks, Babel via babel-preset-expo).
const { transform } = require('jest-expo/jest-preset')
const { JEST_NODE_FILES } = require('./scripts/ci/node-test-split.cjs')
const JS_FILES = '\\.[jt]sx?$'
const [babelJest, options] = transform[JS_FILES]

// Agent/editor worktrees live under .claude/worktrees and contain a full copy
// of the repo (including package.json); without this Jest runs every test twice
// and reports haste module collisions.
const modulePathIgnorePatterns = ['<rootDir>/.claude/']

const moduleNameMapper = {
  // Map convex/_generated paths to the actual files
  '^convex/_generated/(.*)$': '<rootDir>/convex/_generated/$1',
  // babel/lucide-direct-imports.js imports each icon's own file, which the package's "exports"
  // doesn't list; point Jest at the file directly.
  '^@tamagui/lucide-icons/dist/esm/icons/(.*)$':
    '<rootDir>/node_modules/@tamagui/lucide-icons/dist/esm/icons/$1',
}

module.exports = {
  testSequencer: '<rootDir>/jest/timedSequencer.mjs',
  projects: [
    {
      displayName: 'node',
      testEnvironment: 'node',
      testMatch: JEST_NODE_FILES.map((file) => `<rootDir>/${file}`),
      moduleFileExtensions: ['ts', 'tsx', 'js', 'mjs', 'cjs', 'json'],
      // Its own Babel setup, not babel.config.js: babel-preset-expo rewrites
      // process.env for the app bundle, which breaks the Node scripts. Node 22
      // runs modern syntax as is, so this only strips types and turns ESM
      // (including import() and import.meta) into CommonJS.
      transform: {
        '\\.(m?js|tsx?)$': [
          'babel-jest',
          {
            configFile: false,
            babelrc: false,
            presets: ['@babel/preset-typescript'],
            plugins: [
              require.resolve('./jest/importMetaPlugin'),
              '@babel/plugin-transform-dynamic-import',
              '@babel/plugin-transform-modules-commonjs',
            ],
          },
        ],
      },
      // convex-test ships ESM only.
      transformIgnorePatterns: ['/node_modules/(?!convex-test/)'],
      moduleNameMapper,
      modulePathIgnorePatterns,
    },
    {
      displayName: 'react-native',
      preset: 'jest-expo',
      // jest-expo names no engine, so Babel rewrote `const [x, y]` and more for engines older than
      // Node, which took almost half the time of the slowest test. The phone app is built for Hermes.
      transform: {
        [JS_FILES]: [babelJest, { ...options, caller: { ...options.caller, engine: 'hermes' } }],
      },
      testMatch: [
        '<rootDir>/app/**/__tests__/**/*.test.{ts,tsx}',
        '<rootDir>/components/**/__tests__/**/*.test.{ts,tsx}',
      ],
      moduleNameMapper: {
        ...moduleNameMapper,
        '^react-native/react-private-interface$':
          '<rootDir>/node_modules/react-native/src/react-private-interface.js',
        '^react-native/setup-env$':
          '<rootDir>/node_modules/@react-native/jest-preset/jest/mocks/InitializeCore.js',
        // Skia's native binaries don't load in Node; boards render a plain View
        '^@shopify/react-native-skia$': '<rootDir>/jest/skiaMock.tsx',
        // Nor does Reanimated's runtime, and every button reaches it for the line that says it is waiting
        '^react-native-reanimated/mock$': '<rootDir>/jest/reanimatedPackageMock.js',
        '^react-native-reanimated$': '<rootDir>/jest/reanimatedMock.tsx',
        '^react-native-worklets$': '<rootDir>/jest/workletsMock.ts',
        // With worklets there, Gesture Handler sets up a native runtime as it loads
        '^\\./installUIRuntimeBindings$': '<rootDir>/jest/noRuntimeBindings.ts',
      },
      // standard-navigation is ESM inside expo-router, which a waiting button reaches to know
      // whether its screen is focused.
      transformIgnorePatterns: [
        'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|@sentry/.*|native-base|react-native-svg|standard-navigation|tamagui|@tamagui/.*)',
      ],
      testPathIgnorePatterns: ['/node_modules/'],
      modulePathIgnorePatterns,
    },
  ],
}
