import React from 'react'
import type { Preview } from '@storybook/react-native-web-vite'
import { setWasmUrl } from '@lottiefiles/dotlottie-react'
import dotLottieWasm from '@lottiefiles/dotlottie-web/dist/dotlottie-player.wasm?url'
import { sb } from 'storybook/test'
import { loadFonts } from '../stories/workbench/frame/fonts'
import {
  DEFAULT_SCHEME,
  DEFAULT_SPORT,
  SPORT_NAMES,
  SPORT_SLUGS,
  isScheme,
  isSportSlug,
} from '../stories/workbench/frame/sports'
import { StoryFrame } from '../stories/workbench/frame/StoryFrame'

// Sport icons play through lottie-react-native's web build (dotlottie-web).
// Serve its player from the build instead of a CDN, so checks run offline.
setWasmUrl(dotLottieWasm)

// Module mocks for stories that render real app screens (RealToday).
// Automocked: every export becomes a spy that returns undefined until a story's
// beforeEach gives it an implementation. Mirrors app/__tests__/today-card.test.tsx.
// convex/react and expo-router are aliased to stories/workbench/mocks/ in main.ts.
sb.mock(import('../hooks/useAuth.ts'))
sb.mock(import('../hooks/useSportScheme.ts'))
sb.mock(import('../components/SignOutButton.tsx'))

const preview: Preview = {
  globalTypes: {
    sport: {
      description: 'Sport',
      toolbar: {
        title: 'Sport',
        icon: 'paintbrush',
        items: SPORT_SLUGS.map((slug) => ({ value: slug, title: SPORT_NAMES[slug] })),
        dynamicTitle: true,
      },
    },
    scheme: {
      description: 'Chalkboard (dark) or whiteboard (light)',
      toolbar: {
        title: 'Scheme',
        icon: 'mirror',
        items: [
          { value: 'chalkboard', title: 'Chalkboard', icon: 'moon' },
          { value: 'whiteboard', title: 'Whiteboard', icon: 'sun' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { sport: DEFAULT_SPORT, scheme: DEFAULT_SCHEME },
  parameters: {
    layout: 'fullscreen',
    controls: { expanded: true },
    options: {
      // Default sort is file import order. Page 02 and Page 04 were added
      // after the server was up, so they landed under the workbench, and
      // Page 01's files put Splash after Paywall.
      storySort: {
        order: [
          'Page 01 · Onboarding',
          ['Splash, Reveal & Auth', 'First Run 1–4', 'Paywall & Landing', 'Choices'],
          'Page 02 · Core',
          'Page 03 · Record',
          'Page 04 · Multi-sport',
          'Primitives',
          ['Typography & Buttons', 'Cards, Choices & Sheet', 'Scorebug & TabBar'],
          'Workbench',
          '*',
        ],
      },
    },
  },
  // Fonts load before the story renders, so screenshots never catch a fallback face.
  loaders: [
    async () => {
      await loadFonts()
      return {}
    },
  ],
  decorators: [
    (Story, { globals, parameters }) => {
      const sport = isSportSlug(globals.sport) ? globals.sport : DEFAULT_SPORT
      const scheme = isScheme(globals.scheme) ? globals.scheme : DEFAULT_SCHEME
      const mode = parameters?.frame === 'fluid' ? 'fluid' : 'phone'
      return (
        <StoryFrame sport={sport} scheme={scheme} mode={mode}>
          <Story />
        </StoryFrame>
      )
    },
  ],
}

export default preview
