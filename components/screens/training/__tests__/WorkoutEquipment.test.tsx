import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import {
  EquipmentNote,
  LockedSetup,
  WorkoutEquipment,
  type WorkoutEquipmentProps,
} from '../WorkoutEquipment'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const home = { mode: 'home' as const, gear: [] }

function equipment(locked: boolean): WorkoutEquipmentProps {
  return { setup: home, locked, changes: [], onChange: jest.fn() }
}

const swap = {
  name: 'Bodyweight Squat',
  sourceName: 'Back Squat',
  sourceSlug: 'back_squat',
  replacementName: 'Bodyweight Squat',
  missing: ['barbell'],
  restored: false,
  warmup: false,
  index: 1,
  skipped: false,
  onToggle: jest.fn(),
}

describe('WorkoutEquipment', () => {
  it('names where the athlete trains and opens the picker', () => {
    const { getByRole, getByTestId } = render(
      <WorkoutEquipment equipment={equipment(false)} disabled={false} />,
      { wrapper: AllTheProviders }
    )
    fireEvent.press(getByRole('button', { name: 'Training at Home' }))
    expect(getByTestId('workout-equipment-home')).toBeTruthy()
  })

  it("leaves a started workout's setup to the meta line", () => {
    const { toJSON } = render(<WorkoutEquipment equipment={equipment(true)} disabled={false} />, {
      wrapper: AllTheProviders,
    })
    expect(toJSON()).toBeNull()
  })

  it('shows a locked setup as text, not a control', () => {
    const { getByTestId, queryByRole } = render(<LockedSetup setup={home} />, {
      wrapper: AllTheProviders,
    })
    const row = getByTestId('workout-equipment-locked-detail')
    expect(row.props.accessibilityLabel).toBe('Training at Home, locked for this workout')
    expect(row.props.accessibilityRole).toBe('text')
    expect(queryByRole('button')).toBeNull()
  })
})

describe('EquipmentNote', () => {
  it('offers the other exercise both ways with no caption', () => {
    const onToggle = jest.fn()
    const view = render(<EquipmentNote change={{ ...swap, onToggle }} disabled={false} />, {
      wrapper: AllTheProviders,
    })
    const action = view.getByRole('button', { name: 'Use Back Squat instead of Bodyweight Squat' })
    expect(view.queryByText(/Replaces|Requires/)).toBeNull()
    fireEvent.press(action)
    expect(onToggle).toHaveBeenCalledTimes(1)

    view.rerender(
      <EquipmentNote
        change={{ ...swap, name: 'Back Squat', restored: true, onToggle }}
        disabled={false}
      />
    )
    expect(
      view.getByRole('button', { name: 'Use Bodyweight Squat instead of Back Squat' })
    ).toBeTruthy()
  })

  it('names the missing gear when nothing can replace a lift', () => {
    const gap = {
      ...swap,
      name: 'Trap Bar Deadlift',
      sourceName: 'Trap Bar Deadlift',
      sourceSlug: 'trap_bar_deadlift',
      replacementName: undefined,
      missing: ['trap bar'],
    }
    const view = render(<EquipmentNote change={gap} disabled={false} />, {
      wrapper: AllTheProviders,
    })
    expect(view.getByText('Needs trap bar')).toBeTruthy()
    view.rerender(<EquipmentNote change={{ ...gap, skipped: true }} disabled={false} />)
    expect(view.queryByText('Needs trap bar')).toBeNull()
    expect(view.getByRole('button', { name: 'Undo skip, Trap Bar Deadlift' })).toBeTruthy()
  })
})
