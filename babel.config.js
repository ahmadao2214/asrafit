module.exports = (api) => {
  const isTest = (process.env.BABEL_ENV || process.env.NODE_ENV) === 'test'
  api.cache.using(() => `${process.env.BABEL_ENV ?? ''}:${process.env.NODE_ENV ?? ''}`)
  return {
    presets: [['babel-preset-expo', { jsxRuntime: 'automatic' }]],
    plugins: [
      // Import each lucide icon from its own file instead of the 1,700-icon barrel (~4.5 MB of bundle).
      './babel/lucide-direct-imports',
      ...(isTest
        ? []
        : [
            [
              '@tamagui/babel-plugin',
              {
                components: ['tamagui'],
                config: './tamagui.config.ts',
                logTimings: true,
                disableExtraction: process.env.NODE_ENV === 'development',
              },
            ],
          ]),

      // NOTE: this is only necessary if you are using reanimated for animations
      'react-native-reanimated/plugin',
    ],
  }
}
