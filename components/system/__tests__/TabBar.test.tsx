import React from 'react'
import { Animated, StyleSheet } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { MUTED_ALPHA, phaseMarker, sportTheme } from '../../../lib/sportTokens'
import { selectionFeedback } from '../../../lib/haptics'
import { SYSTEM_TABS, TAB_ACTIVATE, TabBar, resetTabActivation } from '../TabBar'

jest.mock('../../../lib/haptics', () => ({ selectionFeedback: jest.fn() }))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

const mockReducedMotion = { value: false as boolean | null }
jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion.value,
}))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): Record<string, unknown> {
  return (StyleSheet.flatten(node.props.style as never) ?? {}) as Record<string, unknown>
}

describe('TabBar', () => {
  it('exposes the 4 system tabs in order', () => {
    expect([...SYSTEM_TABS]).toEqual(['today', 'program', 'history', 'profile'])
  })

  it('renders all 4 tabs, styles active with marker, fires onSelect, and carries no opaque fill', () => {
    const onSelect = jest.fn()
    const theme = sportTheme('basketball', 'chalkboard')
    const { getByText, getByTestId } = render(
      <TabBar activeTab="today" onSelect={onSelect} sport="basketball" scheme="chalkboard" />,
      { wrapper: AllTheProviders }
    )

    expect(getByText('Today')).toBeTruthy()
    expect(getByText('Program')).toBeTruthy()
    expect(getByText('History')).toBeTruthy()
    expect(getByText('Profile')).toBeTruthy()

    const bar = getByTestId('tab-bar')
    const barStyle = flatStyle(bar)
    expect(barStyle.backgroundColor).toBe('transparent')
    expect(barStyle.borderTopWidth).toBe(1)
    expect(String(barStyle.borderTopColor)).toMatch(/^rgba\(\d+, \d+, \d+, 0\.72\)$/)
    expect(barStyle.paddingBottom).toBe(34)

    const todayTab = getByTestId('tab-today')
    expect(todayTab.props.accessibilityRole).toBe('tab')
    expect(todayTab.props.accessibilityState).toEqual({ selected: true })
    expect(todayTab.props['aria-selected'] ?? todayTab.props.accessibilityState?.selected).toBe(
      true
    )

    const todayLabelStyle = flatStyle(getByTestId('tab-today-label'))
    expect(todayLabelStyle.color).toBe(theme.marker.hex)
    expect(
      todayLabelStyle.fontWeight === '700' || todayLabelStyle.fontFamily === 'PlusJakartaSansBold'
    ).toBe(true)
    expect(todayLabelStyle.opacity).toBe(1)

    const programTab = getByTestId('tab-program')
    expect(programTab.props.accessibilityState).toEqual({ selected: false })
    expect(programTab.props['aria-selected'] ?? programTab.props.accessibilityState?.selected).toBe(
      false
    )

    const programLabelStyle = flatStyle(getByTestId('tab-program-label'))
    expect(programLabelStyle.color).toBe(theme.chalk.hex)
    expect(
      programLabelStyle.fontWeight === '500' ||
        programLabelStyle.fontFamily === 'PlusJakartaSansMedium'
    ).toBe(true)
    expect(programLabelStyle.opacity).toBe(MUTED_ALPHA)

    fireEvent.press(programTab)
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect).toHaveBeenCalledWith('program')
  })

  it('uses ink for inactive tabs on whiteboard', () => {
    const theme = sportTheme('soccer', 'whiteboard')
    const { getByTestId } = render(
      <TabBar activeTab="history" onSelect={jest.fn()} sport="soccer" scheme="whiteboard" />,
      { wrapper: AllTheProviders }
    )

    expect(flatStyle(getByTestId('tab-history-label')).color).toBe(theme.marker.hex)
    expect(flatStyle(getByTestId('tab-profile-label')).color).toBe(theme.ink.hex)
    expect(flatStyle(getByTestId('tab-profile-label')).opacity).toBe(MUTED_ALPHA)
  })
})

