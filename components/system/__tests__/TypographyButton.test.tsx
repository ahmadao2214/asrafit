import React from 'react'
import { StyleSheet } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import type { ReactTestInstance } from 'react-test-renderer'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { sportTheme } from '../../../lib/sportTokens'
import { TYPE_SCALE } from '../../../lib/typeScale'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import { waitBarSpan } from '../../loading/WaitBar'
import {
  DIVIDER_OPACITY,
  GRAB_OPACITY,
  hexWithAlpha,
  MUTED_OPACITY,
  SCRIM_OPACITY,
  systemRoles,
  SystemThemeProvider,
  useSystemRoles,
} from '../tokens'
import {
  Body,
  Caption,
  Display,
  LabelCaption,
  numeric,
  Overline,
  OVERLINE_LETTER_SPACING,
  SectionTitle,
  Supporting,
  Title,
} from '../Typography'
import { ActionButton, TextAction } from '../Button'

const HIDDEN = { includeHiddenElements: true }

jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: jest.fn(() => false),
}))

const mockUseReducedMotion = useReducedMotion as jest.MockedFunction<typeof useReducedMotion>

function AllTheProviders({ children }: { children: React.ReactNode }) {
  return <TamaguiProvider config={config}>{children}</TamaguiProvider>
}

describe('components/system/tokens', () => {
  it('computes all roles strictly from sportTheme for chalkboard and whiteboard', () => {
    const chalkTheme = sportTheme('basketball', 'chalkboard')
    const chalkRoles = systemRoles('basketball', 'chalkboard')

    expect(chalkRoles.words).toBe(chalkTheme.chalk.hex)
    expect(chalkRoles.buttonFace).toBe(chalkTheme.button.hex)
    expect(chalkRoles.buttonLabel).toBe(chalkTheme.ink.hex)
    expect(chalkRoles.marker).toBe(chalkTheme.marker.hex)
    expect(chalkRoles.boardSurface).toBe(chalkTheme.boardSurface.hex)
    expect(chalkRoles.instrumentBackground).toBe(chalkTheme.instrumentBackground.hex)
    expect(chalkRoles.scrimColor).toBe(chalkTheme.instrumentBackground.hex)
    expect(chalkRoles.buttonFace).not.toBe(chalkTheme.marker.hex)

    const whiteTheme = sportTheme('soccer', 'whiteboard')
    const whiteRoles = systemRoles('soccer', 'whiteboard')

    expect(whiteRoles.words).toBe(whiteTheme.ink.hex)
    expect(whiteRoles.buttonFace).toBe(whiteTheme.button.hex)
    expect(whiteRoles.buttonLabel).toBe(whiteTheme.chalk.hex)
    expect(whiteRoles.marker).toBe(whiteTheme.marker.hex)
    expect(whiteRoles.boardSurface).toBe(whiteTheme.boardSurface.hex)
    expect(whiteRoles.instrumentBackground).toBe(whiteTheme.instrumentBackground.hex)
    expect(whiteRoles.scrimColor).toBe(whiteTheme.ink.hex)
  })

  it('exports exact DESIGN.md opacity constants', () => {
    expect(MUTED_OPACITY).toBe(0.72)
    expect(DIVIDER_OPACITY).toBe(0.72)
    expect(SCRIM_OPACITY).toBe(0.72)
    expect(GRAB_OPACITY).toBe(0.4)
  })

  it('converts role hex tokens to rgba strings via hexWithAlpha', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const raw = theme.chalk.hex.slice(1)
    const r = Number.parseInt(raw.slice(0, 2), 16)
    const g = Number.parseInt(raw.slice(2, 4), 16)
    const b = Number.parseInt(raw.slice(4, 6), 16)

    expect(hexWithAlpha(theme.chalk.hex, MUTED_OPACITY)).toBe(`rgba(${r}, ${g}, ${b}, 0.72)`)
    expect(hexWithAlpha(theme.chalk.hex, 2)).toBe(`rgba(${r}, ${g}, ${b}, 1)`)
    expect(hexWithAlpha(theme.chalk.hex, -0.5)).toBe(`rgba(${r}, ${g}, ${b}, 0)`)
  })

  it('provides context roles via SystemThemeProvider and defaults to basketball chalkboard', () => {
    let captured = systemRoles('soccer', 'whiteboard')
    function Probe({ sport, scheme }: { sport?: string; scheme?: 'chalkboard' | 'whiteboard' }) {
      const roles = useSystemRoles({ sport, scheme })
      React.useEffect(() => {
        captured = roles
      }, [roles])
      return null
    }

    render(<Probe />, { wrapper: AllTheProviders })
    expect(captured.sport).toBe('basketball')
    expect(captured.scheme).toBe('chalkboard')

    render(
      <SystemThemeProvider sport="soccer" scheme="whiteboard">
        <Probe />
      </SystemThemeProvider>,
      { wrapper: AllTheProviders }
    )
    expect(captured.sport).toBe('soccer')
    expect(captured.scheme).toBe('whiteboard')
    expect(captured.marker).toBe(sportTheme('soccer', 'whiteboard').marker.hex)

    render(
      <SystemThemeProvider sport="soccer" scheme="whiteboard">
        <Probe sport="track" />
      </SystemThemeProvider>,
      { wrapper: AllTheProviders }
    )
    expect(captured.sport).toBe('track-sprints-jumps')
    expect(captured.scheme).toBe('whiteboard')
  })
})

