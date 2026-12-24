import {
  athleteRouteShown,
  consumeProgramReturn,
  endProgramTrip,
  isProgramTripOpen,
  onProgramTripEnded,
  openHistoryFromProgram,
  openWorkoutFromProgram,
  resetProgramReturn,
} from '../programReturn'

describe('programReturn', () => {
  beforeEach(() => resetProgramReturn())

  it('keeps its place on the way back from the workout Program opened, once', () => {
    openWorkoutFromProgram()
    athleteRouteShown('workout')
    expect(isProgramTripOpen()).toBe(true)
    athleteRouteShown('program')
    expect(consumeProgramReturn()).toBe(true)
    expect(isProgramTripOpen()).toBe(false)
    expect(consumeProgramReturn()).toBe(false)
  })

  it('keeps its place after See in History, and a workout looked at there, once', () => {
    openHistoryFromProgram()
    for (const route of ['history', 'workout', 'history', 'program']) athleteRouteShown(route)
    expect(consumeProgramReturn()).toBe(true)
    expect(consumeProgramReturn()).toBe(false)
  })

  it('ends the trip at another tab, telling Program at once', () => {
    const ended = jest.fn()
    onProgramTripEnded(ended)
    openWorkoutFromProgram()
    athleteRouteShown('history')
    expect(ended).toHaveBeenCalledTimes(1)
    openHistoryFromProgram()
    athleteRouteShown('history')
    expect(ended).toHaveBeenCalledTimes(1)
    athleteRouteShown('index')
    expect(ended).toHaveBeenCalledTimes(2)
    expect(consumeProgramReturn()).toBe(false)
    // No trip, nothing to tell
    athleteRouteShown('profile')
    expect(ended).toHaveBeenCalledTimes(2)
  })

  it('ends the trip when the workout starts, telling Program at once', () => {
    const ended = jest.fn()
    const unsubscribe = onProgramTripEnded(ended)
    openWorkoutFromProgram()
    endProgramTrip()
    expect(ended).toHaveBeenCalledTimes(1)
    expect(isProgramTripOpen()).toBe(false)
    // Execute's Back to the detail, then Back to Program: a fresh visit
    athleteRouteShown('program')
    expect(consumeProgramReturn()).toBe(false)
    unsubscribe()
    openWorkoutFromProgram()
    endProgramTrip()
    expect(ended).toHaveBeenCalledTimes(1)
  })
})
