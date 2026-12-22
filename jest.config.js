// One Jest run, three projects:
// - node: the Chromium integration suite and tests that need Jest (jsdom,
//   mock hoisting, async fake timers). Every other Node test
//   (Convex functions, lib/, hooks/, scripts/, babel/) runs on `bun test` via
//   scripts/ci/run-bun-tests.mjs; scripts/ci/node-test-split.cjs owns the split.
// - react-native: components and screens, on the jest-expo preset (RN renderer,
//   native module mocks, Babel via babel-preset-expo).
// - browser: *.browser.test.tsx, the same components on React Native Web in jsdom, for
//   what only its real events show (a keydown, then the keyup it presses on).
const { JEST_NODE_FILES } = require('./scripts/ci/node-test-split.cjs')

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

// The packages Expo and React Native ship untranspiled are the ones to transform.
const TRANSFORM_IGNORE = [
  'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|@sentry/.*|native-base|react-native-svg|tamagui|@tamagui/.*)',
]
const BROWSER_TEST = '\\.browser\\.test\\.tsx$'

module.exports = {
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
      },
      transformIgnorePatterns: TRANSFORM_IGNORE,
      testPathIgnorePatterns: ['/node_modules/', BROWSER_TEST],
      modulePathIgnorePatterns,
    },
    {
      preset: 'jest-expo/web',
      displayName: 'browser',
      // babel.config.js without Tamagui's compiler, which writes native code here.
      transform: {
        '\\.[jt]sx?$': [
          'babel-jest',
          {
            configFile: false,
            babelrc: false,
            caller: { name: 'metro', bundler: 'jest', platform: 'web' },
            presets: [['babel-preset-expo', { jsxRuntime: 'automatic' }]],
            plugins: ['./babel/lucide-direct-imports', 'react-native-reanimated/plugin'],
          },
        ],
      },
      setupFiles: ['<rootDir>/jest/browserSetup.ts'],
      testMatch: ['<rootDir>/components/**/__tests__/**/*.browser.test.tsx'],
      moduleNameMapper: {
        // The preset has this alias too, but behind one that sends it to native.
        '^react-native$': 'react-native-web',
        '^@tamagui/lucide-icons/dist/esm/icons/(.*)$':
          '<rootDir>/node_modules/@tamagui/lucide-icons/dist/cjs/icons/$1.cjs',
        '^@react-native/assets-registry/registry$':
          '<rootDir>/node_modules/react-native-web/dist/cjs/modules/AssetRegistry',
        '^@shopify/react-native-skia$': '<rootDir>/jest/skiaMock.tsx',
      },
      transformIgnorePatterns: TRANSFORM_IGNORE,
      modulePathIgnorePatterns,
    },
  ],
}
