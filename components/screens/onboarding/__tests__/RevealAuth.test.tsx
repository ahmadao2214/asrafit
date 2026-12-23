import React from 'react'
import {
  ScrollView,
  StyleSheet,
  TextInput,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { Path, Svg } from 'react-native-svg'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { SPORT_MARKS } from '../../../../lib/sportMarks'
import { LAUNCH_COPPER, MUTED_ALPHA, sportTheme, type Scheme } from '../../../../lib/sportTokens'
import { hexWithAlpha, SystemSheet } from '../../../system'
import { BugReporter } from '../../../feedback/BugAction'
import { FirstRunLoading } from '../FirstRunLoading'
import { FirstRunShell } from '../FirstRunShell'
import { FirstRunRevealScreen } from '../FirstRunRevealScreen'
import { SavePlanSheet } from '../SavePlanSheet'
import { SignInScreen } from '../SignInScreen'
import { SplashScreen } from '../SplashScreen'

jest.mock('expo-router', () => ({ useIsFocused: () => true }))
jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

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

const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']

it('keeps the whole intake free of bug controls even when reporting is available', () => {
  const view = render(
    <BugReporter.Provider value={{ current: 'sport', reporting: false, open: jest.fn() }}>
      <SplashScreen />
      <FirstRunLoading />
      <FirstRunShell
        sport="soccer"
        scheme="chalkboard"
        step={1}
        boardVariant="stage1"
        title="Your sport"
        primaryLabel="Continue"
      >
        {null}
      </FirstRunShell>
      <FirstRunRevealScreen sport="soccer" scheme="chalkboard" trainingDays={[1, 3, 5]} />
    </BugReporter.Provider>,
    { wrapper: AllTheProviders }
  )
  expect(view.queryAllByTestId('report-bug')).toHaveLength(0)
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
      // the lead line matches the F in the mark above it, not the app's accent
      expect(flatStyle(rendered.getByText('Earn your spot.')).color).toBe(LAUNCH_COPPER[scheme])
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
  })

  it.each(SCHEMES)(
    'renders boardSurface ground, SportBoard reveal, plain-word phases, facts, and neutral save CTA on %s',
    (scheme) => {
      const theme = sportTheme('soccer', scheme)
      const onBack = jest.fn()
      const onSavePlan = jest.fn()
      const onAdjustAnswers = jest.fn()

      const rendered = render(
        <FirstRunRevealScreen
          sport="soccer"
          scheme={scheme}
          trainingDays={[1, 3, 5]}
          seasonStart="2027-05-15"
          firstSessionLabel="Tomorrow"
          onBack={onBack}
          onSavePlan={onSavePlan}
          onAdjustAnswers={onAdjustAnswers}
          testID="reveal"
        />,
        { wrapper: AllTheProviders }
      )

      expect(flatStyle(rendered.getByTestId('reveal')).backgroundColor).toBe(theme.boardSurface.hex)
      expect(rendered.getByText('FINAL')).toBeTruthy()
      expect(rendered.getByTestId('reveal-board')).toBeTruthy()
      expect(rendered.UNSAFE_queryAllByType(Svg as React.ComponentType)).toHaveLength(1)

      // Plain phase words with zero background fill.
      for (const phase of ['build', 'train', 'sharpen'] as const) {
        const phaseStyle = flatStyle(rendered.getByTestId(`reveal-phase-${phase}`))
        expect(phaseStyle.backgroundColor).toBeUndefined()
      }
      expect(rendered.getByText('Build')).toBeTruthy()
      expect(rendered.getByText('Train')).toBeTruthy()
      expect(rendered.getByText('Sharpen')).toBeTruthy()

      // Schedule facts.
      expect(rendered.getByText('Tomorrow')).toBeTruthy()
      expect(rendered.getByText('3 days / week')).toBeTruthy()
      expect(rendered.getByText('Sat, May 15')).toBeTruthy()
      expect(flatStyle(rendered.getByTestId('reveal-rhythm-value')).fontVariant).toEqual([
        'tabular-nums',
      ])
      expect(flatStyle(rendered.getByTestId('reveal-payoff')).fontVariant).toEqual(['tabular-nums'])
      expect(flatStyle(rendered.getByTestId('reveal-payoff')).color).toBe(theme.marker.hex)

      // Primary neutral CTA uses theme.button (never marker).
      const saveBtn = rendered.getByTestId('reveal-save-plan')
      const saveStyle = flatStyle(saveBtn)
      expect(saveStyle.backgroundColor).toBe(theme.button.hex)
      expect(saveStyle.backgroundColor).not.toBe(theme.marker.hex)

      fireEvent.press(saveBtn)
      expect(onSavePlan).toHaveBeenCalledTimes(1)

      fireEvent.press(rendered.getByTestId('reveal-adjust-answers'))
      expect(onAdjustAnswers).toHaveBeenCalledTimes(1)

      fireEvent.press(rendered.getByTestId('reveal-back'))
      expect(onBack).toHaveBeenCalledTimes(1)

      // Replay triggers without crashing.
      fireEvent.press(rendered.getByTestId('reveal-replay'))
      expect(rendered.getByTestId('reveal-board')).toBeTruthy()
    }
  )

  it('shows Open season when seasonStart is null', () => {
    const { getByText } = render(
      <FirstRunRevealScreen
        sport="basketball"
        scheme="chalkboard"
        seasonStart={null}
        trainingDays={[1, 2, 4, 5]}
        testID="reveal-open"
      />,
      { wrapper: AllTheProviders }
    )

    expect(getByText('Open season')).toBeTruthy()
    expect(getByText('4 days / week')).toBeTruthy()
  })
})

