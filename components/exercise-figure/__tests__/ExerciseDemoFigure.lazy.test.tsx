import React from 'react'
import { Text } from 'react-native'
import { act, render } from '@testing-library/react-native'
import { ExerciseDemoFigure } from '../ExerciseDemoFigure'
import { setFigureInWorkout } from '../figureSwitch'

// The figure's code (motions, rig, shaders) must not load with the workout screen: only a
// card that draws one may load it.
const mockLiveLoaded = jest.fn()
jest.mock('../LiveExerciseFigure', () => {
  mockLiveLoaded()
  const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native')
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  return {
    LiveExerciseFigure: ({ clip }: { clip: string }) =>
      ReactActual.createElement(MockText, null, `live ${clip}`),
  }
})

const card = (slug: string) => (
  <ExerciseDemoFigure
    slug={slug}
    sport="basketball"
    scheme="chalkboard"
    width={240}
    fallback={<Text>icon tile</Text>}
  />
)

describe('ExerciseDemoFigure loads the figure on first use', () => {
  // a card may still be on screen and following the switch; it is on by default
  afterEach(() => act(() => setFigureInWorkout(true)))

  it('stays unloaded while off or unsupported, then loads on the first supported figure', () => {
    // a developer turned the switch off
    setFigureInWorkout(false)
    const off = render(card('goblet_squat'))
    expect(off.getByText('icon tile')).toBeTruthy()
    off.unmount() // a mounted card follows the switch

    setFigureInWorkout(true)
    const unsupported = render(card('unmapped_placeholder_lift'))
    expect(unsupported.getByText('icon tile')).toBeTruthy()
    unsupported.unmount()
    expect(mockLiveLoaded).not.toHaveBeenCalled()

    expect(render(card('plank')).getByText('live plank')).toBeTruthy()
    expect(mockLiveLoaded).toHaveBeenCalledTimes(1)
  })
})
