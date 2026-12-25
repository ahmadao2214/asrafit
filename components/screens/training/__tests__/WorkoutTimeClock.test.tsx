import { useReducer } from 'react'
import { act as rnAct, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import { GYM, workoutFixture } from '../../../../jest/workoutFixture'
import { steppedTime } from '../../../../lib/timeWheel'
import { minutesShown, planDraft } from '../../../../lib/workoutDraft'
import {
  openWorkout,
  shownDraft,
  workoutStep,
  type WorkoutEvent,
  type WorkoutScreenState,
} from '../../../../lib/workoutScreenState'
import config from '../../../../tamagui.config'
import { SystemThemeProvider } from '../../../system'
import { useTimeWheel } from '../useTimeWheel'
import { WorkoutTimeClock } from '../WorkoutTimeClock'

// Reduce Motion: the wheel is at a new time at once, so a test sees it arrive
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

// The fixture doses with the server's own code, which names the verification targets
jest.mock('../../../../scripts/verify/targets.mjs', () => ({}))

const workout = workoutFixture('lower')
let state: WorkoutScreenState
let sendTo: (event: WorkoutEvent) => void
const onState = jest.fn((now: WorkoutScreenState, send: (event: WorkoutEvent) => void) => {
  state = now
  sendTo = send
})

function Clock({ cost = '' }: { cost?: string }) {
  const [now, send] = useReducer(
    (was: WorkoutScreenState, event: WorkoutEvent) => workoutStep(workout, was, event),
    openWorkout(planDraft(GYM))
  )
  onState(now, send)
  const wheel = useTimeWheel({
    turn: now.turn,
    minutes: minutesShown(workout, shownDraft(workout, now)),
    step: (by) => steppedTime(workout, shownDraft(workout, now), by),
    send,
  })
  return (
    <WorkoutTimeClock
      wheel={wheel}
      cost={cost}
      size={now.clock}
      onOpen={() => send({ type: 'CLOCK', size: 'full' })}
    />
  )
}
const show = (cost?: string) =>
  render(
    <TamaguiProvider config={config} defaultTheme="light">
      <SystemThemeProvider sport="basketball" scheme="whiteboard">
        <Clock cost={cost} />
      </SystemThemeProvider>
    </TamaguiProvider>
  )
const minutes = () => minutesShown(workout, state.draft)
const said = (view: Awaited<ReturnType<typeof show>>) =>
  view.getByTestId('workout-clock-wheel').props.accessibilityValue
const act = (view: Awaited<ReturnType<typeof show>>, actionName: string) =>
  fireEvent(view.getByTestId('workout-clock-wheel'), 'accessibilityAction', {
    nativeEvent: { actionName },
  })

/** One finger on the drum, `dx` from where it went down, as the touch system reports it. */
const finger = (view: Awaited<ReturnType<typeof show>>, name: string, dx: number, at: number) =>
  fireEvent(view.getByTestId('workout-clock-wheel'), name, {
    nativeEvent: { timestamp: at, touches: [{}] },
    touchHistory: {
      indexOfSingleActiveTouch: 0,
      mostRecentTimeStamp: at,
      numberActiveTouches: name === 'responderRelease' ? 0 : 1,
      touchBank: [
        {
          touchActive: true,
          startPageX: 0,
          startPageY: 0,
          startTimeStamp: 0,
          currentPageX: dx,
          currentPageY: 0,
          currentTimeStamp: at,
          previousPageX: 0,
          previousPageY: 0,
          previousTimeStamp: 0,
        },
      ],
    },
  })

describe('the workout clock', () => {
  it('turns with a finger, and lets go of it when something else ends the turn', async () => {
    const view = await show()
    const began = minutes()
    const drag = async () => {
      await finger(view, 'responderGrant', 0, 1000)
      await finger(view, 'responderMove', -20, 1200)
      await finger(view, 'responderMove', -160, 1600)
    }
    await drag()
    expect(state.turn.is).toBe('finger')
    // Another place's rows arrive under the finger
    await rnAct(async () => sendTo({ type: 'UNDO' }))
    const taken = state.draft
    await finger(view, 'responderMove', -400, 1900)
    await finger(view, 'responderRelease', -400, 2400)
    expect([state.turn.is, state.draft]).toEqual(['rest', taken])
    await drag()
    await finger(view, 'responderRelease', -160, 2600)
    expect(minutes()).toBeGreaterThan(began)
  })

  it('is a slider that says the time, five minutes a step', async () => {
    const view = await show()
    const began = minutes()
    expect(said(view)).toMatchObject({ min: 10, max: 120, now: began, text: `${began} minutes` })
    await act(view, 'increment')
    expect(minutes()).toBe(began + 5)
    expect(said(view).now).toBe(began + 5)
    expect(state.turn).toEqual({ is: 'rest' })
    await act(view, 'decrement')
    expect([minutes(), state.past.length]).toEqual([began, 0])
  })

  it('opens in full from the number, with a button on each side', async () => {
    const view = await show()
    const began = minutes()
    expect(view.queryByTestId('workout-clock-full')).toBeNull()
    await fireEvent.press(view.getByTestId('workout-clock-open'))
    await fireEvent.press(view.getByTestId('workout-clock-more', { includeHiddenElements: true }))
    expect(minutes()).toBe(began + 5)
  })

  it('takes a typed time as it is, and steps on in fives', async () => {
    const view = await show()
    await fireEvent.press(view.getByTestId('workout-clock-open'))
    await fireEvent.press(view.getByTestId('workout-clock-type'))
    const field = view.getByTestId('workout-clock-field')
    await fireEvent.changeText(field, '4x2')
    expect(view.getByTestId('workout-clock-field').props.value).toBe('42')
    await fireEvent(view.getByTestId('workout-clock-field'), 'submitEditing')
    expect(minutes()).toBe(42)
    expect(view.queryByTestId('workout-clock-field')).toBeNull()
    await act(view, 'increment')
    expect(minutes()).toBe(45)
  })

  it('says the most and the least when a typed time is past them', async () => {
    const view = await show()
    await fireEvent.press(view.getByTestId('workout-clock-open'))
    await fireEvent.press(view.getByTestId('workout-clock-type'))
    await fireEvent.changeText(view.getByTestId('workout-clock-field'), '500')
    await fireEvent.press(view.getByTestId('workout-clock-done'))
    expect(view.getByText('120 is the most', { includeHiddenElements: true })).toBeTruthy()
  })

  it('keeps the time when the field is left empty', async () => {
    const view = await show()
    const began = minutes()
    await fireEvent.press(view.getByTestId('workout-clock-open'))
    await fireEvent.press(view.getByTestId('workout-clock-type'))
    await fireEvent(view.getByTestId('workout-clock-field'), 'blur')
    expect([minutes(), state.turn.is, state.past.length]).toEqual([began, 'rest', 0])
  })

  it('says overtime from 90 on, in words and on the sign', async () => {
    const view = await show()
    expect(view.queryByTestId('workout-clock-overtime', { includeHiddenElements: true })).toBeNull()
    for (let i = 0; i < 10 && minutes() < 90; i++) await act(view, 'increment')
    expect(said(view).text).toBe('90 minutes. Overtime')
    expect(view.getByTestId('workout-clock-overtime', { includeHiddenElements: true })).toBeTruthy()
  })

  it('has what a change cost beside the time', async () => {
    const view = await show('+2')
    expect(view.getByText('+2', { includeHiddenElements: true })).toBeTruthy()
  })
})
