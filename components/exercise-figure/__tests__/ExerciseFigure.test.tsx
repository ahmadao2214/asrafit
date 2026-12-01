import React from 'react'
import { render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { ExerciseFigure } from '../ExerciseFigure'
import { FrameTimeMeter } from '../FrameTimeMeter'
import { createFrameMeter } from '../frameMeter'

jest.mock('expo-router', () => ({ useIsFocused: () => true }))

// The package throws when its native module is missing; the host must not
// load it at all when the module is absent.
const mockPackageLoaded = jest.fn()
jest.mock('react-native-webgpu', () => {
  mockPackageLoaded()
  throw new Error('react-native-webgpu must not load without its native module')
})

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

describe('ExerciseFigure without the native WebGPU module', () => {
  it('renders the fallback view at the requested size', () => {
    const createRenderer = jest.fn()
    const getPacked = jest.fn()
    const { getByTestId, queryByTestId } = render(
      <ExerciseFigure
        createRenderer={createRenderer}
        getPacked={getPacked}
        width={330}
        height={330}
      />,
      { wrapper: AllTheProviders }
    )

    const fallback = getByTestId('exercise-figure-fallback')
    expect(fallback.props.style).toMatchObject({ width: 330, height: 330 })
    expect(queryByTestId('exercise-figure')).toBeNull()
    expect(mockPackageLoaded).not.toHaveBeenCalled()
    expect(createRenderer).not.toHaveBeenCalled()
    expect(getPacked).not.toHaveBeenCalled()
  })

  it('uses the testID for the fallback', () => {
    const { getByTestId } = render(
      <ExerciseFigure
        createRenderer={jest.fn()}
        getPacked={jest.fn()}
        width={100}
        height={80}
        testID="card-figure"
      />,
      { wrapper: AllTheProviders }
    )
    expect(getByTestId('card-figure-fallback').props.style).toMatchObject({
      width: 100,
      height: 80,
    })
  })
})

describe('FrameTimeMeter', () => {
  it('shows the meter readings', () => {
    const meter = createFrameMeter(120)
    meter.frame(0)
    meter.frame(16)
    meter.frame(36)
    meter.gpu(4)
    const { getByText } = render(<FrameTimeMeter meter={meter} />, { wrapper: AllTheProviders })
    expect(getByText('55.6 fps · avg 18.0 ms · worst 20.0 ms')).toBeTruthy()
    expect(getByText('GPU 4.0 ms per frame · 2 frames')).toBeTruthy()
  })
})
