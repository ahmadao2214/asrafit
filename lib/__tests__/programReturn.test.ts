import {
  consumeProgramReturn,
  isProgramWorkoutOpen,
  leaveProgramWorkout,
  onProgramWorkoutLeft,
  openWorkoutFromProgram,
  resetProgramReturn,
  returnToProgram,
} from '../programReturn'

describe('programReturn', () => {
  beforeEach(() => resetProgramReturn())

  it('keeps the week for the direct Back from the workout Program opened, once', () => {
    openWorkoutFromProgram()
    expect(isProgramWorkoutOpen()).toBe(true)
    returnToProgram()
    expect(consumeProgramReturn()).toBe(true)
    expect(isProgramWorkoutOpen()).toBe(false)
    expect(consumeProgramReturn()).toBe(false)
  })

  it('lets the week go when Program is reached any other way', () => {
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
    expect(isProgramWorkoutOpen()).toBe(false)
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
})
