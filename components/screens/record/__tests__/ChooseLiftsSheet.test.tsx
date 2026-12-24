import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { ChooseLiftsSheet, type ChooseLiftsSheetProps } from '../ChooseLiftsSheet'
import { progressOf } from './fixtures/history'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const renderIt = (props: Partial<ChooseLiftsSheetProps> = {}) =>
  render(
    <TamaguiProvider config={config}>
      <ChooseLiftsSheet
        open
        onOpenChange={() => {}}
        sport="basketball"
        scheme="chalkboard"
        lifts={progressOf().lifts}
        chosen={['squat']}
        fresh={false}
        counted
        onToggle={() => {}}
        note={null}
        {...props}
      />
    </TamaguiProvider>
  )

describe('Choose lifts', () => {
  it('lists every lift, most logged first, with its tick', () => {
    const onToggle = jest.fn()
    const view = renderIt({ onToggle })
    const boxes = view.getAllByRole('checkbox')
    expect(
      boxes.map(({ props }) => [props.accessibilityLabel, props.accessibilityState.checked])
    ).toEqual([
      ['Bench Press. Logged in 5 weeks', false],
      ['Back Squat. Logged in 4 weeks', true],
    ])
    fireEvent.press(boxes[0])
    expect(onToggle).toHaveBeenCalledWith('bench')
  })

  it('leaves the counts out when some of the history did not load', () => {
    const view = renderIt({ counted: false })
    expect(view.queryByText(/Logged in/)).toBeNull()
    expect(view.getByRole('checkbox', { name: 'Back Squat' })).toBeTruthy()
  })

  it('says why a tick went back, in place of the line about the first three', () => {
    const view = renderIt({ fresh: true, note: 'That didn’t save. Try again.' })
    expect(view.getByTestId('choose-lifts-note')).toHaveTextContent('That didn’t save. Try again.')
    expect(view.queryByTestId('choose-lifts-fresh')).toBeNull()
  })

  it('closes with Done', () => {
    const onOpenChange = jest.fn()
    fireEvent.press(renderIt({ onOpenChange }).getByTestId('choose-lifts-done'))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