describe('SavePlanSheet', () => {
  beforeEach(() => {
    mockReduced.value = false
  })

  it('opens, renders hairline OAuth buttons, validates email in words colour, and submits valid email', () => {
    const theme = sportTheme('basketball', 'chalkboard')
    const wordsHex = theme.chalk.hex
    const onSubmitEmail = jest.fn()
    const onContinueWithGoogle = jest.fn()
    const onContinueWithApple = jest.fn()

    const { getByTestId, getByText, queryByTestId } = render(
      <SavePlanSheet
        open
        onOpenChange={jest.fn()}
        sport="basketball"
        scheme="chalkboard"
        onContinueWithGoogle={onContinueWithGoogle}
        onContinueWithApple={onContinueWithApple}
        onSubmitEmail={onSubmitEmail}
        testID="save-sheet"
      />,
      { wrapper: AllTheProviders }
    )

    expect(getByText('Save your plan')).toBeTruthy()
    expect(getByText('Keep your training play synced across devices.')).toBeTruthy()

    // Hairline outline buttons: transparent fill, 1px border in words at 0.72 opacity.
    const googleBtn = getByTestId('save-sheet-google')
    const googleStyle = flatStyle(googleBtn)
    expect(googleStyle.backgroundColor).toBe('transparent')
    expect(googleStyle.borderWidth).toBe(1)
    expect(googleStyle.borderColor).toBe(hexWithAlpha(wordsHex, MUTED_ALPHA))
    expect(googleStyle.minHeight).toBe(48)

    fireEvent.press(googleBtn)
    fireEvent.press(getByTestId('save-sheet-apple'))
    expect(onContinueWithGoogle).not.toHaveBeenCalled()
    expect(onContinueWithApple).not.toHaveBeenCalled()
    expect(getByTestId('save-sheet-accept').props.accessibilityLabel).toMatch(
      /^I agree to the Terms/
    )
    fireEvent.press(getByTestId('save-sheet-accept'))
    fireEvent.press(googleBtn)
    expect(onContinueWithGoogle).toHaveBeenCalledTimes(1)

    fireEvent.press(getByTestId('save-sheet-apple'))
    expect(onContinueWithApple).toHaveBeenCalledTimes(1)

    // Empty email validation in words colour (never red).
    fireEvent.press(getByTestId('save-sheet-submit'))
    expect(onSubmitEmail).not.toHaveBeenCalled()
    const errorNode = getByTestId('save-sheet-email-error')
    expect(getByText('Enter your email address to save your plan.')).toBeTruthy()
    expect(flatStyle(errorNode).color).toBe(wordsHex)

    // Typing clears validation and valid email submits trimmed value.
    const input = getByTestId('save-sheet-email-input')
    fireEvent.changeText(input, '  athlete@wanderfit.test  ')
    expect(queryByTestId('save-sheet-email-error')).toBeNull()

    fireEvent.press(getByTestId('save-sheet-submit'))
    expect(onSubmitEmail).toHaveBeenCalledWith('athlete@wanderfit.test')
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
    expect(getByText('Create your account for a@b.co.')).toBeTruthy()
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
    expect(getByText('Signed in as a@b.co')).toBeTruthy()
    expect(queryByTestId('sheet-google')).toBeNull()
    expect(queryByTestId('sheet-email-input')).toBeNull()
    fireEvent.press(getByTestId('sheet-signed-in'))
    expect(onSaveSignedIn).not.toHaveBeenCalled()
    fireEvent.press(getByTestId('sheet-accept'))
    fireEvent.press(getByTestId('sheet-signed-in'))
    expect(onSaveSignedIn).toHaveBeenCalled()
  })

  it('holds while the plan saves', () => {
    const { getByTestId, getByText } = render(<SavePlanSheet {...base} step="saving" />, {
      wrapper: AllTheProviders,
    })
    expect(getByTestId('sheet-saving')).toBeTruthy()
    expect(getByText('Saving your plan…')).toBeTruthy()
  })

  it('hops the sport just picked beside the saving words, basketball included', () => {
    const hidden = { includeHiddenElements: true }
    const view = render(<SavePlanSheet {...base} sport="soccer" step="saving" />, {
      wrapper: AllTheProviders,
    })
    const drawn = () =>
      view
        .getByTestId('loading-mark', hidden)
        .findAllByType(Path)
        .map((path) => path.props.d)
    expect(drawn()).toEqual(SPORT_MARKS.soccer.map((layer) => layer.d))
    view.rerender(<SavePlanSheet {...base} sport="basketball" step="saving" />)
    expect(drawn()).toEqual(SPORT_MARKS.basketball.map((layer) => layer.d))
  })

  it.each([
    ['sheet-submit', {}],
    ['sheet-signed-in', { signedInAs: 'a@b.co' }],
    ['sheet-name-continue', { step: 'name' }],
    ['sheet-create', { step: 'account' }],
    ['sheet-verify', { step: 'code' }],
  ] as const)('hops the sport just picked in %s while it sends', (button, props) => {
    const view = render(<SavePlanSheet {...base} {...props} sport="soccer" isSubmitting />, {
      wrapper: AllTheProviders,
    })
    const drawn = view.getByTestId(button, { includeHiddenElements: true }).findAllByType(Path)
    expect(drawn.map((path) => path.props.d)).toEqual(SPORT_MARKS.soccer.map((layer) => layer.d))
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
  it.each(['choose', 'name', 'account', 'code'] as const)(
    'gives the sheet the %s button to keep above the keyboard',
    (step) => {
      const view = render(<SavePlanSheet {...base} step={step} />, { wrapper: AllTheProviders })
      expect(view.UNSAFE_getByType(SystemSheet).props.revealThroughRef?.current).toBeTruthy()
    }
  )

  it('guards email submit and Change email while isSubmitting is true', () => {
    const onSubmitEmail = jest.fn()
    const onChangeEmail = jest.fn()
    const choose = render(
      <SavePlanSheet {...base} initialEmail="a@b.co" isSubmitting onSubmitEmail={onSubmitEmail} />,
      { wrapper: AllTheProviders }
    )
    fireEvent(choose.getByTestId('sheet-email-input'), 'submitEditing')
    expect(onSubmitEmail).not.toHaveBeenCalled()
    choose.unmount()

    const account = render(
      <SavePlanSheet {...base} step="account" isSubmitting onChangeEmail={onChangeEmail} />,
      { wrapper: AllTheProviders }
    )
    fireEvent.press(account.getByTestId('sheet-change-email'))
    expect(onChangeEmail).not.toHaveBeenCalled()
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
