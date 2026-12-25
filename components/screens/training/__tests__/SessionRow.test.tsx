import React from 'react'
import { StyleSheet, type ViewStyle } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

import { MAX_FONT_SCALE, SystemThemeProvider, TextScalePreview } from '../../../system'
import { SessionRow } from '../WorkoutDetailScreen'

const LONG = {
  title: '90/90 Hip Stretch',
  supporting: 'Bodyweight',
  value: '1 × 30s each side',
  valueLabel: '1 set of 30 seconds each side',
}

function renderRow({
  scale = 1,
  ...props
}: Partial<Parameters<typeof SessionRow>[0]> & { scale?: number } = {}) {
  return render(
    <TamaguiProvider config={config}>
      <TextScalePreview scale={scale}>
        <SystemThemeProvider sport="basketball" scheme="whiteboard">
          <SessionRow {...LONG} grip={false} testID="row" {...props} />
        </SystemThemeProvider>
      </TextScalePreview>
    </TamaguiProvider>
  )
}

const flat = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as ViewStyle) ?? {}

/** The room the title and note ask for before the amount may sit beside them. */
function wordsBasis(rendered: ReturnType<typeof renderRow>) {
  const column = rendered.getByTestId('row-words').children[0]
  if (typeof column === 'string') throw new Error('The words are not in a column')
  return flat(column).flexBasis as number
}

/*
 * Jest draws no layout, so these widths (points, at 1×) come from the app's font.
 * On a 360 pt phone the words and the amount share 206 pt beside the picture and
 * its gap, 204 while reordering.
 */
const ROOM = 204
const GAP = 12
const LONGEST_WORD = 109 // "Conventional", in the title's 16 pt SemiBold
const fitsBeside = (basis: number, amount: number, scale: number) =>
  basis + GAP + amount * Math.min(scale, MAX_FONT_SCALE.heading) <= ROOM

describe('SessionRow (#447)', () => {
  it.each([
    [false, 1],
    [false, 1.3],
    [true, 1],
    [true, 1.3],
  ])('lets a long amount wrap under whole words (reordering: %s, text %s×)', (grip, scale) => {
    const rendered = renderRow({ grip, scale })
    expect(flat(rendered.getByTestId('row-words')).flexWrap).toBe('wrap')
    const basis = wordsBasis(rendered)
    expect(basis).toBeGreaterThanOrEqual(LONGEST_WORD * scale)
    // "1 × 30s each side" goes under; "2 × 12" and "2 × 30s" stay beside until the text is large
    expect(fitsBeside(basis, 142, scale)).toBe(false)
    expect(fitsBeside(basis, 47, scale)).toBe(scale === 1)
    expect(fitsBeside(basis, 62, scale)).toBe(scale === 1)
    // Nothing is cut short to fit
    for (const text of [LONG.title, LONG.supporting, LONG.value]) {
      expect(rendered.getByText(text).props.numberOfLines).toBeUndefined()
    }
  })

  it('stops widening the words once their text stops growing', () => {
    expect(wordsBasis(renderRow({ scale: 3 }))).toBe(
      wordsBasis(renderRow({ scale: MAX_FONT_SCALE.running }))
    )
  })

  it('keeps "Needs" with its first word, except in large text, where a word would split', () => {
    const note = (scale: number) =>
      renderRow({ scale, supporting: '30 lb · Needs dumbbells or kettlebell' }).getByTestId(
        'row-supporting'
      ).props.children
    expect(note(1)).toBe('30 lb · Needs\u00a0dumbbells or kettlebell')
    expect(note(1.5)).toBe('30 lb · Needs dumbbells or kettlebell')
  })

  it('stays one button that reads the name, the amount in words, then the note', () => {
    const onPress = jest.fn()
    const { getAllByRole } = renderRow({ onPress })
    const buttons = getAllByRole('button')
    expect(buttons).toHaveLength(1)
    expect(buttons[0].props.accessibilityLabel).toBe(
      '90/90 Hip Stretch, 1 set of 30 seconds each side, Bodyweight'
    )
    fireEvent.press(buttons[0])
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('while reordering, reads the same but only the grip is a button', () => {
    const { getAllByRole, getByLabelText } = renderRow({ grip: true })
    expect(getAllByRole('button').map((node) => node.props.accessibilityLabel)).toEqual([
      'Reorder 90/90 Hip Stretch',
    ])
    expect(
      getByLabelText('90/90 Hip Stretch, 1 set of 30 seconds each side, Bodyweight')
    ).toBeTruthy()
  })
})
