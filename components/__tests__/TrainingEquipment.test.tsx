import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { TrainingEquipment } from '../TrainingEquipment'
import type { EquipmentSetup } from '../../lib/trainingEquipment'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function show(value: EquipmentSetup, gear?: readonly string[]) {
  const onChange = jest.fn()
  const view = render(
    <TrainingEquipment value={value} onChange={onChange} gear={gear} testID="eq" />,
    { wrapper: AllTheProviders }
  )
  return { ...view, onChange }
}

describe('TrainingEquipment', () => {
  it('offers every Home option when no workout narrows them', () => {
    const { getAllByRole } = show({ mode: 'home', gear: [] })
    expect(getAllByRole('checkbox')).toHaveLength(8)
  })

  it("shows only the options this workout's lifts can use", () => {
    const { getAllByRole, queryByTestId } = show({ mode: 'home', gear: [] }, [
      'medicine_ball',
      'dumbbell',
    ])
    // In the list's own order, not the order given
    expect(getAllByRole('checkbox').map((box) => box.props.accessibilityLabel)).toEqual([
      'Dumbbells',
      'Medicine ball',
    ])
    expect(queryByTestId('eq-gear-pull_up_bar')).toBeNull()
  })

  it('keeps gear saved for other workouts when ticking one shown here', () => {
    const { getByTestId, onChange } = show({ mode: 'home', gear: ['pull_up_bar'] }, ['dumbbell'])
    fireEvent.press(getByTestId('eq-gear-dumbbell'))
    expect(onChange).toHaveBeenCalledWith({ mode: 'home', gear: ['pull_up_bar', 'dumbbell'] })
  })

  it('shows no gear at all for a workout that needs none', () => {
    const { queryAllByRole, getByTestId } = show({ mode: 'home', gear: [] }, [])
    expect(queryAllByRole('checkbox')).toHaveLength(0)
    expect(getByTestId('eq-home')).toBeTruthy()
  })
})
