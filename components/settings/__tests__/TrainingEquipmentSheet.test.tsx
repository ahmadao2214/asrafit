import React, { useState } from 'react'
import { act, fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { changeHomeWeights, type HomeWeights } from '../../../convex/homeWeights'
import { SLOW_SAVE_MS } from '../../../hooks/useSlow'
import { STILL_SAVING_SHEET, STILL_SAVING_SHEET_OFFLINE } from '../../../lib/saveMessages'
import type { EquipmentSetup } from '../../../lib/trainingEquipment'
import type { SlideOptions } from '../../equipment/slide'
import { TrainingEquipmentSheet, type EquipmentChanges } from '../TrainingEquipmentSheet'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
let mockOffline = false
jest.mock('../../../hooks/useOffline', () => ({
  ...jest.requireActual('../../../hooks/useOffline'),
  useOfflineLine: () => mockOffline,
}))
const mockTell = jest.fn()
jest.mock('../../../lib/tellAthlete', () => ({
  tellAthlete: (...words: string[]) => mockTell(...words),
}))
// The finger itself is useSlide's own test
const mockSlides: Record<string, SlideOptions> = {}
jest.mock('../../equipment/useSlide', () => ({
  useSlide: (options: SlideOptions) => {
    mockSlides[options.takes] = options
    return { ref: { current: null } }
  },
}))

const HOME: EquipmentSetup = { mode: 'home', gear: ['dumbbell', 'kettlebell'] }
const PAIRS = (...weights: number[]) => ({
  fixed: weights.map((lb) => ({ lb, count: 2 as const })),
})

const save = jest.fn<Promise<void>, [EquipmentChanges]>()
/** Profile, with a server that keeps what it is sent. */
function Profile({
  setup = HOME,
  weights,
}: {
  setup?: EquipmentSetup
  weights?: HomeWeights | 'loading'
}) {
  const [open, setOpen] = useState(true)
  const [saved, setSaved] = useState({ setup, weights })
  return (
    <TamaguiProvider config={config}>
      <TrainingEquipmentSheet
        open={open}
        value={saved.setup}
        weights={saved.weights === 'loading' ? undefined : (saved.weights ?? {})}
        onClose={() => setOpen(false)}
        onSave={async (changes) => {
          await save(changes)
          const before = saved.weights === 'loading' ? undefined : saved.weights
          setSaved({
            setup: changes.equipmentSetup ?? saved.setup,
            weights: changes.homeWeights
              ? changeHomeWeights(before, changes.homeWeights)
              : saved.weights,
          })
        }}
        sport="basketball"
        scheme="chalkboard"
      />
      <Opener onPress={() => setOpen(true)} />
    </TamaguiProvider>
  )
}
function Opener({ onPress }: { onPress: () => void }) {
  const { Pressable } = jest.requireActual('react-native')
  return <Pressable testID="reopen" onPress={onPress} />
}

type View = ReturnType<typeof render>
const press = (view: View, id: string) => fireEvent.press(view.getByTestId(id))
const saveIt = (view: View) => act(async () => press(view, 'profile-equipment-save'))
const rack = (lb: number) => `profile-weights-rack-${lb}`

describe('TrainingEquipmentSheet: the weights they own', () => {
  beforeEach(() => {
    save.mockReset().mockResolvedValue(undefined)
    mockTell.mockReset()
    mockOffline = false
  })
  afterEach(() => jest.useRealTimers())

  it('has a row for each kind picked at Home, and none in a gym or with bodyweight', () => {
    const view = render(<Profile setup={{ mode: 'home', gear: ['dumbbell'] }} />)
    expect(view.getByLabelText('Dumbbells, Add weights')).toBeTruthy()
    expect(view.queryByTestId('profile-weights-kettlebell')).toBeNull()
    press(view, 'profile-equipment-gear-kettlebell')
    expect(view.getByLabelText('Kettlebells, Add weights')).toBeTruthy()
    for (const mode of ['gym', 'bodyweight']) {
      press(view, `profile-equipment-${mode}`)
      expect(view.queryByTestId('profile-weights-dumbbell')).toBeNull()
      expect(view.queryByTestId('profile-weights-kettlebell')).toBeNull()
    }
  })

  it('keeps the rows closed until the weights are known, so nothing can be written over', () => {
    const view = render(<Profile weights="loading" />)
    const row = view.getByLabelText('Dumbbells, Loading…')
    expect(row).toBeDisabled()
    fireEvent.press(row)
    expect(view.queryByTestId('profile-weights-rack')).toBeNull()
    // The equipment itself still saves
    press(view, 'profile-equipment-gear-bench')
    expect(view.getByTestId('profile-equipment-save')).toBeEnabled()
  })

  it('saves only what changed, once, and shows it when opened again', async () => {
    const view = render(<Profile weights={{ kettlebell: PAIRS(35) }} />)
    expect(view.getByTestId('profile-equipment-save')).toBeDisabled()
    press(view, 'profile-weights-dumbbell')
    press(view, rack(25))
    expect(view.getByTestId(rack(25))).toBeChecked()
    expect(view.getByLabelText('25 pounds, pair')).toBeTruthy()
    expect(view.getByTestId('profile-weights-rack-touched')).toHaveTextContent('25 lb')
    press(view, 'profile-weights-rack-count-1')
    expect(view.getByLabelText('25 pounds, one')).toBeTruthy()
    press(view, 'profile-weights-done')
    expect(save).not.toHaveBeenCalled()
    expect(view.getByLabelText('Dumbbells, 25 lb')).toBeTruthy()

    let answer!: () => void
    save.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    press(view, 'profile-equipment-save')
    press(view, 'profile-equipment-save')
    expect(view.getByTestId('profile-weights-dumbbell')).toBeDisabled()
    await act(async () => answer())
    expect(save.mock.calls).toEqual([
      [{ homeWeights: { dumbbell: { fixed: [{ lb: 25, count: 1 }] } } }],
    ])
    expect(view.queryByTestId('profile-equipment-save')).toBeNull()

    press(view, 'reopen')
    expect(view.getByLabelText('Dumbbells, 25 lb')).toBeTruthy()
    // Taken off again, the kind is sent empty
    press(view, 'profile-weights-dumbbell')
    press(view, rack(25))
    expect(view.getByTestId('profile-weights-rack-hint')).toBeTruthy()
    press(view, 'profile-weights-done')
    await saveIt(view)
    expect(save).toHaveBeenLastCalledWith({ homeWeights: { dumbbell: { fixed: [] } } })
  })

  it('leaves the weights alone when their kind is no longer picked, or Cancel is', async () => {
    const view = render(<Profile weights={{ dumbbell: PAIRS(10) }} />)
    press(view, 'profile-weights-dumbbell')
    press(view, rack(15))
    press(view, 'profile-weights-back')
    press(view, 'profile-equipment-gear-dumbbell')
    await saveIt(view)
    expect(save.mock.calls).toEqual([[{ equipmentSetup: { mode: 'home', gear: ['kettlebell'] } }]])
    press(view, 'reopen')
    press(view, 'profile-equipment-gear-dumbbell')
    expect(view.getByLabelText('Dumbbells, 10 lb pair')).toBeTruthy()
    press(view, 'profile-equipment-cancel')
    press(view, 'reopen')
    expect(view.queryByTestId('profile-weights-dumbbell')).toBeNull()
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('fills a set under a sliding finger, and the click that ends it changes nothing', () => {
    jest.useFakeTimers()
    const view = render(<Profile />)
    press(view, 'profile-weights-dumbbell')
    const shelfY = 20
    // Moves can arrive faster than the screen draws
    act(() => {
      mockSlides.sideways.onStart({ x: 20, y: shelfY })
      mockSlides.sideways.onMove({ x: 20, y: shelfY })
      mockSlides.sideways.onMove({ x: 400, y: shelfY })
    })
    act(() => mockSlides.sideways.onMove({ x: 230, y: shelfY }))
    const reached = view.getByTestId('profile-weights-rack-touched').props.children as string
    expect(reached).toMatch(/^5–(15|20) lb$/)
    act(() => mockSlides.sideways.onEnd?.())
    press(view, rack(5))
    expect(view.getByTestId(rack(5))).toBeChecked()
    act(() => jest.advanceTimersByTime(100))
    press(view, rack(5))
    expect(view.getByTestId(rack(5))).not.toBeChecked()
  })

  it('shows kettlebells in kilograms and still saves pounds, one at a time', async () => {
    const view = render(<Profile />)
    press(view, 'profile-weights-kettlebell')
    press(view, 'profile-weights-unit-kg')
    fireEvent.press(view.getByLabelText('16 kilograms, 35 pounds'))
    expect(view.getByTestId('profile-weights-rack-touched')).toHaveTextContent('16 kg')
    // Typed in kilograms too
    press(view, 'profile-weights-rack-other')
    fireEvent.changeText(view.getByTestId('profile-weights-rack-other-field'), '24')
    press(view, 'profile-weights-rack-other-add')
    press(view, 'profile-weights-done')
    expect(view.getByLabelText('Kettlebells, 35, 53 lb')).toBeTruthy()
    // The switch is as they left it
    press(view, 'profile-weights-kettlebell')
    expect(view.getByLabelText('24 kilograms, 53 pounds, one')).toBeTruthy()
    press(view, 'profile-weights-done')
    await saveIt(view)
    expect(save).toHaveBeenCalledWith({
      homeWeights: {
        kettlebell: {
          fixed: [
            { lb: 35, count: 1 },
            { lb: 53, count: 1 },
          ],
        },
      },
    })
  })

  it('says why a typed weight can’t be added, until it is right', () => {
    const view = render(<Profile />)
    press(view, 'profile-weights-dumbbell')
    press(view, 'profile-weights-rack-other')
    const type = (text: string) =>
      fireEvent.changeText(view.getByTestId('profile-weights-rack-other-field'), text)
    type('12.3')
    expect(view.queryByTestId('profile-weights-rack-other-error')).toBeNull()
    press(view, 'profile-weights-rack-other-add')
    expect(view.getByTestId('profile-weights-rack-other-error')).toHaveTextContent(
      '1 to 200 lb, in halves.'
    )
    type('12.5')
    expect(view.queryByTestId('profile-weights-rack-other-error')).toBeNull()
    fireEvent(view.getByTestId('profile-weights-rack-other-field'), 'submitEditing')
    expect(view.getByTestId(rack(12.5))).toBeChecked()
    expect(view.queryByTestId('profile-weights-rack-other-field')).toBeNull()
  })

  it('takes a typed weight along when they tap Done instead of Add, but not a wrong one', () => {
    const view = render(<Profile />)
    const typeAndLeave = (text: string) => {
      press(view, 'profile-weights-dumbbell')
      press(view, 'profile-weights-rack-other')
      fireEvent.changeText(view.getByTestId('profile-weights-rack-other-field'), text)
      press(view, 'profile-weights-done')
    }
    typeAndLeave('250')
    expect(view.getByLabelText('Dumbbells, Add weights')).toBeTruthy()
    typeAndLeave('12.5')
    expect(view.getByLabelText('Dumbbells, 12.5 lb pair')).toBeTruthy()
  })

  it('keeps an adjustable dumbbell on Done, drops it on Remove, and forgets it on Back', () => {
    const view = render(<Profile />)
    press(view, 'profile-weights-dumbbell')
    press(view, 'profile-weights-rack-adjustable')
    const heaviest = () => view.getByTestId('profile-weights-adjustable-range-to')
    fireEvent(heaviest(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } })
    expect(view.getByTestId('profile-weights-adjustable-words')).toHaveTextContent('5–52.5 lb')
    press(view, 'profile-weights-back')
    expect(view.getByLabelText('Adjustable')).toBeTruthy()

    press(view, 'profile-weights-rack-adjustable')
    fireEvent(heaviest(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } })
    press(view, 'profile-weights-adjustable-done')
    expect(view.getByLabelText('Adjustable, 5–52.5 lb')).toBeTruthy()
    press(view, 'profile-weights-done')
    expect(view.getByLabelText('Dumbbells, 5–52.5 lb')).toBeTruthy()

    press(view, 'profile-weights-dumbbell')
    press(view, 'profile-weights-rack-adjustable')
    press(view, 'profile-weights-adjustable-remove')
    press(view, 'profile-weights-done')
    expect(view.getByLabelText('Dumbbells, Add weights')).toBeTruthy()
  })

  it('keeps the weights when a save fails, and sends them again', async () => {
    const view = render(<Profile />)
    press(view, 'profile-weights-dumbbell')
    press(view, rack(20))
    press(view, 'profile-weights-done')
    save.mockRejectedValueOnce(new Error('no'))
    await saveIt(view)
    expect(view.getByTestId('profile-equipment-error')).toBeTruthy()
    expect(view.getByLabelText('Dumbbells, 20 lb pair')).toBeTruthy()
    await saveIt(view)
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1]).toEqual(save.mock.calls[0])
    expect(view.queryByTestId('profile-equipment-save')).toBeNull()
  })

  it.each([
    [false, STILL_SAVING_SHEET],
    [true, STILL_SAVING_SHEET_OFFLINE],
  ])(
    'can be closed while it saves (offline: %s), and says so if that save fails',
    async (offline, words) => {
      jest.useFakeTimers()
      mockOffline = offline
      const view = render(<Profile />)
      press(view, 'profile-weights-dumbbell')
      press(view, rack(20))
      press(view, 'profile-weights-done')
      let fail!: (reason: Error) => void
      save.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
      press(view, 'profile-equipment-save')
      expect(view.queryByTestId('profile-equipment-slow')).toBeNull()
      act(() => jest.advanceTimersByTime(SLOW_SAVE_MS))
      expect(
        within(view.getByTestId('profile-equipment-slow')).getByText(words, { exact: false })
      ).toBeTruthy()
      press(view, 'profile-equipment-cancel')
      expect(view.queryByTestId('profile-equipment-save')).toBeNull()
      await act(async () => fail(new Error('no')))
      expect(mockTell).toHaveBeenCalledTimes(1)
      // What they picked is still there to send again
      press(view, 'reopen')
      expect(view.getByTestId('profile-equipment-error')).toBeTruthy()
      expect(view.getByLabelText('Dumbbells, 20 lb pair')).toBeTruthy()
    }
  )
})
