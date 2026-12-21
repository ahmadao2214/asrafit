import React from 'react'
import { StyleSheet } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { TrainingEquipment } from '../TrainingEquipment'
import { TextScalePreview } from '../system'
import { BODYWEIGHT_SETUP, GYM_SETUP, type EquipmentSetup } from '../../lib/trainingEquipment'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function show(
  value: EquipmentSetup,
  gear?: readonly string[],
  collapseGear = false,
  /** The phone's text size; Jest's window otherwise reports 2 */
  textScale?: number
) {
  const onChange = jest.fn()
  const element = (
    <TrainingEquipment
      value={value}
      onChange={onChange}
      gear={gear}
      collapseGear={collapseGear}
      testID="eq"
    />
  )
  const view = render(
    textScale ? <TextScalePreview scale={textScale}>{element}</TextScalePreview> : element,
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

  it('closes to Bodyweight when the list folds with nothing ticked', () => {
    const view = show(GYM_SETUP, undefined, true)
    fireEvent.press(view.getByTestId('eq-home'))
    view.rerender(
      <TrainingEquipment
        value={BODYWEIGHT_SETUP}
        onChange={view.onChange}
        collapseGear
        testID="eq"
      />
    )
    fireEvent.press(view.getByRole('button', { name: 'Home gear' }))
    // Never "Home gear: None": that is Bodyweight, so the switch says Bodyweight
    expect(selected(view, 'bodyweight')).toBe(true)
    expect(view.queryByTestId('eq-gear')).toBeNull()
    expect(view.queryAllByRole('checkbox')).toHaveLength(0)
    expect(view.queryByText(/None/)).toBeNull()
  })

  it('keeps Home while the list folds with gear ticked', () => {
    const view = show({ mode: 'home', gear: ['dumbbell'] }, undefined, true)
    fireEvent.press(view.getByRole('button', { name: 'Home gear: Dumbbells' }))
    fireEvent.press(view.getByRole('button', { name: 'Home gear' }))
    expect(selected(view, 'home')).toBe(true)
    expect(view.getByRole('button', { name: 'Home gear: Dumbbells' })).toBeTruthy()
  })

  it('splits the switch in equal thirds so Home sits in the middle', () => {
    const view = show({ mode: 'home', gear: ['dumbbell'] }, undefined, false, 1)
    for (const preset of ['gym', 'home', 'bodyweight']) {
      const flex = StyleSheet.flatten(view.getByTestId(`eq-${preset}`).props.style).flex
      expect({ preset, flex }).toEqual({ preset, flex: 1 })
    }
  })

  it('sizes each segment to its word at a large text size', () => {
    const view = show({ mode: 'home', gear: ['dumbbell'] }, undefined, false, 1.3)
    const style = StyleSheet.flatten(view.getByTestId('eq-bodyweight').props.style)
    expect(style.flex).toBeUndefined()
    expect(style.flexShrink).toBe(0)
  })

  it('moves no label when the choice changes', () => {
    const view = show({ mode: 'home', gear: ['dumbbell'] })
    const weight = (preset: string) =>
      StyleSheet.flatten(view.getByTestId(`eq-${preset}-label`).props.style).fontWeight
    // One weight for chosen and unchosen, so a label never widens and pushes its neighbours
    expect(weight('home')).toBe(weight('gym'))
    // The stroke is drawn over the chosen segment, not around it
    expect(view.getByTestId('eq-home-stroke')).toBeTruthy()
    expect(view.queryByTestId('eq-gym-stroke')).toBeNull()
    expect(StyleSheet.flatten(view.getByTestId('eq-home').props.style).borderWidth).toBeUndefined()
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

  it.each([
    [1, 140],
    [1.3, 182],
  ])(
    'gives every Home gear cell one width at text size %p, so rows share columns',
    (textScale, width) => {
      const view = show({ mode: 'home', gear: ['dumbbell'] }, undefined, false, textScale)
      const cells = view.getAllByRole('checkbox').map((cell) => {
        const style = StyleSheet.flatten(cell.props.style)
        return {
          width: style.width,
          maxWidth: style.maxWidth,
          flexGrow: style.flexGrow,
          minHeight: style.minHeight,
        }
      })
      // No grow: an incomplete last row keeps the columns above it, and
      // maxWidth lets one cell take a whole narrow screen without clipping
      const cell = { width, maxWidth: '100%', flexGrow: undefined, minHeight: 44 }
      expect(cells).toEqual(cells.map(() => cell))
      expect(cells).toHaveLength(8)
    }
  )

  it('shows no gear at all for a workout that needs none', () => {
    const { queryAllByRole, getByTestId } = show({ mode: 'home', gear: ['dumbbell'] }, [])
    expect(queryAllByRole('checkbox')).toHaveLength(0)
    expect(getByTestId('eq-home')).toBeTruthy()
  })
})
