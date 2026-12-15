import React, { useState } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { YStack } from 'tamagui'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { resolveSportSlug, sportTheme, type Scheme } from '../../lib/sportTokens'
import {
  ActionButton,
  Display,
  Supporting,
  SystemThemeProvider,
  useSystemRoles,
} from '../../components/system'
import { FirstRunRevealScreen } from '../../components/screens/onboarding/FirstRunRevealScreen'
import { SavePlanSheet, type SavePlanStep } from '../../components/screens/onboarding/SavePlanSheet'
import { SignInScreen } from '../../components/screens/onboarding/SignInScreen'
import { SplashScreen } from '../../components/screens/onboarding/SplashScreen'
import { figmaDesign } from './frame/design'
import { useFrame } from './frame/StoryFrame'

function hexToRgbString(hex: string): string {
  const raw = hex.startsWith('#') ? hex.slice(1) : hex
  const r = Number.parseInt(raw.slice(0, 2), 16)
  const g = Number.parseInt(raw.slice(2, 4), 16)
  const b = Number.parseInt(raw.slice(4, 6), 16)
  return `rgb(${r}, ${g}, ${b})`
}

function assertNoForbiddenCopy(root: HTMLElement) {
  const text = root.textContent ?? ''
  expect(text).not.toMatch(/\b1[23]\s*weeks\b/i)
  expect(text).not.toMatch(/\$\s*3[5]\b/)
  expect(text).not.toMatch(/\b[GS]P[P]\b/)
  expect(text).not.toMatch(/\bSS[P]\b/)
}

function SplashStoryView({
  direction = 'mark' as const,
}: {
  direction?: 'mark' | 'word' | 'play'
}) {
  const { sport, scheme } = useFrame()
  return <SplashScreen sport={sport} scheme={scheme} direction={direction} testID="splash-story" />
}

/** The splash as the First Run opens on it (`app/(first-run)/index.tsx`). */
function SplashOpeningStoryView() {
  const { sport, scheme } = useFrame()
  return (
    <SplashScreen
      sport={sport}
      scheme={scheme}
      tagline="Let's build your plan for this season."
      primaryAction={{
        label: 'Choose your sport',
        onPress: () => {},
        testID: 'splash-story-start',
      }}
      secondaryAction={{
        label: 'I have an account',
        onPress: () => {},
        testID: 'splash-story-sign-in',
      }}
      testID="splash-story"
    />
  )
}

/** One step of the real sign-up inside the Save plan sheet, held open. */
function SavePlanStepStoryView({
  step,
  signedInAs = null,
  error,
}: {
  step: SavePlanStep
  signedInAs?: string | null
  error?: string
}) {
  const { sport, scheme } = useFrame()
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SavePlanStepInner step={step} signedInAs={signedInAs} error={error} />
    </SystemThemeProvider>
  )
}

function SavePlanStepInner({
  step,
  signedInAs,
  error,
}: {
  step: SavePlanStep
  signedInAs: string | null
  error?: string
}) {
  const { sport, scheme } = useFrame()
  const roles = useSystemRoles()
  const [open, setOpen] = useState(true)
  return (
    <YStack flex={1} bg={roles.boardSurface}>
      <SavePlanSheet
        open={open}
        onOpenChange={setOpen}
        sport={sport}
        scheme={scheme}
        step={step}
        signedInAs={signedInAs}
        codeSentTo="athlete@wanderfit.test"
        initialEmail="athlete@wanderfit.test"
        initialError={error}
        showApple={false}
        testID="step-save-sheet"
      />
    </YStack>
  )
}

function Step5RevealStoryView() {
  const { sport, scheme } = useFrame()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [savedEmail, setSavedEmail] = useState<string | null>(null)

  return (
    <YStack flex={1}>
      <FirstRunRevealScreen
        sport={sport}
        scheme={scheme}
        trainingDays={[1, 3, 5]}
        seasonStart="2027-05-15"
        ageGroup="18-35"
        years="1-2"
        firstSessionLabel="Tomorrow"
        onSavePlan={() => setSheetOpen(true)}
        testID="reveal-story"
      />
      <SavePlanSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        sport={sport}
        scheme={scheme}
        initialEmail={savedEmail ?? ''}
        onSubmitEmail={(email) => {
          setSavedEmail(email)
          setSheetOpen(false)
        }}
        testID="reveal-save-sheet"
      />
    </YStack>
  )
}

