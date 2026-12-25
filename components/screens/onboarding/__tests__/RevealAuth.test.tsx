import React from 'react'
import {
  AccessibilityInfo,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import * as Reanimated from 'react-native-reanimated'
import { Svg } from 'react-native-svg'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { MUTED_ALPHA, sportTheme, type Scheme } from '../../../../lib/sportTokens'
import { hexWithAlpha, SystemSheet } from '../../../system'
import { payoff } from '../../../../jest/payoffFigureMock'
import { LanesMark } from '../../../loading/LanesMark'
import { FeedbackOpener } from '../../../feedback/opener'
import { PRESSED_OPACITY } from '../FirstRunChoice'
import { FirstRunLoading } from '../FirstRunLoading'
import { FirstRunShell } from '../FirstRunShell'
import { FirstRunRevealScreen } from '../FirstRunRevealScreen'
import { SavePlanSheet } from '../SavePlanSheet'
import { SignInScreen } from '../SignInScreen'
import { SplashScreen } from '../SplashScreen'

jest.mock('expo-router', () => ({ useIsFocused: () => true, useFocusEffect: () => {} }))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

jest.mock('../../../exercise-figure/FirstRunPayoffFigure', () =>
  jest.requireActual('../../../../jest/payoffFigureMock')
)

jest.mock('lottie-react-native', () => {
  const ReactActual = require('react')
  const { View } = require('react-native')
  return {
    __esModule: true,
    default: () => ReactActual.createElement(View, { testID: 'lottie-mark' }),
  }
})

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

const mockReduced = { value: false as boolean | null }
jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.value,
}))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

// React Native's AccessibilityInfo is one set of mocks for the whole file, and a spy on a mock
// keeps the calls it already had. The tests run in any order.
beforeEach(() => {
  jest.clearAllMocks()
  // CI shuffles the tests, so one that turns Reduce Motion on must not leave it on
  mockReduced.value = false
})

const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']

const REVEAL = {
  trainingDays: [1, 3, 5],
  equipment: { preset: 'gym' as const, gear: [] as string[] },
  onSavePlan: jest.fn(),
  seasonStart: null,
  onEditSport: jest.fn(),
  onEditSeason: jest.fn(),
  onEditDays: jest.fn(),
  onEditEquipment: jest.fn(),
  onEditAbout: jest.fn(),
}

it('keeps the whole intake free of feedback controls even when feedback is available', () => {
  const view = render(
    <FeedbackOpener.Provider value={{ current: 'sport', isOpen: false, open: jest.fn() }}>
      <SplashScreen />
      <FirstRunLoading />
      <FirstRunShell
        sport="soccer"
        scheme="chalkboard"
        step="sport"
        title="Your sport"
        primaryLabel="Continue"
      >
        {null}
      </FirstRunShell>
      <FirstRunRevealScreen {...REVEAL} sport="soccer" scheme="chalkboard" />
    </FeedbackOpener.Provider>,
    { wrapper: AllTheProviders }
  )
  expect(view.queryAllByTestId(/^(report-bug|send-feedback)$/)).toHaveLength(0)
})

describe('SplashScreen', () => {
  beforeEach(() => {
    mockReduced.value = false
  })

  it.each(SCHEMES)(
    'renders static mark on instrumentBackground with no SVG board on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const rendered = render(<SplashScreen sport="basketball" scheme={scheme} testID="splash" />, {
        wrapper: AllTheProviders,
      })

      expect(flatStyle(rendered.getByTestId('splash')).backgroundColor).toBe(
        theme.instrumentBackground.hex
      )
      const wordmark = rendered.getByRole('header', { name: 'AsraFit' })
      expect(wordmark).toHaveTextContent('ASRAFIT')
      expect(flatStyle(wordmark)).toMatchObject({
        letterSpacing: -1.02,
        transform: [{ skewX: '-8deg' }],
      })
      const tagline = rendered.getByText('Earn your spot. Keep getting better.')
      expect(tagline).toHaveAccessibleName('Earn your spot. Keep getting better.')
      expect(flatStyle(tagline)).toMatchObject({
        color: hexWithAlpha(scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex, MUTED_ALPHA),
        opacity: 1,
        fontSize: 14,
        lineHeight: 20,
      })
      // the lead line matches the F in the mark above it, which is the app's accent
      expect(flatStyle(rendered.getByText('Earn your spot.')).color).toBe(theme.marker.hex)
      expect(
        rendered.getByTestId('splash-mark', { includeHiddenElements: true }).props.source
      ).toBe(
        scheme === 'chalkboard'
          ? require('../../../../assets/images/splash-icon.png')
          : require('../../../../assets/images/splash-whiteboard.png')
      )
      expect(rendered.UNSAFE_queryAllByType(Svg as React.ComponentType)).toHaveLength(0)
    }
  )
})