describe('components/system/Typography', () => {
  it('renders all 6 roles and Overline with exact TYPE_SCALE metrics', () => {
    const chalkTheme = sportTheme('basketball', 'chalkboard')
    const { getByTestId } = render(
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <Display testID="role-display">Today</Display>
        <Title testID="role-title">Jordan Reyes</Title>
        <SectionTitle testID="role-section">Working Sets</SectionTitle>
        <Body testID="role-body">Back squat</Body>
        <Supporting testID="role-supporting">Rest two minutes</Supporting>
        <Caption testID="role-caption">Warmup included</Caption>
        <Overline testID="role-overline">Week</Overline>
        <LabelCaption testID="role-label-caption">Phase</LabelCaption>
      </SystemThemeProvider>,
      { wrapper: AllTheProviders }
    )

    const displayStyle = StyleSheet.flatten(getByTestId('role-display').props.style)
    expect(displayStyle.fontSize).toBe(TYPE_SCALE.display.size)
    expect(displayStyle.lineHeight).toBe(TYPE_SCALE.display.lineHeight)
    expect(displayStyle.fontFamily).toContain('BarlowCondensed')
    expect(displayStyle.fontFamily).not.toContain('BebasNeue')
    expect(displayStyle.color).toBe(chalkTheme.chalk.hex)
    expect(getByTestId('role-display').props.accessibilityRole).toBe('header')

    const titleStyle = StyleSheet.flatten(getByTestId('role-title').props.style)
    expect(titleStyle.fontSize).toBe(TYPE_SCALE.title.size)
    expect(titleStyle.lineHeight).toBe(TYPE_SCALE.title.lineHeight)
    expect(titleStyle.fontFamily).toContain('PlusJakartaSans')
    expect(titleStyle.color).toBe(chalkTheme.chalk.hex)

    const sectionStyle = StyleSheet.flatten(getByTestId('role-section').props.style)
    expect(sectionStyle.fontSize).toBe(TYPE_SCALE.section.size)
    expect(sectionStyle.lineHeight).toBe(TYPE_SCALE.section.lineHeight)
    expect(sectionStyle.fontFamily).toContain('PlusJakartaSans')
    expect(getByTestId('role-section').props.accessibilityRole).toBe('header')

    const bodyStyle = StyleSheet.flatten(getByTestId('role-body').props.style)
    expect(bodyStyle.fontSize).toBe(TYPE_SCALE.body.size)
    expect(bodyStyle.lineHeight).toBe(TYPE_SCALE.body.lineHeight)
    expect(bodyStyle.fontFamily).toContain('PlusJakartaSans')

    const supportingStyle = StyleSheet.flatten(getByTestId('role-supporting').props.style)
    expect(supportingStyle.fontSize).toBe(TYPE_SCALE.supporting.size)
    expect(supportingStyle.lineHeight).toBe(TYPE_SCALE.supporting.lineHeight)
    expect(supportingStyle.opacity).toBe(MUTED_OPACITY)

    const captionStyle = StyleSheet.flatten(getByTestId('role-caption').props.style)
    expect(captionStyle.fontSize).toBe(TYPE_SCALE.caption.size)
    expect(captionStyle.lineHeight).toBe(TYPE_SCALE.caption.lineHeight)
    expect(captionStyle.opacity).toBe(MUTED_OPACITY)

    const overlineStyle = StyleSheet.flatten(getByTestId('role-overline').props.style)
    expect(overlineStyle.fontSize).toBe(TYPE_SCALE.caption.size)
    expect(overlineStyle.lineHeight).toBe(TYPE_SCALE.caption.lineHeight)
    expect(overlineStyle.letterSpacing).toBe(OVERLINE_LETTER_SPACING)
    expect(overlineStyle.textTransform).toBe('uppercase')
    expect(overlineStyle.opacity).toBe(MUTED_OPACITY)

    expect(LabelCaption).toBe(Overline)
    expect(getByTestId('role-label-caption')).toBeTruthy()
  })

  it('applies tabular-nums when numeric prop is set and supports marker colour on Display', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const { getByTestId } = render(
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <Display testID="week-num" color="marker" numeric>
          04
        </Display>
        <Body testID="load-val" numeric>
          225 lb
        </Body>
      </SystemThemeProvider>,
      { wrapper: AllTheProviders }
    )

    expect(numeric).toEqual({ fontVariant: ['tabular-nums'] })

    const weekStyle = StyleSheet.flatten(getByTestId('week-num').props.style)
    expect(weekStyle.color).toBe(theme.marker.hex)
    expect(weekStyle.fontVariant).toEqual(['tabular-nums'])

    const loadStyle = StyleSheet.flatten(getByTestId('load-val').props.style)
    expect(loadStyle.fontVariant).toEqual(['tabular-nums'])
  })
})