function SavePlanSheetInteractiveInner({ initialOpen = false }: { initialOpen?: boolean }) {
  const { sport, scheme } = useFrame()
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const [open, setOpen] = useState(initialOpen)
  const [savedEmail, setSavedEmail] = useState('')

  return (
    <YStack
      flex={1}
      bg={roles.instrumentBackground}
      pt={insets.top + 16}
      pb={insets.bottom + 16}
      px="$4"
      justify="center"
      gap="$4"
    >
      <YStack gap="$2">
        <Display>Save plan trigger</Display>
        <Supporting testID="save-sheet-status">
          {savedEmail ? `Saved for ${savedEmail}` : 'Tap below to open the save plan sheet.'}
        </Supporting>
      </YStack>

      <ActionButton
        testID="open-save-plan-sheet"
        label="Save my plan"
        onPress={() => setOpen(true)}
      />

      <SavePlanSheet
        open={open}
        onOpenChange={setOpen}
        sport={sport}
        scheme={scheme}
        onSubmitEmail={(email) => {
          setSavedEmail(email)
        }}
        testID="interactive-save-sheet"
      />
    </YStack>
  )
}

function SavePlanSheetInteractiveView({ initialOpen = false }: { initialOpen?: boolean }) {
  const { sport, scheme } = useFrame()
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SavePlanSheetInteractiveInner initialOpen={initialOpen} />
    </SystemThemeProvider>
  )
}

function SignInDefaultStoryView() {
  const { sport, scheme } = useFrame()
  return <SignInScreen sport={sport} scheme={scheme} testID="sign-in-default" />
}

function SignInValidationStoryView() {
  const { sport, scheme } = useFrame()
  return (
    <SignInScreen
      sport={sport}
      scheme={scheme}
      initialEmail="athlete-invalid"
      initialError="Enter a valid email address."
      testID="sign-in-validation"
    />
  )
}

const meta = {
  title: 'Page 01 · Onboarding/Splash, Reveal & Auth',
  component: SplashStoryView,
  parameters: figmaDesign('43:1264'),
} satisfies Meta<typeof SplashStoryView>

export default meta

export const Splash: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1264'),
  render: () => <SplashStoryView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)

    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
    const theme = sportTheme(resolveSportSlug(sport), scheme)

    const root = canvas.getByTestId('splash-story')
    await expect(root).toBeVisible()
    await expect(canvas.getByText('AsraFit')).toBeVisible()
    await expect(canvas.getByText('Training built around your season')).toBeVisible()

    // Instrument screen: instrumentBackground ground and zero SVG court.
    expect(window.getComputedStyle(root).backgroundColor).toBe(
      hexToRgbString(theme.instrumentBackground.hex)
    )
    expect(canvasElement.querySelectorAll('svg').length).toBe(0)
  },
}

export const SplashFirstRunOpening: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1264'),
  render: () => <SplashOpeningStoryView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)
    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
    const theme = sportTheme(resolveSportSlug(sport), scheme)

    await expect(canvas.getByText('AsraFit')).toBeVisible()
    await expect(canvas.getByText("Let's build your plan for this season.")).toBeVisible()
    // One neutral filled button; the account link is text only. Still no court.
    const start = canvas.getByTestId('splash-story-start')
    expect(window.getComputedStyle(start).backgroundColor).toBe(hexToRgbString(theme.button.hex))
    expect(
      window.getComputedStyle(canvas.getByTestId('splash-story-sign-in')).backgroundColor
    ).toBe('rgba(0, 0, 0, 0)')
    expect(canvasElement.querySelectorAll('svg').length).toBe(0)
  },
}

export const SplashWord: StoryObj<typeof meta> = {
  render: () => <SplashStoryView direction="word" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)
    await expect(canvas.getByText('AsraFit')).toBeVisible()
    await expect(canvas.getByText('Training built around your season')).toBeVisible()
    expect(canvasElement.querySelectorAll('svg').length).toBe(0)
  },
}

export const SplashPlay: StoryObj<typeof meta> = {
  render: () => <SplashStoryView direction="play" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)
    await expect(canvas.getByText('AsraFit')).toBeVisible()
    await expect(canvas.getByTestId('splash-story-play')).toBeVisible()
  },
}