describe('FirstRunRevealScreen', () => {
  beforeEach(() => {
    mockReduced.value = false
    payoff.reset()
  })
  const show = (props: Partial<React.ComponentProps<typeof FirstRunRevealScreen>> = {}) =>
    render(
      <FirstRunRevealScreen
        {...REVEAL}
        sport="soccer"
        scheme="chalkboard"
        testID="reveal"
        {...props}
      />,
      { wrapper: AllTheProviders }
    )

  it('edits the five answers from one sheet, which closes on the way out', () => {
    const handlers = {
      onEditSport: jest.fn(),
      onEditSeason: jest.fn(),
      onEditDays: jest.fn(),
      onEditEquipment: jest.fn(),
      onEditAbout: jest.fn(),
    }
    const rendered = show({
      ...handlers,
      seasonStart: '2027-05-15',
      now: new Date(2027, 0, 4),
      years: '3+',
      ageGroup: '18-35',
      gender: 'female',
    })
    expect(rendered.queryByTestId('reveal-answers')).toBeNull()
    const rows = [
      ['sport', 'Sport: Soccer. Edit', handlers.onEditSport],
      ['season', 'Target date: Sat, May 15. Edit', handlers.onEditSeason],
      ['days', 'Training days: Mon / Wed / Fri. Edit', handlers.onEditDays],
      ['equipment', 'Equipment: Full gym. Edit', handlers.onEditEquipment],
      ['about', 'About you: 18–35 · 3+ years · Female. Edit', handlers.onEditAbout],
    ] as const
    for (const [id, label, onEdit] of rows) {
      fireEvent.press(rendered.getByTestId('reveal-edit-answers'))
      const row = rendered.getByTestId(`reveal-${id}`)
      expect(row.props.accessibilityLabel).toBe(label)
      expect(flatStyle(row).minHeight).toBeGreaterThanOrEqual(44)
      fireEvent.press(row)
      expect(onEdit).toHaveBeenCalledTimes(1)
      expect(rendered.queryByTestId('reveal-answers')).toBeNull()
    }
  })
})

