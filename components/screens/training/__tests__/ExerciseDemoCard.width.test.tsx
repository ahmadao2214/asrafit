import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { setFigureInWorkout } from '../../../exercise-figure/figureSwitch'
import { ExecuteDemoFigure, ExerciseDemoCard } from '../ExerciseDemoCard'

// The figure itself is tested on its own; here it reports the width the card gives it, and
// lets a test stop it as a GPU error would.
const mockFigure = { onUnavailable: undefined as (() => void) | undefined }
jest.mock('../../../exercise-figure/ExerciseDemoFigure', () => {
  const { Text: MockText } = jest.requireActual<typeof import('react-native')>('react-native')
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  return {
    ExerciseDemoFigure: (props: { slug: string; width: number; onUnavailable?: () => void }) => {
      mockFigure.onUnavailable = props.onUnavailable
      return ReactActual.createElement(MockText, null, `figure ${props.slug} ${props.width}`)
    },
  }
})
// a device that has WebGPU
jest.mock('../../../exercise-figure/loadWebGPU', () => ({ loadWebGPU: () => ({}) }))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const layOut = (view: ReturnType<typeof render>, testID: string, width: number) =>
  fireEvent(view.getByTestId(`${testID}-room`), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 0 } },
  })

beforeEach(() => setFigureInWorkout(true))
afterEach(() => act(() => setFigureInWorkout(false)))

describe('ExerciseDemoCard width', () => {
  it('fits the figure to the card: 280 pt at most, narrower on a narrow phone', () => {
    const view = render(<ExerciseDemoCard slug="plank" sport="basketball" scheme="chalkboard" />, {
      wrapper: AllTheProviders,
    })
    // nothing is drawn before the card knows its room
    expect(view.queryByText(/figure/)).toBeNull()
    layOut(view, 'exercise-demo', 326.5)
    expect(view.getByText('figure plank 280')).toBeTruthy()
    // a 320 pt phone leaves 254 pt inside the card
    layOut(view, 'exercise-demo', 254)
    expect(view.getByText('figure plank 254')).toBeTruthy()
  })
})

describe('the demo on Execute after a GPU error', () => {
  it('takes its slot away for that lift, and tries again on the next lift and on a return visit', () => {
    const view = render(<ExecuteDemoFigure slug="plank" />, { wrapper: AllTheProviders })
    layOut(view, 'execute-demo', 300)
    expect(view.getByText('figure plank 220')).toBeTruthy()

    act(() => mockFigure.onUnavailable?.())
    expect(view.toJSON()).toBeNull()
    // still the same lift: no retry storm
    view.rerender(<ExecuteDemoFigure slug="plank" />)
    expect(view.toJSON()).toBeNull()

    view.rerender(<ExecuteDemoFigure slug="goblet_squat" />)
    layOut(view, 'execute-demo', 300)
    expect(view.getByText('figure goblet_squat 220')).toBeTruthy()

    view.rerender(<ExecuteDemoFigure slug="plank" />)
    expect(view.getByText('figure plank 220')).toBeTruthy()
  })
})
