import React from 'react'
import { Platform, StyleSheet } from 'react-native'
import { act, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { pictureLayers } from '../../../../jest/pictureLayers'
import type { Athlete } from '../../../../lib/exerciseFigure/athlete'
import { skinToneHexes } from '../../../../lib/exerciseFigure/skinTone'
import { skinToneStore } from '../../../../lib/exerciseFigure/skinToneStorage'
import type { Scheme } from '../../../../lib/sportTokens'
import { SystemThemeProvider } from '../../../system'
import { ExercisePicture } from '../ExercisePicture'
import { WarmupScreen } from '../WarmupScreen'
import { WarmupSheet } from '../WorkoutDetailSheets'
import { WorkoutScreen } from '../WorkoutScreen'
import { WorkoutReviewScreen } from '../WorkoutReviewScreen'
import * as workout from './fixtures/workout'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const HIDDEN = { includeHiddenElements: true }
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const layers = (testID: string) => pictureLayers(screen.getByTestId(testID, HIDDEN))

/** The exercise and athlete each of these tiles shows. */
const shown = (testIDs: string[]) => testIDs.map((id) => layers(id)[1].slice(0, 3))

const draw = (slug: string | undefined, athlete?: Athlete, scheme: Scheme = 'whiteboard') =>
  render(
    <SystemThemeProvider sport="basketball" scheme={scheme}>
      <ExercisePicture slug={slug} athlete={athlete} scheme={scheme} testID="picture" />
    </SystemThemeProvider>,
    { wrapper }
  )

describe('ExercisePicture', () => {
  afterEach(() => act(() => skinToneStore.bind(null)))

  it.each([
    ['standard', 'whiteboard'],
    ['standard', 'chalkboard'],
    ['female', 'whiteboard'],
    ['female', 'chalkboard'],
  ] as const)('draws the %s athlete on the %s', (athlete, scheme) => {
    draw('back_squat', athlete, scheme)
    expect(layers('picture')).toEqual([
      ['back-squat.webp', athlete, 'skin', skinToneHexes('b')[1]],
      ['back-squat.webp', athlete, scheme, undefined],
    ])
  })

  it('follows the skin tone the athlete chose, while it is on screen', async () => {
    draw('back_squat')
    await act(async () => {
      await skinToneStore.bind('athlete_1')
      await skinToneStore.choose('e')
    })
    expect(layers('picture')[0][3]).toBe(skinToneHexes('e')[1])
  })

  it.each([['made_up_lift'], ['constructor'], [undefined]])(
    'keeps an empty tile the same size when there is no picture (%s)',
    (slug) => {
      draw(slug)
      expect(layers('picture')).toEqual([])
      const tile = StyleSheet.flatten(screen.getByTestId('picture', HIDDEN).props.style)
      expect(tile).toMatchObject({ width: 46, height: 46 })
    }
  )

  it('stays out of session replays, since the athlete drawn follows their gender', () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web')
    try {
      draw('back_squat', 'female')
      const masked = screen
        .getByTestId('picture', HIDDEN)
        .findAll((node) => node.props.dataSet?.phNoCapture === 'true')
      expect(masked[0].findAll((node) => (node.type as unknown) === 'Image')).toHaveLength(2)
    } finally {
      os.restore()
    }
  })

  it('is not read aloud', () => {
    draw('back_squat')
    expect(screen.queryByTestId('picture')).toBeNull()
  })
})

describe('Pictures on a workout', () => {
  const slugs = ['back-squat', 'trap-bar-deadlift', 'single-leg-rdl', 'walking-lunge', 'plank']

  it('puts each lift’s own beside it before the workout, for this athlete', () => {
    render(
      <WorkoutScreen
        sport="basketball"
        scheme="whiteboard"
        athlete="female"
        name="Lower Body Foundation"
        primary={null}
        reading={{
          line: null,
          warmup: null,
          isWarmupDone: false,
          onOpenRow: () => {},
          rows: slugs.map((id) => ({
            id,
            slug: id.replace(/-/g, '_'),
            name: id,
            line: '',
            dose: '3 × 8',
            isDone: false,
            spoken: id,
          })),
        }}
      />,
      { wrapper }
    )
    expect(shown(slugs.map((id) => `workout-detail-lift-${id}-picture`))).toEqual(
      slugs.map((id) => [`${id}.webp`, 'female', 'whiteboard'])
    )
  })

  it('and after it', () => {
    render(
      <WorkoutReviewScreen
        sport="basketball"
        scheme="chalkboard"
        athlete="female"
        data={workout.WORKOUT_REVIEW}
      />,
      { wrapper }
    )
    expect(shown(slugs.map((id) => `workout-review-lift-${id}-picture`))).toEqual(
      slugs.map((id) => [`${id}.webp`, 'female', 'chalkboard'])
    )
    // On a narrow phone with large text the status goes under the name
    const words = screen.getByTestId('workout-review-lift-plank-words').props.style
    expect(StyleSheet.flatten(words).flexWrap).toBe('wrap')
  })

  it('in the warm-up sheet, and on the warm-up itself', () => {
    const wraps = (id: string) => StyleSheet.flatten(screen.getByTestId(id).props.style).flexWrap
    const jacks = ['jumping-jacks.webp', 'female', 'whiteboard']
    const step = { exerciseId: 'e1', slug: 'jumping_jacks', name: 'Jumping Jacks' }
    const { unmount } = render(
      <WarmupSheet
        sport="basketball"
        scheme="whiteboard"
        athlete="female"
        open
        data={{
          summary: '~1 min · 1 exercise',
          steps: [{ id: 'e1', slug: step.slug, name: step.name, prescription: '30s', note: '' }],
        }}
        testID="sheet"
      />,
      { wrapper }
    )
    expect(shown(['sheet-step-e1-picture'])).toEqual([jacks])
    // On a narrow phone with large text the amount goes under the name
    expect(wraps('sheet-step-e1-words')).toBe('wrap')
    unmount()

    render(
      <WarmupScreen
        sport="basketball"
        scheme="whiteboard"
        athlete="female"
        minutes={1}
        steps={[
          { ...step, sets: 1, reps: '30s', restSeconds: 0, section: 'warmup', orderIndex: 0 },
        ]}
      />,
      { wrapper }
    )
    expect(shown(['warmup-screen-step-0-picture'])).toEqual([jacks])
    expect(wraps('warmup-screen-step-0-words')).toBe('wrap')
    expect(wraps('warmup-screen-phase-0-words')).toBe('wrap')
  })
})
