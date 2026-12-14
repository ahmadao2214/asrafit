import type { StorybookConfig } from '@storybook/react-native-web-vite'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mergeConfig } from 'vite'

const require = createRequire(import.meta.url)
const mocks = join(dirname(fileURLToPath(import.meta.url)), '../stories/workbench/mocks')
const rnwRoot = dirname(require.resolve('react-native-web/package.json'))

// Web Storybook for the app's Tamagui screens, through react-native-web.
// The app's babel.config.js and metro.config.js are not used here: Vite bundles
// with vite-plugin-rnw, and Tamagui runs without its compiler (runtime styles).
const config: StorybookConfig = {
  stories: ['../stories/workbench/**/*.stories.@(ts|tsx)'],
  // The Design panel shows each story's Figma frame (parameters.design).
  addons: ['@storybook/addon-designs'],
  framework: {
    name: '@storybook/react-native-web-vite',
    options: {
      pluginReactOptions: {
        babel: {
          // Reanimated 4 moved its Babel plugin into react-native-worklets.
          plugins: ['react-native-worklets/plugin'],
        },
      },
    },
  },
  core: { disableTelemetry: true },
  viteFinal: (viteConfig) =>
    mergeConfig(viteConfig, {
      resolve: {
        alias: {
          // React Native 0.88 no longer ships @react-native/assets-registry, which
          // react-native-svg's web build imports; react-native-web has the same registry.
          '@react-native/assets-registry/registry': join(rnwRoot, 'dist/modules/AssetRegistry'),
          // Stories never reach Convex. sb.mock can't automock this module (`export *`).
          'convex/react': join(mocks, 'convex-react.ts'),
          // Its CommonJS build defeats the automocker; stories get a spy module instead.
          'expo-router': join(mocks, 'expo-router.ts'),
        },
      },
      define: {
        'process.env.TAMAGUI_TARGET': JSON.stringify('web'),
        // Expo modules read process.env.EXPO_PUBLIC_*; no story talks to a backend.
        'process.env.EXPO_PUBLIC_CONVEX_URL': JSON.stringify(''),
      },
      optimizeDeps: {
        esbuildOptions: {
          plugins: [
            {
              // vite-plugin-rnw enables rollup's shimMissingExports in build mode, but
              // Vite's dev pre-bundler (esbuild) has no equivalent and chokes on these
              // two type-only / native-only files.
              name: 'storybook-rnw-dev-shims',
              setup(build) {
                build.onLoad(
                  { filter: /expo-modules-core[\\/]build[\\/]ts-declarations[\\/]global\.js$/ },
                  () => ({ contents: '', loader: 'js' })
                )
                build.onLoad(
                  {
                    filter:
                      /react-native-svg[\\/]lib[\\/]module[\\/]fabric[\\/]NativeSvgSoundModule\.js$/,
                  },
                  () => ({ contents: 'export default null;', loader: 'js' })
                )
              },
            },
          ],
        },
      },
    }),
}

export default config
