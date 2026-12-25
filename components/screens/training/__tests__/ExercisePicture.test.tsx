import React from 'react'
import { StyleSheet } from 'react-native'
import { act, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import type { Athlete } from '../../../../lib/exerciseFigure/athlete'
import { skinToneHexes } from '../../../../lib/exerciseFigure/skinTone'
import { skinToneStore } from '../../../../lib/exerciseFigure/skinToneStorage'
import type { Scheme } from '../../../../lib/sportTokens'
import { SystemThemeProvider } from '../../../system'
import { ExercisePicture } from '../ExercisePicture'
import { WorkoutDetailScreen } from '../WorkoutDetailScreen'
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

/** The layers drawn in one tile, bottom first: file name and tint. */
const layers = (testID: string) =>
  screen
    .getByTestId(testID, HIDDEN)
    .findAll((node) => (node.type as unknown) === 'Image' && node.props.source?.testUri)
    .map((node) => [
      node.props.source.testUri.split('/').pop(),
      StyleSheet.flatten(node.props.style).tintColor,
    ])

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
    ['standard', 'whiteboard', 'light'],
    ['standard', 'chalkboard', 'dark'],
    ['female', 'whiteboard', 'light'],
    ['female', 'chalkboard', 'dark'],
  ] as const)('draws the %s athlete on the %s', (athlete, scheme, board) => {
    draw('back_squat', athlete, scheme)
    expect(layers('picture')).toEqual([
      [`back-squat-${athlete}-skin.webp`, skinToneHexes('b')[1]],
      [`back-squat-${athlete}-${board}.webp`, undefined],
    ])
  })

  it('follows the skin tone the athlete chose, while it is on screen', async () => {
    draw('back_squat')
    await act(async () => {
      await skinToneStore.bind('athlete_1')
      await skinToneStore.choose('e')
    })
    expect(layers('picture')[0][1]).toBe(skinToneHexes('e')[1])
  })

  it.each([['made_up_lift'], ['constructor'], [undefined]])(
    'keeps an empty tile the same size when there is no picture (%s)',
    (slug) => {
      draw(slug)
      expect(layers('picture')).toEqual([])
      const tile = StyleSheet.flatten(screen.getByTestId('picture', HIDDEN).props.style)
      expect(tile).toMatchObject({ width: 40, height: 40 })
    }
  )

  it('is not read aloud', () => {
    draw('back_squat')
    expect(screen.queryByTestId('picture')).toBeNull()
  })
})

describe('Pictures on a workout', () => {
  const slugs = ['back-squat', 'trap-bar-deadlift', 'single-leg-rdl', 'walking-lunge', 'plank']

  it('puts each lift’s own beside it before the workout, for this athlete', () => {
    render(
      <WorkoutDetailScreen
        sport="basketball"
        scheme="whiteboard"
        athlete="female"
        data={workout.WORKOUT_DETAIL}
        reorderable
      />,
      { wrapper }
    )
    expect(slugs.map((id) => layers(`workout-detail-lift-${id}-picture`)[1][0])).toEqual(
      slugs.map((id) => `${id}-female-light.webp`)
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
    expect(slugs.map((id) => layers(`workout-review-lift-${id}-picture`)[1][0])).toEqual(
      slugs.map((id) => `${id}-female-dark.webp`)
    )
  })
})
