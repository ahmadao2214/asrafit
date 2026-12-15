import React from 'react'
import {
  Keyboard,
  Platform,
  StyleSheet,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider, Text } from 'tamagui'
import config from '../../../tamagui.config'
import { MUTED_ALPHA, sportTheme, type Scheme } from '../../../lib/sportTokens'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { ChoiceRow, Divider, FactRow, SurfaceCard, hexWithAlpha } from '../Card'
import { SystemSheet } from '../SystemSheet'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => false,
}))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']

describe('Card primitives', () => {
  it.each(SCHEMES)('Divider paints a 1px hairline in words at 0.72 opacity on %s', (scheme) => {
    const theme = sportTheme('basketball', scheme)
    const wordsHex = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex

    const { getByTestId } = render(
      <Divider sport="basketball" scheme={scheme} inset={16} testID="sys-divider" />,
      { wrapper: AllTheProviders }
    )

    const style = flatStyle(getByTestId('sys-divider', { includeHiddenElements: true }))
    expect(style.height).toBe(1)
    expect(style.backgroundColor).toBe(hexWithAlpha(wordsHex, MUTED_ALPHA))
    expect(style.marginHorizontal ?? style.marginLeft).toBe(16)
  })

  it.each(SCHEMES)(
    'SurfaceCard paints concentric container border & surface ground on %s',
    (scheme) => {
      const theme = sportTheme('soccer', scheme)
      const wordsHex = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex

      const { getByTestId } = render(
        <>
          <SurfaceCard sport="soccer" scheme={scheme} testID="instrument-card">
            <Text>Instrument</Text>
          </SurfaceCard>
          <SurfaceCard
            sport="soccer"
            scheme={scheme}
            surface="board"
            padded={false}
            testID="board-card"
          >
            <Text>Board</Text>
          </SurfaceCard>
        </>,
        { wrapper: AllTheProviders }
      )

      const instStyle = flatStyle(getByTestId('instrument-card'))
      expect(instStyle.backgroundColor).toBe(theme.instrumentBackground.hex)
      expect(instStyle.borderRadius ?? instStyle.borderTopLeftRadius).toBe(RADIUS_ROLES.container)
      expect(instStyle.borderWidth ?? instStyle.borderTopWidth).toBe(1)
      expect(instStyle.borderColor ?? instStyle.borderTopColor).toBe(
        hexWithAlpha(wordsHex, MUTED_ALPHA)
      )
      expect(instStyle.padding ?? instStyle.paddingTop).toBe(16)
      expect(instStyle.shadowOpacity).toBeUndefined()

      const boardStyle = flatStyle(getByTestId('board-card'))
      expect(boardStyle.backgroundColor).toBe(theme.boardSurface.hex)
      expect(boardStyle.padding ?? boardStyle.paddingTop).toBe(0)
    }
  )

  it('FactRow renders muted key, full-opacity value, supporting line, and tabular-nums when numericValue is true', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const wordsHex = theme.chalk.hex

    const { getByText, getByTestId } = render(
      <FactRow
        sport="basketball"
        scheme="chalkboard"
        label="Back squat"
        value="225 lb"
        supporting="Estimated 1RM"
        numericValue
        testID="fact-squat"
      />,
      { wrapper: AllTheProviders }
    )

    const rowStyle = flatStyle(getByTestId('fact-squat'))
    expect(rowStyle.minHeight).toBe(44)

    const keyStyle = flatStyle(getByText('Back squat'))
    expect(keyStyle.color).toBe(hexWithAlpha(wordsHex, MUTED_ALPHA))
    expect(keyStyle.fontSize).toBe(14)

    const supportingStyle = flatStyle(getByText('Estimated 1RM'))
    expect(supportingStyle.color).toBe(hexWithAlpha(wordsHex, MUTED_ALPHA))

    const valueNode = getByTestId('fact-squat-value')
    const valueStyle = flatStyle(valueNode)
    expect(valueStyle.color).toBe(wordsHex)
    expect(valueStyle.fontSize).toBe(16)
    expect(
      valueStyle.fontWeight === '600' || valueStyle.fontFamily === 'PlusJakartaSansSemiBold'
    ).toBe(true)
    expect(valueStyle.fontVariant).toEqual(['tabular-nums'])
  })

  it('ChoiceRow uses marker stroke/label without a filled face when selected and invokes onPress', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const wordsHex = theme.chalk.hex
    const onPress = jest.fn()

    const { getByTestId, rerender } = render(
      <ChoiceRow
        sport="basketball"
        scheme="chalkboard"
        label="4 days"
        supporting="Balanced strength and speed"
        selected={false}
        onPress={onPress}
        testID="choice-4"
      />,
      { wrapper: AllTheProviders }
    )

    const row = getByTestId('choice-4')
    expect(row.props.accessibilityRole).toBe('radio')
    expect(row.props.accessibilityState).toMatchObject({ selected: false, disabled: false })
    expect(
      row.props['aria-checked'] ??
        row.props.accessibilityState?.checked ??
        row.props.accessibilityState?.selected
    ).toBe(false)

    const unselectedStyle = flatStyle(row)
    expect(unselectedStyle.minHeight).toBe(48)
    expect(unselectedStyle.borderRadius ?? unselectedStyle.borderTopLeftRadius).toBe(
      RADIUS_ROLES.container
    )
    expect(unselectedStyle.borderWidth ?? unselectedStyle.borderTopWidth).toBe(1)
    expect(unselectedStyle.borderColor ?? unselectedStyle.borderTopColor).toBe(
      hexWithAlpha(wordsHex, MUTED_ALPHA)
    )
    expect(unselectedStyle.backgroundColor).toBe('transparent')
    expect(flatStyle(getByTestId('choice-4-label')).color).toBe(wordsHex)

    fireEvent.press(row)
    expect(onPress).toHaveBeenCalledTimes(1)

    rerender(
      <ChoiceRow
        sport="basketball"
        scheme="chalkboard"
        label="4 days"
        supporting="Balanced strength and speed"
        selected
        onPress={onPress}
        testID="choice-4"
      />
    )

    const selectedRow = getByTestId('choice-4')
    expect(selectedRow.props.accessibilityState).toMatchObject({ selected: true, disabled: false })
    expect(
      selectedRow.props['aria-checked'] ??
        selectedRow.props.accessibilityState?.checked ??
        selectedRow.props.accessibilityState?.selected
    ).toBe(true)

    const selectedStyle = flatStyle(selectedRow)
    expect(selectedStyle.borderWidth ?? selectedStyle.borderTopWidth).toBe(2)
    expect(selectedStyle.borderColor ?? selectedStyle.borderTopColor).toBe(theme.marker.hex)
    expect(selectedStyle.backgroundColor).toBe('transparent')

    const labelStyle = flatStyle(getByTestId('choice-4-label'))
    expect(labelStyle.color).toBe(theme.marker.hex)
    expect(labelStyle.fontWeight === '700' || labelStyle.fontFamily === 'PlusJakartaSansBold').toBe(
      true
    )

    const indicatorStyle = flatStyle(
      getByTestId('choice-4-indicator', { includeHiddenElements: true })
    )
    expect(indicatorStyle.borderColor ?? indicatorStyle.borderTopColor).toBe(theme.marker.hex)
    expect(
      flatStyle(getByTestId('choice-4-dot', { includeHiddenElements: true })).backgroundColor
    ).toBe(theme.marker.hex)
  })

  it('ChoiceRow on web presses once while Space is held', () => {
    const os = Platform.OS
    const scope = globalThis as { HTMLElement?: unknown }
    const element = scope.HTMLElement
    Platform.OS = 'web'
    scope.HTMLElement = class {}
    try {
      const onPress = jest.fn()
      const { getByTestId } = render(
        <ChoiceRow
          sport="basketball"
          scheme="whiteboard"
          label="No set season"
          selected={false}
          onPress={onPress}
          testID="held-choice"
        />,
        { wrapper: AllTheProviders }
      )
      const preventDefault = jest.fn()
      const { onKeyDown } = getByTestId('held-choice').props
      onKeyDown({ key: ' ', repeat: false, preventDefault })
      onKeyDown({ key: ' ', repeat: true, preventDefault })
      expect(onPress).toHaveBeenCalledTimes(1)
      // The repeat still may not scroll the page
      expect(preventDefault).toHaveBeenCalledTimes(2)
    } finally {
      Platform.OS = os
      scope.HTMLElement = element
    }
  })

  it('ChoiceRow ignores press when disabled', () => {
    const onPress = jest.fn()
    const { getByTestId } = render(
      <ChoiceRow
        sport="basketball"
        scheme="whiteboard"
        label="5 days"
        selected={false}
        disabled
        onPress={onPress}
        testID="choice-disabled"
      />,
      { wrapper: AllTheProviders }
    )

    const row = getByTestId('choice-disabled')
    expect(row.props.accessibilityState).toMatchObject({ selected: false, disabled: true })
    fireEvent.press(row)
    expect(onPress).not.toHaveBeenCalled()
  })
})

