import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { TrainingEquipment } from '../TrainingEquipment'
import { BODYWEIGHT_SETUP, GYM_SETUP, type EquipmentSetup } from '../../lib/trainingEquipment'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function show(value: EquipmentSetup, gear?: readonly string[], collapseGear = false) {
  const onChange = jest.fn()
  const view = render(
    <TrainingEquipment
      value={value}
      onChange={onChange}
      gear={gear}
      collapseGear={collapseGear}
      testID="eq"
    />,
    { wrapper: AllTheProviders }
  )
  return { ...view, onChange }
}

const selected = (view: ReturnType<typeof show>, preset: string) =>
  view.getByTestId(`eq-${preset}`).props.accessibilityState.selected

describe('TrainingEquipment', () => {
  it('offers Gym, Home and Bodyweight, with Home and no gear reading as Bodyweight', () => {
    const view = show({ mode: 'home', gear: [] })
    expect(view.getAllByRole('radio')).toHaveLength(3)
    expect(view.getByText('Gym')).toBeTruthy()
    expect(selected(view, 'bodyweight')).toBe(true)
    expect(selected(view, 'home')).toBe(false)
    expect(view.queryAllByRole('checkbox')).toHaveLength(0)
  })

  it('offers every Home option when no workout narrows them', () => {
    const view = show({ mode: 'home', gear: ['dumbbell'] })
    expect(selected(view, 'home')).toBe(true)
    expect(view.getAllByRole('checkbox')).toHaveLength(8)
  })

  it("shows only the options this workout's lifts can use", () => {
    const { getAllByRole, queryByTestId } = show({ mode: 'home', gear: ['box'] }, [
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

  it('brings the Home gear back after Bodyweight or Gym', () => {
    const view = show({ mode: 'home', gear: ['dumbbell', 'bench'] })
    fireEvent.press(view.getByTestId('eq-bodyweight'))
    expect(view.onChange).toHaveBeenLastCalledWith(BODYWEIGHT_SETUP)
    view.rerender(
      <TrainingEquipment value={BODYWEIGHT_SETUP} onChange={view.onChange} testID="eq" />
    )
    fireEvent.press(view.getByTestId('eq-home'))
    expect(view.onChange).toHaveBeenLastCalledWith({ mode: 'home', gear: ['dumbbell', 'bench'] })
  })

  it('forgets gear the athlete unticked before leaving Home', () => {
    const view = show({ mode: 'home', gear: ['dumbbell'] })
    fireEvent.press(view.getByTestId('eq-gear-dumbbell'))
    expect(view.onChange).toHaveBeenLastCalledWith(BODYWEIGHT_SETUP)
    view.rerender(
      <TrainingEquipment value={BODYWEIGHT_SETUP} onChange={view.onChange} testID="eq" />
    )
    fireEvent.press(view.getByTestId('eq-bodyweight'))
    fireEvent.press(view.getByTestId('eq-home'))
    // Nothing comes back ticked: Home stays bodyweight and opens its list
    expect(view.onChange).not.toHaveBeenCalledWith({ mode: 'home', gear: ['dumbbell'] })
    expect(view.getAllByRole('checkbox')).toHaveLength(8)
  })

  it('opens the gear list on Home when there is nothing to bring back', () => {
    const view = show(GYM_SETUP, undefined, true)
    expect(view.queryAllByRole('checkbox')).toHaveLength(0)
    fireEvent.press(view.getByTestId('eq-home'))
    expect(view.onChange).toHaveBeenLastCalledWith(BODYWEIGHT_SETUP)
    view.rerender(
      <TrainingEquipment
        value={BODYWEIGHT_SETUP}
        onChange={view.onChange}
        collapseGear
        testID="eq"
      />
    )
    // Still Home while the athlete ticks, though nothing is ticked yet
    expect(selected(view, 'home')).toBe(true)
    expect(view.getAllByRole('checkbox')).toHaveLength(8)
  })

  it('folds the gear behind a row naming what is ticked', () => {
    const view = show(
      { mode: 'home', gear: ['dumbbell', 'pull_up_bar'] },
      ['dumbbell', 'bench'],
      true
    )
    expect(view.getByRole('button', { name: 'Home gear: Dumbbells' })).toBeTruthy()
    view.rerender(
      <TrainingEquipment
        value={{ mode: 'home', gear: ['pull_up_bar'] }}
        onChange={view.onChange}
        gear={['dumbbell', 'bench']}
        collapseGear
        testID="eq"
      />
    )
    expect(view.getByRole('button', { name: 'Home gear: None for this workout' })).toBeTruthy()
    view.rerender(
      <TrainingEquipment
        value={{ mode: 'home', gear: ['dumbbell', 'pull_up_bar'] }}
        onChange={view.onChange}
        gear={['dumbbell', 'bench']}
        collapseGear
        testID="eq"
      />
    )
    expect(view.queryAllByRole('checkbox')).toHaveLength(0)
    fireEvent.press(view.getByRole('button', { name: 'Home gear: Dumbbells' }))
    expect(view.getAllByRole('checkbox')).toHaveLength(2)
  })

  it('shows no gear at all for a workout that needs none', () => {
    const { queryAllByRole, getByTestId } = show({ mode: 'home', gear: ['dumbbell'] }, [])
    expect(queryAllByRole('checkbox')).toHaveLength(0)
    expect(getByTestId('eq-home')).toBeTruthy()
  })
})