describe('TabBar activation', () => {
  let timing: jest.SpyInstance
  const bar = (activeTab: 'today' | 'program', onSelect = jest.fn()) => (
    <TabBar activeTab={activeTab} onSelect={onSelect} sport="basketball" scheme="chalkboard" />
  )

  beforeEach(() => {
    resetTabActivation()
    mockReducedMotion.value = false
    jest.mocked(selectionFeedback).mockClear()
    timing = jest.spyOn(Animated, 'timing')
  })
  afterEach(() => {
    timing.mockRestore()
    jest.restoreAllMocks()
  })

  it("settles the new tab's icon in with a short ease-out, and gives one selection tap", () => {
    const onSelect = jest.fn()
    const rendered = render(bar('today', onSelect), { wrapper: AllTheProviders })
    fireEvent.press(rendered.getByTestId('tab-program'))
    expect(onSelect).toHaveBeenCalledWith('program')
    expect(selectionFeedback).toHaveBeenCalledTimes(1)
    expect(timing).toHaveBeenCalledTimes(1)
    const config = timing.mock.calls[0][1] as Animated.TimingAnimationConfig
    expect(config.toValue).toBe(1)
    expect(config.duration).toBe(TAB_ACTIVATE.ms)
    expect(config.duration).toBeLessThanOrEqual(250)
    // No overshoot: the ease ends at 1 and never passes it
    const ease = config.easing as (t: number) => number
    for (let t = 0; t <= 1; t += 0.05) expect(ease(t)).toBeLessThanOrEqual(1.0001)
    expect(TAB_ACTIVATE.fromScale).toBeGreaterThan(0.8)
    expect(TAB_ACTIVATE.fromScale).toBeLessThan(1)
  })

  it('keeps an inactive icon muted and still, and the active one in full', () => {
    const rendered = render(bar('today'), { wrapper: AllTheProviders })
    const icon = (id: string) =>
      flatStyle(rendered.getByTestId(`tab-${id}-icon`, { includeHiddenElements: true }))
    const motion = (id: string) =>
      flatStyle(rendered.getByTestId(`tab-${id}-icon-motion`, { includeHiddenElements: true }))
    expect(icon('today').opacity).toBe(1)
    expect(motion('today').opacity).toBe(1)
    expect(motion('today').transform).toEqual([{ scale: 1 }])
    // The muted state is a plain style on the outer view; the motion view rests at full
    expect(icon('program').opacity).toBe(MUTED_ALPHA)
    expect(motion('program').opacity).toBe(1)
    expect(motion('program').transform).toEqual([{ scale: 1 }])
  })

  it('mutes an icon again when its tab goes inactive, without swapping the animated view', () => {
    const rendered = render(bar('program'), { wrapper: AllTheProviders })
    const node = (id: string) =>
      rendered.getByTestId(`tab-${id}-icon`, { includeHiddenElements: true })
    expect(flatStyle(node('program')).opacity).toBe(1)
    rendered.rerender(bar('today'))
    expect(flatStyle(node('program')).opacity).toBe(MUTED_ALPHA)
    expect(flatStyle(node('today')).opacity).toBe(1)
  })

  it('does nothing extra when the active tab is tapped again', () => {
    const onSelect = jest.fn()
    const rendered = render(bar('program', onSelect), { wrapper: AllTheProviders })
    fireEvent.press(rendered.getByTestId('tab-program'))
    expect(onSelect).toHaveBeenCalledWith('program')
    expect(selectionFeedback).not.toHaveBeenCalled()
    expect(timing).not.toHaveBeenCalled()
  })

  it('just switches under Reduce Motion: no animation, the icon at full size', () => {
    mockReducedMotion.value = true
    const rendered = render(bar('today'), { wrapper: AllTheProviders })
    fireEvent.press(rendered.getByTestId('tab-program'))
    expect(timing).not.toHaveBeenCalled()
    expect(selectionFeedback).toHaveBeenCalledTimes(1)
    rendered.rerender(bar('program'))
    const icon = flatStyle(
      rendered.getByTestId('tab-program-icon', { includeHiddenElements: true })
    )
    const motion = flatStyle(
      rendered.getByTestId('tab-program-icon-motion', { includeHiddenElements: true })
    )
    expect(icon.opacity).toBe(1)
    expect(motion.opacity).toBe(1)
    expect(motion.transform).toEqual([{ scale: 1 }])
  })

  it("plays on a bar that mounts just after the tap (a screen's own bar on its first visit), not later", () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(10_000)
    const today = render(bar('today'), { wrapper: AllTheProviders })
    fireEvent.press(today.getByTestId('tab-program'))
    const calls = timing.mock.calls.length
    now.mockReturnValue(10_100)
    render(bar('program'), { wrapper: AllTheProviders })
    expect(timing.mock.calls.length).toBe(calls + 1)
    now.mockReturnValue(11_000)
    render(bar('program'), { wrapper: AllTheProviders })
    expect(timing.mock.calls.length).toBe(calls + 1)
  })
})
