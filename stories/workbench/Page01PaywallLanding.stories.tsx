import React from 'react'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { expect, fn, userEvent, within } from 'storybook/test'
import { PaywallScreen } from '../../components/screens/onboarding/PaywallScreen'
import { LandingScreen } from '../../components/screens/onboarding/LandingScreen'
import { resolveSportSlug, sportTheme, type Scheme } from '../../lib/sportTokens'
import { figmaDesign } from './frame/design'
import { useFrame } from './frame/StoryFrame'

const FORBIDDEN_COPY = [/\b1[23]\s*weeks\b/i, /\$35\b/, /\b[GS]PP\b/, /\bSSP\b/] as const

function hexToRgbString(hex: string): string {
  const raw = hex.startsWith('#') ? hex.slice(1) : hex
  const r = Number.parseInt(raw.slice(0, 2), 16)
  const g = Number.parseInt(raw.slice(2, 4), 16)
  const b = Number.parseInt(raw.slice(4, 6), 16)
  return `rgb(${r}, ${g}, ${b})`
}

function assertNoForbiddenCopy(root: HTMLElement) {
  const text = root.textContent ?? ''
  for (const pattern of FORBIDDEN_COPY) {
    expect(text).not.toMatch(pattern)
  }
}

interface Page01StoryArgs {
  onStartTraining?: () => void
  onRestorePurchase?: () => void
  onDismiss?: () => void
  onBuildPlay?: () => void
  onSignIn?: () => void
  onReplay?: () => void
}

function PaywallStory({ onStartTraining, onRestorePurchase, onDismiss }: Page01StoryArgs) {
  const { sport, scheme } = useFrame()
  return (
    <PaywallScreen
      sport={sport}
      scheme={scheme}
      onStartTraining={onStartTraining}
      onRestorePurchase={onRestorePurchase}
      onDismiss={onDismiss}
    />
  )
}

function LandingStory({ onBuildPlay, onSignIn, onReplay }: Page01StoryArgs) {
  const { sport, scheme } = useFrame()
  return (
    <LandingScreen
      sport={sport}
      scheme={scheme}
      onBuildPlay={onBuildPlay}
      onSignIn={onSignIn}
      onReplay={onReplay}
    />
  )
}

const meta = {
  title: 'Page 01 · Onboarding/Paywall & Landing',
  component: PaywallStory,
  parameters: figmaDesign('43:1432'),
} satisfies Meta<typeof PaywallStory>

export default meta

export const Paywall: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1432'),
  args: {
    onStartTraining: fn(),
    onRestorePurchase: fn(),
    onDismiss: fn(),
  },
  render: (args) => <PaywallStory {...args} />,
  play: async ({ canvasElement, globals, args }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)

    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
    const theme = sportTheme(resolveSportSlug(sport), scheme)

    const boardStill = canvas.getByTestId('paywall-board-still')
    const startBtn = canvas.getByTestId('paywall-start-button')
    const restoreBtn = canvas.getByTestId('paywall-restore-action')
    const dismissBtn = canvas.getByTestId('paywall-dismiss-action')

    await expect(boardStill).toBeVisible()
    await expect(startBtn).toBeVisible()
    await expect(restoreBtn).toBeVisible()
    await expect(dismissBtn).toBeVisible()

    const primaryBg = window.getComputedStyle(startBtn).backgroundColor
    expect(primaryBg).toBe(hexToRgbString(theme.button.hex))
    expect(primaryBg).not.toBe(hexToRgbString(theme.marker.hex))
    expect(primaryBg).not.toBe('rgb(37, 99, 235)')

    await userEvent.click(startBtn)
    await expect(args.onStartTraining).toHaveBeenCalled()

    await userEvent.click(restoreBtn)
    await expect(args.onRestorePurchase).toHaveBeenCalled()

    await userEvent.click(dismissBtn)
    await expect(args.onDismiss).toHaveBeenCalled()
  },
}

export const LandingPhone: StoryObj<typeof meta> = {
  parameters: figmaDesign('43:1453'),
  args: {
    onBuildPlay: fn(),
    onSignIn: fn(),
    onReplay: fn(),
  },
  render: (args) => <LandingStory {...args} />,
  play: async ({ canvasElement, globals, args }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)

    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
    const theme = sportTheme(resolveSportSlug(sport), scheme)

    const boardBefore = canvas.getByTestId('landing-play-board')
    const buildBtn = canvas.getByTestId('landing-build-button')
    const replayBtn = canvas.getByTestId('landing-replay-action')
    const signInBtn = canvas.getByTestId('landing-sign-in-action')

    await expect(boardBefore).toBeVisible()
    await expect(buildBtn).toBeVisible()
    await expect(replayBtn).toBeVisible()
    await expect(signInBtn).toBeVisible()

    const primaryBg = window.getComputedStyle(buildBtn).backgroundColor
    expect(primaryBg).toBe(hexToRgbString(theme.button.hex))
    expect(primaryBg).not.toBe(hexToRgbString(theme.marker.hex))
    expect(primaryBg).not.toBe('rgb(37, 99, 235)')

    await userEvent.click(buildBtn)
    await expect(args.onBuildPlay).toHaveBeenCalled()

    await userEvent.click(signInBtn)
    await expect(args.onSignIn).toHaveBeenCalled()

    await userEvent.click(replayBtn)
    await expect(args.onReplay).toHaveBeenCalled()
    const boardAfter = canvas.getByTestId('landing-play-board')
    await expect(boardAfter).toBeVisible()
    expect(boardAfter).not.toBe(boardBefore)
  },
}

export const LandingFluid: StoryObj<typeof meta> = {
  parameters: { ...figmaDesign('43:1453'), frame: 'fluid' },
  args: {
    onBuildPlay: fn(),
    onSignIn: fn(),
    onReplay: fn(),
  },
  render: (args) => <LandingStory {...args} />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)

    const sport = typeof globals.sport === 'string' ? globals.sport : 'basketball'
    const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
    const theme = sportTheme(resolveSportSlug(sport), scheme)

    const board = canvas.getByTestId('landing-play-board')
    const buildBtn = canvas.getByTestId('landing-build-button')

    await expect(board).toBeVisible()
    await expect(buildBtn).toBeVisible()

    const primaryBg = window.getComputedStyle(buildBtn).backgroundColor
    expect(primaryBg).toBe(hexToRgbString(theme.button.hex))
    expect(primaryBg).not.toBe(hexToRgbString(theme.marker.hex))
  },
}