export const Step5Reveal: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1369'),
  render: () => <Step5RevealStoryView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)

    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
    const theme = sportTheme(resolveSportSlug(sport), scheme)

    await expect(canvas.getByText('FINAL')).toBeVisible()
    await expect(canvas.getByTestId('reveal-story-board')).toBeVisible()
    await expect(canvas.getByText('Build')).toBeVisible()
    await expect(canvas.getByText('Train')).toBeVisible()
    await expect(canvas.getByText('Sharpen')).toBeVisible()
    await expect(canvas.getByText('Tomorrow')).toBeVisible()
    await expect(canvas.getByText('3 days / week')).toBeVisible()
    await expect(canvas.getByText('Sat, May 15')).toBeVisible()

    // Primary CTA is neutral button face, never marker.
    const saveButton = canvas.getByTestId('reveal-story-save-plan')
    const saveBg = window.getComputedStyle(saveButton).backgroundColor
    expect(saveBg).toBe(hexToRgbString(theme.button.hex))
    expect(saveBg).not.toBe(hexToRgbString(theme.marker.hex))

    // Clicking "Save my plan" opens SavePlanSheet modal dialog, then Escape dismisses cleanly.
    await userEvent.click(saveButton)
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(
      () => expect(page.getByRole('dialog', { name: 'Save your plan' })).toBeVisible(),
      { timeout: 3000 }
    )
    assertNoForbiddenCopy(page.getByRole('dialog', { name: 'Save your plan' }))

    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('dialog', { name: 'Save your plan' })).toBeNull(), {
      timeout: 3000,
    })
  },
}

export const SavePlanSheetInteractive: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1369'),
  render: () => <SavePlanSheetInteractiveView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const opener = canvas.getByTestId('open-save-plan-sheet')
    await userEvent.click(opener)

    const page = within(canvasElement.ownerDocument.body)
    await waitFor(
      () => expect(page.getByRole('dialog', { name: 'Save your plan' })).toBeVisible(),
      { timeout: 3000 }
    )
    const dialog = page.getByRole('dialog', { name: 'Save your plan' })
    assertNoForbiddenCopy(dialog)

    const consent = page.getByRole('checkbox', { name: /I agree to the Terms/ })
    await expect(consent).not.toBeChecked()
    await userEvent.click(consent)
    await expect(consent).toBeChecked()
    // Empty email shows inline validation message.
    await userEvent.click(page.getByTestId('interactive-save-sheet-submit'))
    await waitFor(() =>
      expect(page.getByText('Enter your email address to save your plan.')).toBeVisible()
    )

    // Valid email clears validation and submits cleanly.
    const emailInput = page.getByLabelText('Email address')
    await userEvent.type(emailInput, 'athlete@wanderfit.test')
    await userEvent.click(page.getByTestId('interactive-save-sheet-submit'))
    await waitFor(() => expect(page.queryByTestId('interactive-save-sheet-email-error')).toBeNull())
    await expect(canvas.getByTestId('save-sheet-status')).toHaveTextContent(
      'Saved for athlete@wanderfit.test'
    )

    // Escape dismisses modal dialog and restores focus to opener.
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('dialog', { name: 'Save your plan' })).toBeNull(), {
      timeout: 3000,
    })
    await waitFor(() => expect(opener).toHaveFocus())
  },
}

