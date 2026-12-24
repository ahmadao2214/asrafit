import { renderHook } from '@testing-library/react-native'
import { Platform } from 'react-native'
import { useHiddenLayer } from '../useHiddenLayer'

describe('useHiddenLayer', () => {
  const { OS } = Platform
  afterEach(() => {
    Platform.OS = OS
  })

  it('keeps the Tab key out on web while a dialog is open (regression)', () => {
    Platform.OS = 'web'
    const node = { setAttribute: jest.fn(), removeAttribute: jest.fn() }
    const view = renderHook(({ hidden }: { hidden: boolean }) => useHiddenLayer(hidden), {
      initialProps: { hidden: false },
    })
    ;(view.result.current.ref as { current: unknown }).current = node
    view.rerender({ hidden: true })
    expect(node.setAttribute).toHaveBeenCalledWith('inert', '')
    expect(node.removeAttribute).not.toHaveBeenCalled()
    view.rerender({ hidden: false })
    expect(node.removeAttribute).toHaveBeenCalledWith('inert')
  })

  it('hides the layer from screen readers and presses, and never folds it away', () => {
    const props = (hidden: boolean) => renderHook(() => useHiddenLayer(hidden)).result.current
    expect(props(true)).toMatchObject({
      collapsable: false,
      'aria-hidden': true,
      importantForAccessibility: 'no-hide-descendants',
      accessibilityElementsHidden: true,
      pointerEvents: 'none',
    })
    expect(props(false)).toMatchObject({ collapsable: false, pointerEvents: 'auto' })
  })
})
