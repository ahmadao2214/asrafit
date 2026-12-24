import {
  consumeProgramReturn,
  isProgramTripOpen,
  leaveProgramWorkout,
  onProgramWorkoutLeft,
  openHistoryFromProgram,
  openWorkoutFromProgram,
  resetProgramReturn,
  returnToProgram,
} from '../programReturn'

describe('programReturn', () => {
  beforeEach(() => resetProgramReturn())

  it('keeps its place for the direct Back from the workout Program opened, once', () => {
    openWorkoutFromProgram()
    expect(isProgramTripOpen()).toBe(true)
    returnToProgram()
    expect(consumeProgramReturn()).toBe(true)
    expect(isProgramTripOpen()).toBe(false)
    expect(consumeProgramReturn()).toBe(false)
  })

  it('lets it go when Program is reached any other way', () => {
    openWorkoutFromProgram()
    expect(consumeProgramReturn()).toBe(false)
    // A Back with no workout opened from Program keeps nothing
    returnToProgram()
    expect(consumeProgramReturn()).toBe(false)
  })

  it('ends the trip when the workout starts, telling Program at once', () => {
    const left = jest.fn()
    const unsubscribe = onProgramWorkoutLeft(left)
    openWorkoutFromProgram()
    leaveProgramWorkout()
    expect(left).toHaveBeenCalledTimes(1)
    expect(isProgramTripOpen()).toBe(false)
    // Execute's Back to the detail, then Back to Program: not a direct return
    returnToProgram()
    expect(consumeProgramReturn()).toBe(false)
    // No trip, nothing to tell
    leaveProgramWorkout()
    expect(left).toHaveBeenCalledTimes(1)
    unsubscribe()
    openWorkoutFromProgram()
    leaveProgramWorkout()
    expect(left).toHaveBeenCalledTimes(1)
  })

  it('keeps its place for the next look after See in History, once', () => {
    openHistoryFromProgram()
    expect(isProgramTripOpen()).toBe(true)
    expect(consumeProgramReturn()).toBe(true)
    expect(consumeProgramReturn()).toBe(false)
  })
})
