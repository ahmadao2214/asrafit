import React from 'react'
import { render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { useAthleteTheme } from '../../../hooks/useAthleteTheme'
import type { Gender } from '../../../lib/gender'
import { ExerciseDemoFigure } from '../ExerciseDemoFigure'
import type { ExerciseFigureProps } from '../ExerciseFigure'
import { setFigureInWorkout } from '../figureSwitch'

// The signed-in athlete as Convex last sent it. A save on Profile sends a new user document.
const mockAuth = { gender: undefined as Gender | undefined }
jest.mock('../../../hooks/useAuth', () => ({
  useAuth: () => ({ user: { _id: 'user_1', gender: mockAuth.gender } }),
}))
jest.mock('convex/react', () => ({ useQuery: () => undefined }))
jest.mock('expo-router', () => ({ useIsFocused: () => true }))
jest.mock('../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => false }))

// The host records what it is asked to draw; the player records the athlete it was built for.
const mockHost = { props: null as ExerciseFigureProps<Float32Array> | null, mounts: 0 }
jest.mock('../ExerciseFigure', () => {
  const { View: MockView } = jest.requireActual<typeof import('react-native')>('react-native')
  const ReactActual = jest.requireActual<typeof import('react')>('react')
  return {
    ExerciseFigure: (props: ExerciseFigureProps<Float32Array>) => {
      mockHost.props = props
      ReactActual.useEffect(() => {
        mockHost.mounts++
      }, [])
      return ReactActual.createElement(MockView, { testID: 'mock-figure-host' })
    },
  }
})
const mockPlayers = { athletes: [] as (string | undefined)[] }
jest.mock('../../../lib/exerciseFigure/chalk/player', () => {
  const actual = jest.requireActual<typeof import('../../../lib/exerciseFigure/chalk/player')>(
    '../../../lib/exerciseFigure/chalk/player'
  )
  return {
    ...actual,
    createChalkPlayer: (...args: Parameters<typeof actual.createChalkPlayer>) => {
      mockPlayers.athletes.push(args[2]?.athlete)
      return actual.createChalkPlayer(...args)
    },
  }
})

/** As Execute does: the athlete's theme, with the athlete passed to the figure. */
function Demo() {
  const { sport, scheme, athlete } = useAthleteTheme()
  return (
    <ExerciseDemoFigure
      slug="goblet_squat"
      sport={sport}
      scheme={scheme}
      athlete={athlete}
      width={240}
      fallback={null}
    />
  )
}
const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

beforeEach(() => {
  mockAuth.gender = undefined
  mockHost.props = null
  mockHost.mounts = 0
  mockPlayers.athletes = []
  setFigureInWorkout(true)
})

describe('the figure follows the gender on Profile', () => {
  it.each([
    [undefined, 'standard'],
    ['male', 'standard'],
    ['female', 'female'],
  ] as const)('gender %s draws the %s athlete', (gender, athlete) => {
    mockAuth.gender = gender
    render(<Demo />, { wrapper: AllTheProviders })
    expect(mockPlayers.athletes).toEqual([athlete])
  })

  it('redraws a mounted figure when the gender changes, in the same host', () => {
    const view = render(<Demo />, { wrapper: AllTheProviders })
    const first = mockHost.props?.createRenderer
    expect(mockPlayers.athletes).toEqual(['standard'])

    // Profile saves Female; Convex sends the new user document
    mockAuth.gender = 'female'
    view.rerender(<Demo />)
    expect(mockPlayers.athletes).toEqual(['standard', 'female'])
    expect(mockHost.props?.createRenderer).not.toBe(first)
    expect(mockHost.mounts).toBe(1)

    // the same answer sent again builds nothing new
    view.rerender(<Demo />)
    expect(mockPlayers.athletes).toEqual(['standard', 'female'])

    // Prefer not to say clears the value: back to the standard athlete
    mockAuth.gender = undefined
    view.rerender(<Demo />)
    expect(mockPlayers.athletes).toEqual(['standard', 'female', 'standard'])
    expect(mockHost.mounts).toBe(1)
  })
})
