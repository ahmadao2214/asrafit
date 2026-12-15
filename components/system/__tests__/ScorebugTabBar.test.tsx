import React from 'react'
import { Animated, StyleSheet } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { MUTED_ALPHA, phaseMarker, sportTheme } from '../../../lib/sportTokens'
import { Scorebug, WIPE_FAST_MS, WIPE_MS } from '../Scorebug'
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

describe('Scorebug', () => {
  beforeEach(() => {
    mockReducedMotion.value = false
  })

  it('reads the week alone: WEEK in the words, the number in the marker, no phase, no box', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const onPress = jest.fn()
    const { getByText, getByTestId, queryByText, queryByTestId } = render(
      <Scorebug sport="basketball" scheme="chalkboard" week={4} onPress={onPress} testID="bug" />,
      { wrapper: AllTheProviders }
    )

    expect(getByText('WEEK', { includeHiddenElements: true })).toBeTruthy()
    expect(getByText('4', { includeHiddenElements: true })).toBeTruthy()
    expect(flatStyle(getByText('WEEK', { includeHiddenElements: true })).color).toBe(
      theme.chalk.hex
    )
    expect(flatStyle(getByText('WEEK', { includeHiddenElements: true })).opacity).toBe(MUTED_ALPHA)
    // The phase lives on Program's slider and week card, not here.
    expect(queryByText('PHASE')).toBeNull()
    expect(queryByText(/Build|Train|Sharpen/)).toBeNull()
    expect(queryByTestId('bug-phase')).toBeNull()
    // No season slot: season length and the first-game date are undecided.
    expect(queryByText('SEASON')).toBeNull()
    expect(queryByText('1ST GAME')).toBeNull()

    const weekStyle = flatStyle(getByTestId('bug-week-value', { includeHiddenElements: true }))
    expect(weekStyle.color).toBe(theme.marker.hex)
    expect(weekStyle.fontFamily).toBe('BarlowCondensedBold')
    expect(weekStyle.fontVariant).toEqual(['tabular-nums'])
    // The label and the number share a baseline
    expect(flatStyle(getByTestId('bug-week', { includeHiddenElements: true })).alignItems).toBe(
      'baseline'
    )

    // No box: no border, no fill of its own; 44pt tall, as on Program
    const surfaceStyle = flatStyle(getByTestId('bug-surface', { includeHiddenElements: true }))
    expect(surfaceStyle.borderWidth ?? 0).toBe(0)
    expect(surfaceStyle.backgroundColor).toBeUndefined()
    expect(surfaceStyle.minHeight).toBe(44)

    const pressable = getByTestId('bug')
    expect(pressable.props.accessibilityRole).toBe('button')
    expect(pressable.props.accessibilityLabel).toBe('Week 4. Open Program.')
    expect(flatStyle(pressable).minHeight).toBe(44)
    expect(flatStyle(pressable).alignSelf).toBe('flex-start')
    expect(getByTestId('bug-chevron', { includeHiddenElements: true })).toBeTruthy()

    fireEvent.press(pressable)
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('reads as one summary when it does nothing, with no chevron, at the same height', () => {
    const theme = sportTheme('basketball', 'whiteboard')
    const { getByText, getByTestId, queryByTestId } = render(
      <Scorebug sport="basketball" scheme="whiteboard" week={11} testID="bug-summary" />,
      { wrapper: AllTheProviders }
    )

    expect(getByText('11')).toBeTruthy()
    expect(flatStyle(getByText('WEEK')).color).toBe(theme.ink.hex)
    const summary = getByTestId('bug-summary')
    expect(summary.props.accessibilityRole).toBe('summary')
    expect(summary.props.accessibilityLabel).toBe('Week 11.')
    expect(flatStyle(summary).minHeight).toBe(44)
    expect(queryByTestId('bug-summary-chevron', { includeHiddenElements: true })).toBeNull()
  })
})

describe('Scorebug on Program (alive)', () => {
  beforeEach(() => {
    mockReducedMotion.value = false
  })

  it('colours the numeral with the phase marker, or the words at 0.72 when locked', () => {
    const theme = sportTheme('soccer', 'whiteboard')
    const { getByTestId, rerender } = render(
      <Scorebug sport="soccer" scheme="whiteboard" week={2} phase="Build" testID="bug" />,
      { wrapper: AllTheProviders }
    )
    expect(flatStyle(getByTestId('bug-week-value')).color).toBe(
      phaseMarker('soccer', 'whiteboard', 'Build').hex
    )
    rerender(
      <Scorebug sport="soccer" scheme="whiteboard" week={6} phase="Train" locked testID="bug" />
    )
    const locked = flatStyle(getByTestId('bug-week-value'))
    expect(locked.color).toBe(theme.ink.hex)
    expect(locked.opacity).toBe(MUTED_ALPHA)
  })

  it('wipes from the old number to the new one, and not under Reduce Motion or for a step', () => {
    const props = {
      sport: 'basketball',
      scheme: 'chalkboard' as const,
      phase: 'Build' as const,
      testID: 'bug',
    }
    const { getByTestId, queryByTestId, rerender } = render(<Scorebug {...props} week={3} />, {
      wrapper: AllTheProviders,
    })
    expect(queryByTestId('bug-week-value-leaving', { includeHiddenElements: true })).toBeNull()
    rerender(<Scorebug {...props} week={4} />)
    // The old number is still there, hidden from the reader, under the slash
    const leaving = getByTestId('bug-week-value-leaving', { includeHiddenElements: true })
    expect(leaving).toHaveTextContent('3')
    expect(getByTestId('bug-week-value-slash', { includeHiddenElements: true })).toBeTruthy()
    expect(getByTestId('bug-week-value')).toHaveTextContent('4')

    // A keyboard or reader step: no wipe
    rerender(<Scorebug {...props} week={5} instant />)
    expect(queryByTestId('bug-week-value-leaving', { includeHiddenElements: true })).toBeNull()

    mockReducedMotion.value = true
    rerender(<Scorebug {...props} week={6} />)
    expect(queryByTestId('bug-week-value-leaving', { includeHiddenElements: true })).toBeNull()
    expect(getByTestId('bug-week-value')).toHaveTextContent('6')
  })

  it('wipes leaving this week and coming back: one tree, button or not, clipped to the digits', () => {
    const base = { sport: 'basketball', scheme: 'chalkboard' as const, testID: 'bug' }
    const home = jest.fn()
    const { getByTestId, rerender } = render(<Scorebug {...base} week={4} phase="Build" />, {
      wrapper: AllTheProviders,
    })
    const leaving = () => getByTestId('bug-week-value-leaving', { includeHiddenElements: true })
    // Week 4 (a summary) to locked week 5 (a button home): the numeral stays mounted and wipes
    rerender(
      <Scorebug
        {...base}
        week={5}
        phase="Train"
        locked
        onPress={home}
        actionLabel="Back to this week."
        chevron={false}
      />
    )
    expect(leaving()).toHaveTextContent('4')
    expect(getByTestId('bug').props.accessibilityLabel).toBe('Week 5. Back to this week.')
    // The new number writes in locked: the words at 0.72
    const theme = sportTheme('basketball', 'chalkboard')
    expect(flatStyle(getByTestId('bug-week-value', { includeHiddenElements: true })).color).toBe(
      theme.chalk.hex
    )
    expect(flatStyle(getByTestId('bug-week-value', { includeHiddenElements: true })).opacity).toBe(
      MUTED_ALPHA
    )
    // And home again: wipes back
    rerender(<Scorebug {...base} week={4} phase="Build" />)
    expect(leaving()).toHaveTextContent('5')
    expect(getByTestId('bug').props.accessibilityRole).toBe('summary')
    // The numeral's host is the same instance throughout: nothing above it changed element
    const stage = getByTestId('bug-week-value-stage', { includeHiddenElements: true })
    rerender(<Scorebug {...base} week={5} phase="Train" locked onPress={home} />)
    expect(getByTestId('bug-week-value-stage', { includeHiddenElements: true })).toBe(stage)
    expect(leaving()).toHaveTextContent('4')
    rerender(<Scorebug {...base} week={4} phase="Build" />)
    expect(getByTestId('bug-week-value-stage', { includeHiddenElements: true })).toBe(stage)
    expect(leaving()).toHaveTextContent('5')
    // The readout keeps one role either way; the button is a sibling over it
    rerender(<Scorebug {...base} week={4} phase="Build" onPress={home} />)
    expect(
      getByTestId('bug-surface', { includeHiddenElements: true }).props.accessibilityRole
    ).toBe('summary')
    expect(getByTestId('bug').props.accessibilityRole).toBe('button')
    rerender(<Scorebug {...base} week={4} phase="Build" />)
    // The stage clips the slash and its flecks to the digits
    expect(
      flatStyle(getByTestId('bug-week-value-stage', { includeHiddenElements: true })).overflow
    ).toBe('hidden')
  })

  it('stays inside 300ms, and goes back to this week from a button with no chevron', () => {
    expect(WIPE_MS).toBeLessThan(300)
    expect(WIPE_FAST_MS).toBeLessThan(WIPE_MS)
    const onPress = jest.fn()
    const { getByTestId, queryByTestId, queryByText } = render(
      <Scorebug
        sport="basketball"
        scheme="chalkboard"
        week={7}
        phase="Sharpen"
        locked
        onPress={onPress}
        actionLabel="Back to this week."
        chevron={false}
        testID="bug"
      />,
      { wrapper: AllTheProviders }
    )
    expect(getByTestId('bug').props.accessibilityLabel).toBe('Week 7. Back to this week.')
    expect(queryByTestId('bug-chevron', { includeHiddenElements: true })).toBeNull()
    // No phase badge: the ruler and the week card own the phase
    expect(queryByText(/Build|Train|Sharpen/i)).toBeNull()
    fireEvent.press(getByTestId('bug'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})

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
