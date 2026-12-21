import React from 'react'
import { fireEvent, render, screen, userEvent } from '@testing-library/react-native'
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

const home = { mode: 'home' as const, gear: ['dumbbell'] }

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
  it('shows Gym, Home and Bodyweight with the Home gear folded', () => {
    const onChange = jest.fn()
    const { getByTestId, getByRole, queryAllByRole } = render(
      <WorkoutEquipment equipment={{ ...equipment(false), onChange }} disabled={false} />,
      { wrapper: AllTheProviders }
    )
    expect(getByTestId('workout-equipment-home').props.accessibilityState.selected).toBe(true)
    expect(getByRole('button', { name: 'Home gear: Dumbbells' })).toBeTruthy()
    expect(queryAllByRole('checkbox')).toHaveLength(0)
    fireEvent.press(getByTestId('workout-equipment-gym'))
    expect(onChange).toHaveBeenCalledWith({ mode: 'gym', gear: [] })
  })

  it('exposes the Home gear disclosure state when folded, opened and folded again', async () => {
    const user = userEvent.setup()
    render(<WorkoutEquipment equipment={equipment(false)} disabled={false} />, {
      wrapper: AllTheProviders,
    })
    const gear = () => screen.getByTestId('workout-equipment-gear')

    expect(gear()).toBeCollapsed()
    expect(gear()).toHaveAccessibilityValue({ text: 'collapsed' })

    await user.press(gear())
    expect(gear()).toBeExpanded()
    expect(gear().props.accessibilityValue?.text).toBeUndefined()

    await user.press(gear())
    expect(gear()).toBeCollapsed()
    expect(gear()).toHaveAccessibilityValue({ text: 'collapsed' })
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

  it('offers Skip for a lift nothing can replace, leaving the gear to the row', () => {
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
    expect(view.queryByText('Needs trap bar')).toBeNull()
    expect(view.getByRole('button', { name: 'Skip, Trap Bar Deadlift' })).toBeTruthy()
    view.rerender(<EquipmentNote change={{ ...gap, skipped: true }} disabled={false} />)
    expect(view.getByRole('button', { name: 'Undo skip, Trap Bar Deadlift' })).toBeTruthy()
  })

  it('names the drill and its missing gear inside the Warm-up row', () => {
    const gap = {
      ...swap,
      name: 'Box Jump',
      sourceName: 'Box Jump',
      sourceSlug: 'box_jump',
      replacementName: undefined,
      missing: ['box'],
      warmup: true,
    }
    const view = render(<EquipmentNote change={gap} disabled={false} />, {
      wrapper: AllTheProviders,
    })
    expect(view.getByText('Box Jump · Needs box')).toBeTruthy()
  })
})
