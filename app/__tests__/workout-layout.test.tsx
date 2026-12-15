import React from 'react'
import { render } from '@testing-library/react-native'

// Swipe back on Execute popped the whole workout to the detail: the workout
// stack's `execute` screen (which holds the execute stack) kept the native
// back gesture, which won the right swipe that goes to the previous lift and
// left without pausing the session.

const mockScreens: { name: string; options?: Record<string, unknown> }[] = []
jest.mock('expo-router', () => {
  const Stack = ({ children }: { children?: React.ReactNode }) => <>{children}</>
  Stack.Screen = (props: { name: string; options?: Record<string, unknown> }) => {
    mockScreens.push(props)
    return null
  }
  return { Stack }
})

import WorkoutLayout from '../(athlete)/workout/_layout'
import ExecuteLayout from '../(athlete)/workout/execute/_layout'

const optionsOf = (name: string) => mockScreens.find((screen) => screen.name === name)?.options

describe('workout stack', () => {
  beforeEach(() => {
    mockScreens.length = 0
  })

  it('turns the swipe-back gesture off for the running workout', () => {
    render(<WorkoutLayout />)
    expect(optionsOf('execute')).toMatchObject({
      gestureEnabled: false,
      fullScreenGestureEnabled: false,
    })
  })

  it('keeps swipe back on the workout detail', () => {
    render(<WorkoutLayout />)
    expect(optionsOf('[id]')?.gestureEnabled).not.toBe(false)
  })

  it('keeps the gesture off inside the execute stack too', () => {
    render(<ExecuteLayout />)
    expect(optionsOf('[id]')).toMatchObject({ gestureEnabled: false })
  })
})
