import React from 'react'
import { render, screen } from '@testing-library/react-native'

const mockLoadWebGPU = jest.fn(() => ({}))
jest.mock('../../exercise-figure/loadWebGPU', () => ({ loadWebGPU: () => mockLoadWebGPU() }))
jest.mock('../../exercise-figure/LiveAthlete', () => ({ LiveAthlete: () => null }))
const mockSofaLoaded = jest.fn()
jest.mock('../../../lib/liveMoves/sofaPlay', () => {
  mockSofaLoaded()
  return jest.requireActual('../../../lib/liveMoves/sofaPlay')
})

import { StreakPicture } from '../StreakPicture'

const picture = (sport: 'basketball' | 'general-fitness') => (
  <StreakPicture
    streak={{ weeks: 6, fire: 'burning', thisWeek: { trained: 2, toKeep: 2 } }}
    sport={sport}
    scheme="chalkboard"
    athlete="standard"
    ground="#110c08"
    width={390}
    height={300}
  />
)

// Alone in its file, in one test: what is loaded stays loaded, and the tests run in any order
it('loads the sofa, and what draws it, for General Fitness only', () => {
  render(picture('basketball')).unmount()
  expect([mockLoadWebGPU.mock.calls.length, mockSofaLoaded.mock.calls.length]).toEqual([0, 0])
  render(picture('general-fitness'))
  expect(screen.getByTestId('streak-sofa')).toBeTruthy()
  expect(mockLoadWebGPU).toHaveBeenCalled()
  expect(mockSofaLoaded).toHaveBeenCalledTimes(1)
})