describe('components/system/Button', () => {
  beforeEach(() => {
    mockUseReducedMotion.mockReturnValue(false)
  })

  it('paints ActionButton with neutral theme.button face and opposite neutral label on both schemes', () => {
    const chalkTheme = sportTheme('basketball', 'chalkboard')
    const chalk = render(
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <ActionButton testID="chalk-btn" label="Log Set" onPress={jest.fn()} />
      </SystemThemeProvider>,
      { wrapper: AllTheProviders }
    )

    const chalkBtn = chalk.getByTestId('chalk-btn')
    const chalkBtnStyle = StyleSheet.flatten(chalkBtn.props.style)
    const chalkLabelStyle = StyleSheet.flatten(chalk.getByText('Log Set').props.style)

    expect(chalkBtnStyle.backgroundColor).toBe(chalkTheme.button.hex)
    expect(chalkBtnStyle.backgroundColor).not.toBe(chalkTheme.marker.hex)
    expect(chalkBtnStyle.minHeight).toBeGreaterThanOrEqual(48)
    expect(chalkBtnStyle.height).toBe(48)
    expect(chalkBtnStyle.borderRadius).toBe(14)
    expect(chalkLabelStyle.color).toBe(chalkTheme.ink.hex)

    const whiteTheme = sportTheme('basketball', 'whiteboard')
    const white = render(
      <SystemThemeProvider sport="basketball" scheme="whiteboard">
        <ActionButton testID="white-btn" label="Log Set" onPress={jest.fn()} />
      </SystemThemeProvider>,
      { wrapper: AllTheProviders }
    )

    const whiteBtnStyle = StyleSheet.flatten(white.getByTestId('white-btn').props.style)
    const whiteLabelStyle = StyleSheet.flatten(white.getByText('Log Set').props.style)

    expect(whiteBtnStyle.backgroundColor).toBe(whiteTheme.button.hex)
    expect(whiteBtnStyle.backgroundColor).not.toBe(whiteTheme.marker.hex)
    expect(whiteLabelStyle.color).toBe(whiteTheme.chalk.hex)
  })

  it('fires onPress on ActionButton and blocks onPress when disabled or loading', () => {
    const onPress = jest.fn()
    const { getByTestId, getByText, queryByTestId, rerender, queryByText } = render(
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <ActionButton testID="act-btn" label="Log Set" onPress={onPress} />
      </SystemThemeProvider>,
      { wrapper: AllTheProviders }
    )

    fireEvent.press(getByTestId('act-btn'))
    expect(onPress).toHaveBeenCalledTimes(1)

    rerender(
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <ActionButton testID="act-btn" label="Log Set" onPress={onPress} disabled />
      </SystemThemeProvider>
    )
    fireEvent.press(getByTestId('act-btn'))
    expect(onPress).toHaveBeenCalledTimes(1)

    mockUseReducedMotion.mockReturnValue(false)
    rerender(
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <ActionButton testID="act-btn" label="Log Set" onPress={onPress} loading />
      </SystemThemeProvider>
    )
    expect(getByTestId('act-btn-loading-bar', HIDDEN)).toBeTruthy()
    expect(getByText('Log Set')).toBeTruthy()
    fireEvent.press(getByTestId('act-btn'))
    expect(onPress).toHaveBeenCalledTimes(1)

    // Under reduced motion (true or unresolved null), show static loading text with no line.
    for (const pref of [true, null] as const) {
      mockUseReducedMotion.mockReturnValue(pref)
      rerender(
        <SystemThemeProvider sport="basketball" scheme="chalkboard">
          <ActionButton testID="act-btn" label="Log Set" onPress={onPress} loading />
        </SystemThemeProvider>
      )
      expect(getByTestId('act-btn-loading-text').props.children).toBe('Loading…')
      expect(queryByTestId('act-btn-loading-bar', HIDDEN)).toBeNull()
      expect(queryByText('Log Set')).toBeNull()
      expect(getByTestId('act-btn').props.accessibilityState).toEqual({
        disabled: true,
        busy: true,
      })
      fireEvent.press(getByTestId('act-btn'))
      expect(onPress).toHaveBeenCalledTimes(1)
    }
  })

  describe('the line along a waiting ActionButton', () => {
    const waiting = (props: Partial<React.ComponentProps<typeof ActionButton>>) => (
      <SystemThemeProvider sport="soccer" scheme="whiteboard">
        <ActionButton testID="btn" label="Save" {...props} />
      </SystemThemeProvider>
    )
    beforeEach(() => mockUseReducedMotion.mockReturnValue(false))

    it('runs in the marker, and only while the button is loading', () => {
      const view = render(waiting({}), { wrapper: AllTheProviders })
      expect(view.queryByTestId('btn-loading-bar', HIDDEN)).toBeNull()
      view.rerender(waiting({ loading: true }))
      const line = view.getByTestId('btn-loading-bar', HIDDEN).children[0] as ReactTestInstance
      expect(StyleSheet.flatten(line.props.style).backgroundColor).toBe(
        sportTheme('soccer', 'whiteboard').marker.hex
      )
    })

    it('keeps the label, so the button says what it is doing and keeps its size', () => {
      const view = render(waiting({ loading: true, fullWidth: false }), {
        wrapper: AllTheProviders,
      })
      expect(view.getByText('Save')).toBeTruthy()
      expect(StyleSheet.flatten(view.getByTestId('btn').props.style).height).toBe(48)
      expect(view.getByTestId('btn').props.accessibilityState.busy).toBe(true)
    })

    it('lies still in a narrow button under Reduce Motion, where the words may not fit', () => {
      mockUseReducedMotion.mockReturnValue(true)
      const view = render(waiting({ loading: true, fullWidth: false }), {
        wrapper: AllTheProviders,
      })
      const line = view.getByTestId('btn-loading-bar', HIDDEN).children[0] as ReactTestInstance
      expect(StyleSheet.flatten(line.props.style).transform).toEqual([
        { translateX: '0%' },
        { scaleX: 1 },
      ])
      expect(view.getByText('Save')).toBeTruthy()
      expect(view.queryByTestId('btn-loading-text')).toBeNull()
    })

    it('sweeps from the start of the button to its end, clear at both ends of a pass', () => {
      expect(waitBarSpan(0)).toEqual([0, 0])
      expect(waitBarSpan(1)).toEqual([1, 1])
      const [from, to] = waitBarSpan(0.5)
      expect(from).toBeLessThan(0.2)
      expect(to).toBeGreaterThan(0.8)
    })
  })

  it('scales on pressIn normally and disables press scale transform when reduced motion is enabled', () => {
    mockUseReducedMotion.mockReturnValue(false)
    const normal = render(
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <ActionButton testID="motion-btn" label="Log Set" onPress={jest.fn()} />
      </SystemThemeProvider>,
      { wrapper: AllTheProviders }
    )
    fireEvent(normal.getByTestId('motion-btn'), 'pressIn')
    expect(StyleSheet.flatten(normal.getByTestId('motion-btn').props.style).transform).toEqual([
      { scale: 0.97 },
    ])
    fireEvent(normal.getByTestId('motion-btn'), 'pressOut')
    expect(StyleSheet.flatten(normal.getByTestId('motion-btn').props.style).transform).toEqual([
      { scale: 1 },
    ])

    mockUseReducedMotion.mockReturnValue(true)
    const reduced = render(
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <ActionButton testID="rm-btn" label="Log Set" onPress={jest.fn()} />
      </SystemThemeProvider>,
      { wrapper: AllTheProviders }
    )
    fireEvent(reduced.getByTestId('rm-btn'), 'pressIn')
    expect(StyleSheet.flatten(reduced.getByTestId('rm-btn').props.style).transform).toEqual([
      { scale: 1 },
    ])
  })

  it('renders TextAction with no fill or stroke, >= 44pt target, and fires onPress', () => {
    const onPress = jest.fn()
    const theme = sportTheme('basketball', 'chalkboard')
    const { getByTestId, getByText, rerender } = render(
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <TextAction testID="text-action" label="Skip exercise" onPress={onPress} />
      </SystemThemeProvider>,
      { wrapper: AllTheProviders }
    )

    const btn = getByTestId('text-action')
    const btnStyle = StyleSheet.flatten(btn.props.style)
    const labelStyle = StyleSheet.flatten(getByText('Skip exercise').props.style)

    expect(btn.props.accessibilityRole).toBe('button')
    expect(btnStyle.backgroundColor).toBe('transparent')
    expect(btnStyle.borderWidth).toBe(0)
    expect(btnStyle.minHeight).toBeGreaterThanOrEqual(44)
    expect(labelStyle.color).toBe(theme.chalk.hex)

    fireEvent.press(btn)
    expect(onPress).toHaveBeenCalledTimes(1)

    rerender(
      <SystemThemeProvider sport="basketball" scheme="chalkboard">
        <TextAction testID="text-action" label="Skip exercise" onPress={onPress} disabled />
      </SystemThemeProvider>
    )
    fireEvent.press(getByTestId('text-action'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