export const SavePlanSheetOpen: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1369'),
  render: () => <SavePlanSheetInteractiveView initialOpen />,
  play: async ({ canvasElement, globals }) => {
    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
    const theme = sportTheme(resolveSportSlug(sport), scheme)

    const page = within(canvasElement.ownerDocument.body)
    await waitFor(
      () => expect(page.getByRole('dialog', { name: 'Save your plan' })).toBeVisible(),
      { timeout: 3000 }
    )
    const dialog = page.getByRole('dialog', { name: 'Save your plan' })
    assertNoForbiddenCopy(dialog)

    // Hairline OAuth buttons stay transparent with 1px border (never a second filled button).
    const googleBtn = page.getByTestId('interactive-save-sheet-google')
    const appleBtn = page.getByTestId('interactive-save-sheet-apple')
    await expect(googleBtn).toBeVisible()
    await expect(appleBtn).toBeVisible()
    expect(window.getComputedStyle(googleBtn).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(window.getComputedStyle(appleBtn).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(window.getComputedStyle(googleBtn).borderTopWidth).toBe('1px')
    expect(window.getComputedStyle(appleBtn).borderTopWidth).toBe('1px')

    // Email input and neutral primary CTA remain visible while open for axe-core & screenshot capture.
    await expect(page.getByLabelText('Email address')).toBeVisible()
    const submitBtn = page.getByTestId('interactive-save-sheet-submit')
    await expect(submitBtn).toBeVisible()
    const submitBg = window.getComputedStyle(submitBtn).backgroundColor
    expect(submitBg).toBe(hexToRgbString(theme.button.hex))
    expect(submitBg).not.toBe(hexToRgbString(theme.marker.hex))
  },
}

export const SignInDefault: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1264'),
  render: () => <SignInDefaultStoryView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)
    expect(canvasElement.querySelectorAll('svg').length).toBe(0)

    // Empty email triggers inline validation.
    await userEvent.click(canvas.getByTestId('sign-in-default-send-code'))
    await waitFor(() =>
      expect(canvas.getByText('Enter your email address to continue.')).toBeVisible()
    )

    // Valid email transitions cleanly to code verification step.
    const emailInput = canvas.getByLabelText('Email address')
    await userEvent.type(emailInput, 'athlete@wanderfit.test')
    await userEvent.click(canvas.getByTestId('sign-in-default-send-code'))

    await waitFor(() => expect(canvas.getByText('Check your email')).toBeVisible())
    await expect(canvas.getByLabelText('Verification code')).toBeVisible()
    await expect(canvas.getByTestId('sign-in-default-verify-code')).toBeVisible()
  },
}

export const SignInValidation: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1264'),
  render: () => <SignInValidationStoryView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)
    expect(canvasElement.querySelectorAll('svg').length).toBe(0)

    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
    const theme = sportTheme(resolveSportSlug(sport), scheme)
    const wordsHex = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex

    const errorEl = canvas.getByTestId('sign-in-validation-error')
    await expect(errorEl).toBeVisible()
    await expect(errorEl).toHaveTextContent('Enter a valid email address.')
    expect(window.getComputedStyle(errorEl).color).toBe(hexToRgbString(wordsHex))

    // Submitting invalid email keeps validation visible on email step.
    await userEvent.click(canvas.getByTestId('sign-in-validation-send-code'))
    await expect(canvas.getByText('Sign in')).toBeVisible()
    await expect(errorEl).toBeVisible()
  },
}

async function openStepDialog(canvasElement: HTMLElement) {
  const page = within(canvasElement.ownerDocument.body)
  await waitFor(() => expect(page.getByTestId('step-save-sheet-dialog')).toBeVisible(), {
    timeout: 3000,
  })
  assertNoForbiddenCopy(page.getByTestId('step-save-sheet-dialog'))
  return page
}

export const SavePlanSheetAccount: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1369'),
  render: () => <SavePlanStepStoryView step="account" />,
  play: async ({ canvasElement }) => {
    const page = await openStepDialog(canvasElement)
    await expect(page.getByText('Create your account for athlete@wanderfit.test.')).toBeVisible()
    await expect(page.getByLabelText('First name')).toBeVisible()
    await expect(page.getByLabelText('Password')).toBeVisible()
    await expect(page.getByTestId('step-save-sheet-create')).toBeVisible()
  },
}

export const SavePlanSheetCode: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1369'),
  render: () => <SavePlanStepStoryView step="code" />,
  play: async ({ canvasElement }) => {
    const page = await openStepDialog(canvasElement)
    await expect(page.getByText('Check your email')).toBeVisible()
    await expect(page.getByLabelText('Verification code')).toBeVisible()
    await expect(page.getByTestId('step-save-sheet-verify')).toHaveAttribute(
      'aria-disabled',
      'true'
    )
  },
}

export const SavePlanSheetSignedIn: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1369'),
  render: () => (
    <SavePlanStepStoryView
      step="choose"
      signedInAs="athlete@wanderfit.test"
      error="We couldn't save your plan. Check your connection and try again."
    />
  ),
  play: async ({ canvasElement }) => {
    const page = await openStepDialog(canvasElement)
    await expect(page.getByText('Signed in as athlete@wanderfit.test')).toBeVisible()
    await expect(page.getByTestId('step-save-sheet-signed-in')).toBeVisible()
    await expect(page.queryByTestId('step-save-sheet-google')).toBeNull()
  },
}