describe('a pressed control', () => {
  // WCAG relative luminance, with the ink laid over the board at an opacity.
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  const luminance = (rgb: number[]) => {
    const [r, g, b] = rgb.map((v) => {
      const c = v / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (ink: string, board: string, opacity: number) => {
    const under = channels(board)
    const over = channels(ink).map((v, i) => v * opacity + under[i] * (1 - opacity))
    const [a, b] = [luminance(over), luminance(under)].sort((x, y) => y - x)
    return (a + 0.05) / (b + 0.05)
  }

  it.each(SCHEMES)('keeps every First Run label at 4.5:1 on %s', (scheme) => {
    const theme = sportTheme('basketball', scheme)
    const words = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
    const low: string[] = []
    for (const board of [theme.boardSurface.hex, theme.instrumentBackground.hex])
      for (const [name, ink, opacity] of [
        ['marker', theme.marker.hex, PRESSED_OPACITY],
        ['muted', words, MUTED_ALPHA * PRESSED_OPACITY],
        // TextAction: Back, Replay, Preview Week 1, Edit answers.
        ['text action', words, 0.72],
      ] as const) {
        const ratio = contrast(ink, board, opacity)
        if (ratio < 4.5) low.push(`${name} on ${board}: ${ratio.toFixed(2)}`)
      }
    expect(low).toEqual([])
  })
})

describe('SavePlanSheet', () => {
  beforeEach(() => {
    mockReduced.value = false
  })

  it.each(SCHEMES)('opens on %s with nothing greyed out, in the brands’ own colors', (scheme) => {
    const theme = sportTheme('basketball', scheme)
    const words = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
    const view = render(
      <SavePlanSheet open onOpenChange={jest.fn()} scheme={scheme} testID="save-sheet" />,
      { wrapper: AllTheProviders }
    )
    expect(view.getByText('Save your plan')).toBeTruthy()
    expect(view.queryByTestId('save-sheet-email-input')).toBeNull()
    for (const [way, backgroundColor, borderColor] of [
      ['google', '#FFFFFF', '#747775'],
      ['apple', '#FFFFFF', '#000000'],
      ['email', 'transparent', hexWithAlpha(words, MUTED_ALPHA)],
    ] as const) {
      const button = view.getByTestId(`save-sheet-${way}`)
      expect(flatStyle(button)).toMatchObject({ backgroundColor, borderColor, minHeight: 48 })
      expect(flatStyle(button).opacity ?? 1).toBe(1)
      expect(button.props.accessibilityState.disabled).toBe(false)
    }
  })

  it.each([
    ['google', {}, 'onContinueWithGoogle'],
    ['apple', {}, 'onContinueWithApple'],
    ['email', {}, 'onChooseEmail'],
    ['signed-in', { signedInAs: 'a@b.co' }, 'onSaveSignedIn'],
  ] as const)('starts %s only once the box is checked', (button, props, handler) => {
    const start = jest.fn()
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation()
    const view = render(
      <SavePlanSheet
        open
        onOpenChange={jest.fn()}
        testID="save-sheet"
        {...props}
        {...{ [handler]: start }}
      />,
      { wrapper: AllTheProviders }
    )
    expect(view.queryByTestId('save-sheet-accept-hint')).toBeNull()
    fireEvent.press(view.getByTestId(`save-sheet-${button}`))
    fireEvent.press(view.getByTestId(`save-sheet-${button}`))
    expect(view.getByText('Check this box to continue')).toBeTruthy()
    // Each early tap takes a screen reader to the box again, which says what to do with it.
    expect(view.getByTestId('save-sheet-accept').props.accessibilityHint).toBe(
      'Check this box to continue'
    )
    expect(focus.mock.calls.filter(([, event]) => event === 'focus')).toHaveLength(2)
    // Checking the box clears the line, and doesn't carry on by itself.
    fireEvent.press(view.getByTestId('save-sheet-accept'))
    expect(view.queryByTestId('save-sheet-accept-hint')).toBeNull()
    expect(start).not.toHaveBeenCalled()
    fireEvent.press(view.getByTestId(`save-sheet-${button}`))
    expect(start).toHaveBeenCalledTimes(1)
    focus.mockRestore()
  })

  // Unknown counts as reduced, as it does everywhere.
  it.each([
    [false, 1],
    [true, 0],
    [null, 0],
  ])('with Reduce Motion %s, an early tap lifts the row %i times', (reduced, times) => {
    mockReduced.value = reduced
    const rise = jest.spyOn(Reanimated, 'withSequence')
    const view = render(<SavePlanSheet open onOpenChange={jest.fn()} testID="save-sheet" />, {
      wrapper: AllTheProviders,
    })
    fireEvent.press(view.getByTestId('save-sheet-google'))
    expect(view.getByText('Check this box to continue')).toBeTruthy()
    expect(rise).toHaveBeenCalledTimes(times)
    rise.mockRestore()
  })

  it('toggles the box from its sentence, and not from a link in it', () => {
    const view = render(<SavePlanSheet open onOpenChange={jest.fn()} testID="save-sheet" />, {
      wrapper: AllTheProviders,
    })
    const checked = () => view.getByTestId('save-sheet-accept').props.accessibilityState.checked
    fireEvent.press(view.getByText(/^I agree to the/))
    expect(checked()).toBe(true)
    fireEvent.press(view.getByTestId('save-sheet-link-disclaimer'))
    expect(view.getByText('Not Medical Advice or Physical Therapy')).toBeTruthy()
    fireEvent.press(view.getByTestId('save-sheet-disclaimer-back'))
    expect(checked()).toBe(true)
    expect(view.getByTestId('save-sheet-link-terms').props.accessibilityLabel).toBe(
      'Terms of Service'
    )
  })

  it('never shows one person’s or one age’s agreement as another’s', () => {
    const props = { open: true, onOpenChange: jest.fn(), testID: 'save-sheet' }
    const view = render(<SavePlanSheet {...props} ageGroup="18-35" />, { wrapper: AllTheProviders })
    const box = () => view.getByTestId('save-sheet-accept').props
    fireEvent.press(view.getByTestId('save-sheet-accept'))
    expect(box().accessibilityState.checked).toBe(true)
    view.rerender(<SavePlanSheet {...props} ageGroup="14-17" />)
    expect(box().accessibilityState.checked).toBe(false)
    expect(box().accessibilityLabel).toMatch(/^I have my parent or legal guardian's permission/)
    fireEvent.press(view.getByTestId('save-sheet-accept'))
    view.rerender(<SavePlanSheet {...props} ageGroup="14-17" person={1} />)
    expect(box().accessibilityState.checked).toBe(false)
  })

  it('checks the address on the email step, in the words color, under the field', () => {
    const wordsHex = sportTheme('basketball', 'chalkboard').chalk.hex
    const onSubmitEmail = jest.fn()
    const view = render(
      <SavePlanSheet
        open
        onOpenChange={jest.fn()}
        step="email"
        onSubmitEmail={onSubmitEmail}
        testID="save-sheet"
      />,
      { wrapper: AllTheProviders }
    )
    expect(view.getByText("What's your email?")).toBeTruthy()
    expect(view.queryByTestId('save-sheet-accept')).toBeNull()
    fireEvent.press(view.getByTestId('save-sheet-submit'))
    const error = () => view.getByTestId('save-sheet-email-error')
    expect(error().props.children).toBe('Enter your email address.')
    expect(flatStyle(error()).color).toBe(wordsHex)
    const input = view.getByTestId('save-sheet-email-input')
    expect(flatStyle(input).borderTopColor ?? flatStyle(input).borderColor).toBe(wordsHex)
    fireEvent.changeText(input, 'not-an-email')
    expect(view.queryByTestId('save-sheet-email-error')).toBeNull()
    fireEvent(input, 'submitEditing')
    expect(error().props.children).toBe('Enter a valid email address.')
    expect(onSubmitEmail).not.toHaveBeenCalled()
    fireEvent.changeText(input, '  athlete@wanderfit.test  ')
    fireEvent.press(view.getByTestId('save-sheet-submit'))
    expect(onSubmitEmail).toHaveBeenCalledWith('athlete@wanderfit.test')
  })

  it('turns Continue into Sign in instead until the address changes', () => {
    const onSignInInstead = jest.fn()
    const onSubmitEmail = jest.fn()
    const view = render(
      <SavePlanSheet
        open
        onOpenChange={jest.fn()}
        step="email"
        initialEmail="a@b.co"
        accountExists
        fieldErrors={{ email: 'This email already has an account.' }}
        onSignInInstead={onSignInInstead}
        onSubmitEmail={onSubmitEmail}
        testID="save-sheet"
      />,
      { wrapper: AllTheProviders }
    )
    expect(view.getByText('This email already has an account.')).toBeTruthy()
    expect(view.queryByTestId('save-sheet-submit')).toBeNull()
    fireEvent.press(view.getByTestId('save-sheet-sign-in'))
    expect(onSignInInstead).toHaveBeenCalledTimes(1)
    fireEvent.changeText(view.getByTestId('save-sheet-email-input'), 'b@b.co')
    expect(view.queryByText('This email already has an account.')).toBeNull()
    fireEvent.press(view.getByTestId('save-sheet-submit'))
    expect(onSubmitEmail).toHaveBeenCalledWith('b@b.co')
  })

  it('shows the button that is working and stops the others', () => {
    const start = jest.fn()
    const props = {
      open: true,
      onOpenChange: jest.fn(),
      onContinueWithGoogle: start,
      onContinueWithApple: start,
      onChooseEmail: start,
      testID: 'save-sheet',
    }
    const view = render(<SavePlanSheet {...props} />, { wrapper: AllTheProviders })
    fireEvent.press(view.getByTestId('save-sheet-accept'))
    fireEvent.press(view.getByTestId('save-sheet-google'))
    view.rerender(<SavePlanSheet {...props} isSubmitting />)
    const bar = (way: string) =>
      view.queryByTestId(`save-sheet-${way}-loading-bar`, { includeHiddenElements: true })
    expect([bar('google') !== null, bar('apple'), bar('email')]).toEqual([true, null, null])
    fireEvent.press(view.getByTestId('save-sheet-apple'))
    fireEvent.press(view.getByTestId('save-sheet-email'))
    fireEvent.press(view.getByTestId('save-sheet-accept'))
    expect(start).toHaveBeenCalledTimes(1)
    expect(view.getByTestId('save-sheet-accept').props.accessibilityState.checked).toBe(true)
    expect(flatStyle(view.getByTestId('save-sheet-apple')).opacity ?? 1).toBe(1)
  })

  it('does not render sheet content when closed', () => {
    const { queryByText } = render(
      <SavePlanSheet
        open={false}
        onOpenChange={jest.fn()}
        sport="basketball"
        scheme="whiteboard"
        testID="closed-save-sheet"
      />,
      { wrapper: AllTheProviders }
    )

    expect(queryByText('Save your plan')).toBeNull()
  })
})

describe('SignInScreen', () => {
  beforeEach(() => {
    mockReduced.value = false
  })

  it('renders on instrumentBackground with no SVG, validates empty email, advances to code step, and verifies 6-digit code', () => {
    const theme = sportTheme('track-sprints-jumps', 'whiteboard')
    const wordsHex = theme.ink.hex
    const onSendCode = jest.fn()
    const onVerifyCode = jest.fn()
    const onBuildPlanInstead = jest.fn()

    const rendered = render(
      <SignInScreen
        sport="track-sprints-jumps"
        scheme="whiteboard"
        onSendCode={onSendCode}
        onVerifyCode={onVerifyCode}
        onBuildPlanInstead={onBuildPlanInstead}
        testID="sign-in"
      />,
      { wrapper: AllTheProviders }
    )

    expect(flatStyle(rendered.getByTestId('sign-in')).backgroundColor).toBe(
      theme.instrumentBackground.hex
    )
    expect(rendered.UNSAFE_queryAllByType(Svg as React.ComponentType)).toHaveLength(0)
    // "Send code" says what happens next, so nothing sits between the title and the form
    expect(rendered.getByText('Sign in')).toBeTruthy()
    expect(rendered.queryByTestId('sign-in-supporting')).toBeNull()

    // Secondary action works.
    fireEvent.press(rendered.getByTestId('sign-in-build-plan'))
    expect(onBuildPlanInstead).toHaveBeenCalledTimes(1)

    // Empty email validation in words colour.
    fireEvent.press(rendered.getByTestId('sign-in-send-code'))
    expect(onSendCode).not.toHaveBeenCalled()
    expect(rendered.getByText('Enter your email address to continue.')).toBeTruthy()
    expect(flatStyle(rendered.getByTestId('sign-in-error')).color).toBe(wordsHex)

    // Valid email transitions cleanly to code step.
    fireEvent.changeText(rendered.getByTestId('sign-in-email-input'), 'runner@wanderfit.test')
    fireEvent.press(rendered.getByTestId('sign-in-send-code'))
    expect(onSendCode).toHaveBeenCalledWith('runner@wanderfit.test')
    expect(rendered.getByText('Check your email')).toBeTruthy()

    // Code input enforces tabular figures and validates 6 digits.
    for (let index = 0; index < 6; index++) {
      const id = `sign-in-code-input-digit-${index}`
      expect(rendered.getByTestId(id).props.nativeID).toBe(id)
    }
    const codeInput = rendered.getByTestId('sign-in-code-input-digit-0')
    expect(flatStyle(codeInput).fontVariant).toEqual(['tabular-nums'])

    fireEvent.changeText(codeInput, '123')
    fireEvent.press(rendered.getByTestId('sign-in-verify-code'))
    expect(onVerifyCode).not.toHaveBeenCalled()
    expect(rendered.getByText('Enter the 6-digit code sent to your email.')).toBeTruthy()

    fireEvent.changeText(codeInput, '482910')
    fireEvent.press(rendered.getByTestId('sign-in-verify-code'))
    expect(onVerifyCode).toHaveBeenCalledWith({
      email: 'runner@wanderfit.test',
      code: '482910',
    })

    // Return to email step cleanly.
    fireEvent.press(rendered.getByTestId('sign-in-different-email'))
    expect(rendered.getByText('Sign in')).toBeTruthy()
  })
})

describe('SplashScreen as the First Run opening', () => {
  it('adds one neutral button and a text action, still with no SVG board', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const onStart = jest.fn()
    const onSignIn = jest.fn()
    const rendered = render(
      <SplashScreen
        scheme="chalkboard"
        tagline="From your first lift to game day."
        primaryAction={{ label: 'Choose your sport', onPress: onStart, testID: 'start' }}
        secondaryAction={{ label: 'I have an account', onPress: onSignIn, testID: 'sign-in' }}
        testID="splash"
      />,
      { wrapper: AllTheProviders }
    )
    expect(rendered.getByText('From your first lift to game day.')).toBeTruthy()
    expect(rendered.queryByText('Earn your spot. Keep getting better.')).toBeNull()
    expect(flatStyle(rendered.getByTestId('start')).backgroundColor).toBe(theme.button.hex)
    expect(flatStyle(rendered.getByTestId('sign-in')).backgroundColor ?? 'transparent').toBe(
      'transparent'
    )
    fireEvent.press(rendered.getByTestId('start'))
    fireEvent.press(rendered.getByTestId('sign-in'))
    expect(onStart).toHaveBeenCalledTimes(1)
    expect(onSignIn).toHaveBeenCalledTimes(1)
    expect(rendered.UNSAFE_queryAllByType(Svg as React.ComponentType)).toHaveLength(0)
  })

  it('shows no actions unless given', () => {
    const rendered = render(<SplashScreen testID="splash" />, { wrapper: AllTheProviders })
    expect(rendered.queryByTestId('splash-actions')).toBeNull()
  })
})

describe('SavePlanSheet sign-up steps', () => {
  const base = {
    open: true,
    onOpenChange: jest.fn(),
    sport: 'basketball' as const,
    scheme: 'chalkboard' as const,
    codeSentTo: 'a@b.co',
    testID: 'sheet',
  }

  it('hides Apple when it is not enabled', () => {
    const { queryByTestId, getByTestId } = render(<SavePlanSheet {...base} showApple={false} />, {
      wrapper: AllTheProviders,
    })
    expect(getByTestId('sheet-google')).toBeTruthy()
    expect(queryByTestId('sheet-apple')).toBeNull()
  })

  it('collects a first name and password on the account step', () => {
    const onCreateAccount = jest.fn()
    const { getByTestId, getByText, queryByTestId } = render(
      <SavePlanSheet
        {...base}
        step="account"
        onCreateAccount={onCreateAccount}
        fieldErrors={{ name: 'Enter your first name.' }}
      />,
      { wrapper: AllTheProviders }
    )
    expect(getByText('Create your account')).toBeTruthy()
    expect(getByText('For a@b.co')).toBeTruthy()
    expect(getByText('Enter your first name.')).toBeTruthy()
    expect(queryByTestId('sheet-google')).toBeNull()
    fireEvent.changeText(getByTestId('sheet-name'), 'Sam')
    fireEvent.changeText(getByTestId('sheet-password'), 'long-enough-1')
    fireEvent.press(getByTestId('sheet-create'))
    expect(onCreateAccount).toHaveBeenCalledWith({ name: 'Sam', password: 'long-enough-1' })
  })

  it('submits the code at six digits and keeps only digits', () => {
    const onSubmitCode = jest.fn()
    const { getByTestId, getByText } = render(
      <SavePlanSheet {...base} step="code" onSubmitCode={onSubmitCode} />,
      {
        wrapper: AllTheProviders,
      }
    )
    expect(getByText('Check your email')).toBeTruthy()
    expect(getByText('Enter the 6-digit code we sent to a@b.co.')).toBeTruthy()
    fireEvent.changeText(getByTestId('sheet-code'), '42 4')
    expect(onSubmitCode).not.toHaveBeenCalled()
    fireEvent.changeText(getByTestId('sheet-code'), '424242')
    expect(onSubmitCode).toHaveBeenCalledWith('424242')
  })

  it('offers the signed-in account instead of the auth choices', () => {
    const onSaveSignedIn = jest.fn()
    const { getByTestId, getByText, queryByTestId } = render(
      <SavePlanSheet {...base} signedInAs="a@b.co" onSaveSignedIn={onSaveSignedIn} />,
      { wrapper: AllTheProviders }
    )
    expect(getByTestId('sheet-signed-in-as').props.children).toBe('a@b.co')
    expect(queryByTestId('sheet-google')).toBeNull()
    expect(queryByTestId('sheet-email-input')).toBeNull()
    fireEvent.press(getByTestId('sheet-signed-in'))
    expect(onSaveSignedIn).not.toHaveBeenCalled()
    fireEvent.press(getByTestId('sheet-accept'))
    fireEvent.press(getByTestId('sheet-signed-in'))
    expect(onSaveSignedIn).toHaveBeenCalled()
  })

  it('holds while the plan saves', () => {
    const { getByTestId, getByText, queryByTestId } = render(
      <SavePlanSheet {...base} step="saving" />,
      { wrapper: AllTheProviders }
    )
    expect(getByTestId('sheet-saving')).toBeTruthy()
    // It can't be stopped halfway, so nothing offers to.
    expect(queryByTestId('sheet-close')).toBeNull()
    expect(getByText('Saving your plan…')).toBeTruthy()
  })

  it('draws the sport just picked over the saving words, basketball included', () => {
    const view = render(<SavePlanSheet {...base} sport="soccer" step="saving" />, {
      wrapper: AllTheProviders,
    })
    expect(view.UNSAFE_getByType(LanesMark).props.sport).toBe('soccer')
    view.rerender(<SavePlanSheet {...base} sport="basketball" step="saving" />)
    expect(view.UNSAFE_getByType(LanesMark).props.sport).toBe('basketball')
  })

  it.each([
    ['sheet-submit', { step: 'email' }],
    ['sheet-signed-in', { signedInAs: 'a@b.co' }],
    ['sheet-name-continue', { step: 'name' }],
    ['sheet-create', { step: 'account' }],
    ['sheet-verify', { step: 'code' }],
  ] as const)('shows that %s is sending', (button, props) => {
    const view = render(<SavePlanSheet {...base} {...props} sport="soccer" isSubmitting />, {
      wrapper: AllTheProviders,
    })
    expect(view.getByTestId(`${button}-loading-bar`, { includeHiddenElements: true })).toBeTruthy()
  })

  it('submits the name and password steps from the keyboard', () => {
    const onSubmitName = jest.fn()
    const name = render(<SavePlanSheet {...base} step="name" onSubmitName={onSubmitName} />, {
      wrapper: AllTheProviders,
    })
    fireEvent.changeText(name.getByTestId('sheet-name'), 'Sam')
    fireEvent(name.getByTestId('sheet-name'), 'submitEditing')
    expect(onSubmitName).toHaveBeenCalledWith('Sam')
    name.unmount()

    const onCreateAccount = jest.fn()
    const account = render(
      <SavePlanSheet {...base} step="account" onCreateAccount={onCreateAccount} />,
      { wrapper: AllTheProviders }
    )
    const password = account
      .UNSAFE_getAllByType(TextInput)
      .find((input) => input.props.testID === 'sheet-password')!
    const focusPassword = (password.instance.focus = jest.fn())
    fireEvent.changeText(account.getByTestId('sheet-name'), 'Sam')
    fireEvent(account.getByTestId('sheet-name'), 'submitEditing')
    expect(focusPassword).toHaveBeenCalledTimes(1)
    expect(onCreateAccount).not.toHaveBeenCalled()
    fireEvent.changeText(account.getByTestId('sheet-password'), 'a-long-password')
    fireEvent(account.getByTestId('sheet-password'), 'submitEditing')
    expect(onCreateAccount).toHaveBeenCalledWith({ name: 'Sam', password: 'a-long-password' })
  })

  it('ignores the keyboard on the name and password steps while submitting', () => {
    const onSubmitName = jest.fn()
    const onCreateAccount = jest.fn()
    const props = { ...base, isSubmitting: true, onSubmitName, onCreateAccount }
    const view = render(<SavePlanSheet {...props} step="name" />, { wrapper: AllTheProviders })
    fireEvent(view.getByTestId('sheet-name'), 'submitEditing')
    view.rerender(<SavePlanSheet {...props} step="account" />)
    fireEvent(view.getByTestId('sheet-password'), 'submitEditing')
    expect(onSubmitName).not.toHaveBeenCalled()
    expect(onCreateAccount).not.toHaveBeenCalled()
  })

  // Both views share one sheet. In a shared scroll area the disclaimer opened at the form's
  // offset, and the sheet lost track of where the form was.
  it('gives the disclaimer and the form their own scroll areas', () => {
    const view = render(<SavePlanSheet {...base} />, { wrapper: AllTheProviders })
    const area = () => view.UNSAFE_getByType(ScrollView).instance
    const form = area()
    fireEvent.press(view.getByTestId('sheet-link-disclaimer'))
    const disclaimer = area()
    expect(disclaimer).not.toBe(form)
    fireEvent.press(view.getByTestId('sheet-disclaimer-back'))
    expect(area()).not.toBe(disclaimer)
  })

  // Each step's button has to reach the sheet, or it sits behind the keyboard (#457).
  it.each(['email', 'name', 'account', 'code'] as const)(
    'gives the sheet the %s button to keep above the keyboard',
    (step) => {
      const view = render(<SavePlanSheet {...base} step={step} />, { wrapper: AllTheProviders })
      expect(view.UNSAFE_getByType(SystemSheet).props.revealThroughRef?.current).toBeTruthy()
    }
  )

  it('guards email submit, Back and Change email while isSubmitting is true', () => {
    const onSubmitEmail = jest.fn()
    const onBack = jest.fn()
    const props = { ...base, isSubmitting: true, onSubmitEmail, onBack }
    const email = render(<SavePlanSheet {...props} step="email" initialEmail="a@b.co" />, {
      wrapper: AllTheProviders,
    })
    fireEvent(email.getByTestId('sheet-email-input'), 'submitEditing')
    expect(onSubmitEmail).not.toHaveBeenCalled()
    fireEvent.press(email.getByTestId('sheet-back'))
    expect(onBack).not.toHaveBeenCalled()
    email.unmount()

    // Gone while the code is checked, so a late success can't save to the old address.
    const code = render(<SavePlanSheet {...props} step="code" />, { wrapper: AllTheProviders })
    expect(code.queryByTestId('sheet-change-email')).toBeNull()
  })

  it('goes back a step from the header where there is one, and closes elsewhere', () => {
    const onBack = jest.fn()
    const onOpenChange = jest.fn()
    const view = render(<SavePlanSheet {...base} onBack={onBack} onOpenChange={onOpenChange} />, {
      wrapper: AllTheProviders,
    })
    for (const step of ['email', 'name', 'account'] as const) {
      view.rerender(<SavePlanSheet {...base} step={step} onBack={onBack} />)
      expect(view.queryByTestId('sheet-close')).toBeNull()
      expect(view.UNSAFE_getByType(SystemSheet).props.onBack).toBe(onBack)
      fireEvent.press(view.getByTestId('sheet-back'))
    }
    expect(onBack).toHaveBeenCalledTimes(3)
    for (const step of ['choose', 'code'] as const) {
      view.rerender(<SavePlanSheet {...base} step={step} onOpenChange={onOpenChange} />)
      expect(view.queryByTestId('sheet-back')).toBeNull()
      expect(view.UNSAFE_getByType(SystemSheet).props.onBack).toBeUndefined()
      fireEvent.press(view.getByTestId('sheet-close'))
    }
    expect(onOpenChange.mock.calls).toEqual([[false], [false]])
  })

  it('moves a screen reader to the title of each new step, and to the disclaimer’s', () => {
    jest.useFakeTimers()
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation()
    const settle = () => act(() => jest.advanceTimersByTime(1000))
    const focused = () =>
      focus.mock.calls.map(([node]) => (node as unknown as { props: { testID: string } }).props)
    try {
      const view = render(<SavePlanSheet {...base} />, { wrapper: AllTheProviders })
      settle()
      expect(focus).not.toHaveBeenCalled()
      for (const [step, title] of [
        ['email', "What's your email?"],
        ['name', 'What should we call you?'],
        ['code', 'Check your email'],
        ['choose', 'Save your plan'],
      ] as const) {
        focus.mockClear()
        view.rerender(<SavePlanSheet {...base} step={step} />)
        settle()
        expect(focused()).toEqual([
          expect.objectContaining({ testID: 'sheet-title', children: title }),
        ])
      }
      focus.mockClear()
      fireEvent.press(view.getByTestId('sheet-link-disclaimer'))
      settle()
      expect(focused()).toEqual([expect.objectContaining({ testID: 'sheet-disclaimer-title' })])
    } finally {
      focus.mockRestore()
      jest.useRealTimers()
    }
  })

  it.each([
    ['ios', 1],
    ['android', 0],
  ] as const)('on %s, announces a new code %i times', (os, times) => {
    const platform = jest.replaceProperty(Platform, 'OS', os)
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {})
    try {
      const view = render(<SavePlanSheet {...base} step="code" />, { wrapper: AllTheProviders })
      expect(announce).not.toHaveBeenCalled()
      view.rerender(<SavePlanSheet {...base} step="code" notice="New code sent." />)
      expect(announce.mock.calls).toEqual(['New code sent.'].slice(0, times).map((said) => [said]))
    } finally {
      announce.mockRestore()
      platform.restore()
    }
  })

  it('takes Save my plan with too few digits, and says how many it needs', () => {
    const onSubmitCode = jest.fn()
    const view = render(<SavePlanSheet {...base} step="code" onSubmitCode={onSubmitCode} />, {
      wrapper: AllTheProviders,
    })
    fireEvent.changeText(view.getByTestId('sheet-code'), '42')
    fireEvent.press(view.getByTestId('sheet-verify'))
    expect(view.getByTestId('sheet-error').props.children).toBe('Enter all 6 digits.')
    expect(onSubmitCode).not.toHaveBeenCalled()
    fireEvent.changeText(view.getByTestId('sheet-code'), '424')
    expect(view.queryByTestId('sheet-error')).toBeNull()
  })

  it('says when a new code is out, and drops a field’s error once it is typed in', () => {
    const view = render(<SavePlanSheet {...base} step="code" notice="New code sent." />, {
      wrapper: AllTheProviders,
    })
    expect(view.getByTestId('sheet-notice').props.children).toBe('New code sent.')
    const fieldErrors = { name: 'Enter your first name.', password: 'Use at least 8 characters.' }
    view.rerender(<SavePlanSheet {...base} step="account" fieldErrors={fieldErrors} />)
    fireEvent.changeText(view.getByTestId('sheet-name'), 'S')
    expect(view.queryByText(fieldErrors.name)).toBeNull()
    expect(view.getByText(fieldErrors.password)).toBeTruthy()
    // The same mistake sent again shows again.
    view.rerender(<SavePlanSheet {...base} step="account" fieldErrors={{ ...fieldErrors }} />)
    expect(view.getByText(fieldErrors.name)).toBeTruthy()
  })
})

describe('SignInScreen — Google, Resend, CodeCells edit, and pending guards', () => {
  it('shows Continue with Apple only when given a handler, and holds it while submitting', () => {
    const onContinueWithApple = jest.fn()
    const without = render(<SignInScreen onContinueWithGoogle={jest.fn()} testID="signin" />, {
      wrapper: AllTheProviders,
    })
    expect(without.queryByTestId('signin-apple')).toBeNull()
    without.unmount()

    const withApple = render(
      <SignInScreen onContinueWithApple={onContinueWithApple} testID="signin" />,
      { wrapper: AllTheProviders }
    )
    expect(withApple.getByText('Continue with Apple')).toBeTruthy()
    // Apple alone still gets the divider above the email field.
    expect(withApple.getByTestId('signin-divider', { includeHiddenElements: true })).toBeTruthy()
    fireEvent.press(withApple.getByTestId('signin-apple'))
    expect(onContinueWithApple).toHaveBeenCalledTimes(1)
    withApple.unmount()

    const submitting = render(
      <SignInScreen onContinueWithApple={onContinueWithApple} isSubmitting testID="signin" />,
      { wrapper: AllTheProviders }
    )
    fireEvent.press(submitting.getByTestId('signin-apple'))
    expect(onContinueWithApple).toHaveBeenCalledTimes(1)
  })

  it('offers Continue with Google alongside email code and preserves suffix digits when editing a middle box', () => {
    const onContinueWithGoogle = jest.fn()
    const onVerifyCode = jest.fn()
    const onResendCode = jest.fn()
    const rendered = render(
      <SignInScreen
        sport="basketball"
        scheme="chalkboard"
        onContinueWithGoogle={onContinueWithGoogle}
        onVerifyCode={onVerifyCode}
        onResendCode={onResendCode}
        testID="signin"
      />,
      { wrapper: AllTheProviders }
    )
    fireEvent.press(rendered.getByTestId('signin-google'))
    expect(onContinueWithGoogle).toHaveBeenCalledTimes(1)
    rendered.unmount()

    const codeStep = render(
      <SignInScreen
        sport="basketball"
        scheme="chalkboard"
        initialStep="code"
        initialEmail="a@b.co"
        initialCode="123456"
        onVerifyCode={onVerifyCode}
        onResendCode={onResendCode}
        testID="signin"
      />,
      { wrapper: AllTheProviders }
    )
    // Correcting digit index 2 preserves digits 456 after it.
    fireEvent.changeText(codeStep.getByTestId('signin-code-input-digit-2'), '9')
    fireEvent.press(codeStep.getByTestId('signin-verify-code'))
    expect(onVerifyCode).toHaveBeenCalledWith({ email: 'a@b.co', code: '129456' })
    fireEvent.press(codeStep.getByTestId('signin-resend-code'))
    expect(onResendCode).toHaveBeenCalledWith('a@b.co')
  })

  describe('the first code cell, which also takes a whole code', () => {
    const codeStep = (initialCode: string) => {
      const view = render(
        <SignInScreen
          sport="basketball"
          scheme="chalkboard"
          initialStep="code"
          initialEmail="a@b.co"
          initialCode={initialCode}
          testID="signin"
        />,
        { wrapper: AllTheProviders }
      )
      const cell = (index: number) => view.getByTestId(`signin-code-input-digit-${index}`)
      return {
        first: () => cell(0),
        code: () => [0, 1, 2, 3, 4, 5].map((index) => cell(index).props.value).join(''),
      }
    }
    /** The field hands over its whole text, cut at maxLength, as a phone does. */
    const enter = (field: ReturnType<ReturnType<typeof codeStep>['first']>, text: string) =>
      fireEvent.changeText(field, text.slice(0, field.props.maxLength))

    it.each([
      ['after the digit', '19', '923456'],
      ['before the digit', '91', '923456'],
      ['the same digit again', '11', '123456'],
      ['over the selected digit', '9', '923456'],
    ])('replaces only the first digit: typed %s', (_where, text, code) => {
      const step = codeStep('123456')
      fireEvent(step.first(), 'focus')
      enter(step.first(), text)
      expect(step.code()).toBe(code)
    })

    it('replaces a lone first digit', () => {
      const step = codeStep('1')
      fireEvent(step.first(), 'focus')
      enter(step.first(), '19')
      expect(step.code()).toBe('9')
    })

    it('fills all six from a pasted or autofilled code', () => {
      for (const [held, text] of [
        ['', '482910'],
        ['123456', '482910'],
        ['123456', '182910'],
        // Pasted after the digit that is there
        ['123456', '1482910'],
        ['1', '1482910'],
      ]) {
        const step = codeStep(held)
        fireEvent(step.first(), 'focus')
        enter(step.first(), text)
        expect(step.code()).toBe(text.slice(-6))
      }
    })

    it.each([
      ['before the digit', 0, '1829101', '182910'],
      ['after the digit', 1, '1182911', '182911'],
    ])(
      'fills all six from a code that starts with the digit there: pasted %s',
      (_where, caret, text, code) => {
        const step = codeStep('123456')
        fireEvent(step.first(), 'focus')
        const caretAt = (at: number) =>
          fireEvent(step.first(), 'selectionChange', {
            nativeEvent: { selection: { start: at, end: at } },
          })
        caretAt(caret)
        // Some platforms report where the cursor landed before the new text
        caretAt(caret + 6)
        enter(step.first(), text)
        expect(step.code()).toBe(code)
      }
    )

    it('keeps every digit of a part of a code pasted over the selected digit', () => {
      const step = codeStep('123456')
      fireEvent(step.first(), 'focus')
      enter(step.first(), '508')
      expect(step.code()).toBe('508456')
    })

    it('keeps every digit typed before the focus has moved on', () => {
      const step = codeStep('')
      fireEvent(step.first(), 'focus')
      for (const text of ['4', '42', '424', '4242', '42424', '424242']) enter(step.first(), text)
      expect(step.code()).toBe('424242')
    })
  })

  it('blocks duplicate Enter submits while isSubmitting is true', () => {
    const onSendCode = jest.fn()
    const onVerifyCode = jest.fn()
    const emailStep = render(
      <SignInScreen
        sport="basketball"
        scheme="chalkboard"
        initialEmail="a@b.co"
        isSubmitting
        onSendCode={onSendCode}
        testID="signin"
      />,
      { wrapper: AllTheProviders }
    )
    fireEvent(emailStep.getByTestId('signin-email-input'), 'submitEditing')
    expect(onSendCode).not.toHaveBeenCalled()
    emailStep.unmount()

    const codeStep = render(
      <SignInScreen
        sport="basketball"
        scheme="chalkboard"
        initialStep="code"
        initialEmail="a@b.co"
        initialCode="123456"
        isSubmitting
        onVerifyCode={onVerifyCode}
        testID="signin"
      />,
      { wrapper: AllTheProviders }
    )
    fireEvent(codeStep.getByTestId('signin-code-input-digit-5'), 'submitEditing')
    fireEvent(codeStep.getByTestId('signin-code-input-digit-5'), 'submitEditing')
    expect(onVerifyCode).not.toHaveBeenCalled()
  })
})