describe('SystemSheet', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it.each(SCHEMES)(
    'renders title, children, instrument ground, 0.72 scrim, and 0.4 grab handle on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const wordsHex = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
      const scrimBase = scheme === 'chalkboard' ? theme.instrumentBackground.hex : theme.ink.hex

      const { getByText, getByTestId, getAllByTestId } = render(
        <SystemSheet
          open
          onOpenChange={jest.fn()}
          sport="basketball"
          scheme={scheme}
          title="Edit set"
          testID="sys-sheet"
        >
          <Text>Set body content</Text>
        </SystemSheet>,
        { wrapper: AllTheProviders }
      )

      const dialogNode = getByTestId('sys-sheet-dialog')
      expect(dialogNode.props.role).toBe('dialog')
      expect(dialogNode.props['aria-label']).toBe('Edit set')

      const titleNode = getByTestId('sys-sheet-title')
      expect(titleNode.props.accessibilityRole).toBe('header')
      expect(getByText('Edit set')).toBeTruthy()
      expect(getByText('Set body content')).toBeTruthy()

      const frameStyle: ViewStyle & TextStyle =
        getAllByTestId('sys-sheet-frame')
          .map(flatStyle)
          .find((s) => s.backgroundColor !== undefined) ?? {}
      expect(frameStyle.backgroundColor).toBe(theme.instrumentBackground.hex)
      expect(frameStyle.borderTopLeftRadius).toBe(RADIUS_ROLES.sheet)
      expect(frameStyle.borderTopRightRadius).toBe(RADIUS_ROLES.sheet)

      const overlayStyle: ViewStyle & TextStyle =
        getAllByTestId('sys-sheet-overlay')
          .map(flatStyle)
          .find((s) => s.backgroundColor !== undefined) ?? {}
      expect(overlayStyle.backgroundColor).toBe(hexWithAlpha(scrimBase, MUTED_ALPHA))

      const handleStyle = flatStyle(
        getByTestId('sys-sheet-handle', { includeHiddenElements: true })
      )
      expect(handleStyle.width).toBe(36)
      expect(handleStyle.height).toBe(4)
      expect(handleStyle.backgroundColor).toBe(hexWithAlpha(wordsHex, 0.4))

      const scrollNode = getByTestId('sys-sheet-scroll')
      expect(scrollNode.props.keyboardShouldPersistTaps).toBe('handled')

      const contentStyle = flatStyle(getByTestId('sys-sheet-content'))
      expect(contentStyle.paddingBottom).toBe(34 + 16)
    }
  )

  it('does not render body when closed', () => {
    const { queryByText } = render(
      <SystemSheet
        open={false}
        onOpenChange={jest.fn()}
        sport="basketball"
        scheme="chalkboard"
        title="Hidden sheet"
        testID="closed-sheet"
      >
        <Text>Hidden body</Text>
      </SystemSheet>,
      { wrapper: AllTheProviders }
    )

    expect(queryByText('Hidden sheet')).toBeNull()
    expect(queryByText('Hidden body')).toBeNull()
  })

  it('attaches Keyboard listeners on native, handles keyboard events, and cleans up on unmount', () => {
    expect(Platform.OS).not.toBe('web')

    const listeners: Record<string, () => void> = {}
    const showRemove = jest.fn()
    const hideRemove = jest.fn()

    const addListenerSpy = jest.spyOn(Keyboard, 'addListener').mockImplementation((event, cb) => {
      listeners[event] = cb as () => void
      return {
        remove: event === 'keyboardDidShow' ? showRemove : hideRemove,
      } as ReturnType<typeof Keyboard.addListener>
    })

    const { unmount } = render(
      <SystemSheet
        open
        onOpenChange={jest.fn()}
        sport="basketball"
        scheme="chalkboard"
        title="Keyboard sheet"
        testID="kb-sheet"
      >
        <Text>Editable field</Text>
      </SystemSheet>,
      { wrapper: AllTheProviders }
    )

    expect(addListenerSpy).toHaveBeenCalledWith('keyboardDidShow', expect.any(Function))
    expect(addListenerSpy).toHaveBeenCalledWith('keyboardDidHide', expect.any(Function))

    act(() => {
      listeners.keyboardDidShow?.()
    })
    act(() => {
      listeners.keyboardDidHide?.()
    })

    unmount()
    expect(showRemove).toHaveBeenCalledTimes(1)
    expect(hideRemove).toHaveBeenCalledTimes(1)
  })
})
