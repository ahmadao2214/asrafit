import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { setFigureInWorkout } from '../../../exercise-figure/figureSwitch'
import { ExerciseDemoCard } from '../ExerciseDemoCard'

// The figure itself is tested on its own; here it reports the width the card gives it.
jest.mock('../../../exercise-figure/ExerciseDemoFigure', () => {
  const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native')
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  return {
    ExerciseDemoFigure: ({ width }: { width: number }) =>
      ReactActual.createElement(MockText, null, `figure ${width}`),
  }
})

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

describe('ExerciseDemoCard width', () => {
  it('fits the figure to the card: 280 pt at most, narrower on a narrow phone', () => {
    setFigureInWorkout(true)
    const view = render(<ExerciseDemoCard slug="plank" sport="basketball" scheme="chalkboard" />, {
      wrapper: AllTheProviders,
    })
    const layOut = (width: number) =>
      fireEvent(view.getByTestId('exercise-demo-room'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width, height: 0 } },
      })
    // nothing is drawn before the card knows its room
    expect(view.queryByText(/figure/)).toBeNull()
    layOut(326.5)
    expect(view.getByText('figure 280')).toBeTruthy()
    // a 320 pt phone leaves 254 pt inside the card
    layOut(254)
    expect(view.getByText('figure 254')).toBeTruthy()
  })
})
