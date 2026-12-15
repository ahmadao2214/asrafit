import React from 'react'
import { StyleSheet } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { sportTheme, type Scheme } from '../../../../lib/sportTokens'
import { PaywallScreen } from '../PaywallScreen'
import { LandingScreen } from '../LandingScreen'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => false,
}))

const FORBIDDEN_COPY = [/\b1[23]\s*weeks\b/i, /\$\s*\d+/, /\b[GS]PP\b/, /\bSSP\b/] as const

function AllTheProviders({ children }: { children: React.ReactNode }) {
  return <TamaguiProvider config={config}>{children}</TamaguiProvider>
}

function collectText(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (!node || typeof node !== 'object') return ''
  if (Array.isArray(node)) return node.map(collectText).join(' ')
  const obj = node as { children?: unknown }
  return obj.children ? collectText(obj.children) : ''
}

function expectNoForbiddenCopy(tree: unknown) {
  const fullText = collectText(tree)
  for (const pattern of FORBIDDEN_COPY) {
    expect(fullText).not.toMatch(pattern)
  }
}

describe('PaywallScreen', () => {
  it.each(['chalkboard', 'whiteboard'] as const)(
    'uses instrumentBackground root, boardSurface still container, and neutral CTA on %s',
    (scheme: Scheme) => {
      const theme = sportTheme('basketball', scheme)
      const expectedLabel = scheme === 'chalkboard' ? theme.ink.hex : theme.chalk.hex

      const rendered = render(<PaywallScreen sport="basketball" scheme={scheme} />, {
        wrapper: AllTheProviders,
      })

      const rootStyle = StyleSheet.flatten(rendered.getByTestId('paywall-screen').props.style)
      const stillContainerStyle = StyleSheet.flatten(
        rendered.getByTestId('paywall-still-container').props.style
      )
      const boardStillStyle = StyleSheet.flatten(
        rendered.getByTestId('paywall-board-still').props.style
      )
      const primaryBtnStyle = StyleSheet.flatten(
        rendered.getByTestId('paywall-start-button').props.style
      )
      const primaryLabelStyle = StyleSheet.flatten(rendered.getByText('Start training').props.style)

      expect(rootStyle.backgroundColor).toBe(theme.instrumentBackground.hex)
      expect(stillContainerStyle.backgroundColor).toBe(theme.boardSurface.hex)
      expect(stillContainerStyle.borderRadius ?? stillContainerStyle.borderTopLeftRadius).toBe(12)
      expect(boardStillStyle.width).toBe(192)
      expect(boardStillStyle.height).toBe(187)

      expect(primaryBtnStyle.backgroundColor).toBe(theme.button.hex)
      expect(primaryBtnStyle.backgroundColor).not.toBe(theme.marker.hex)
      expect(primaryLabelStyle.color).toBe(expectedLabel)

      expect(rendered.getByText('Your play is ready')).toBeTruthy()
      expect(
        rendered.getByText(
          'Structured strength and conditioning built around your sport and schedule.'
        )
      ).toBeTruthy()
      expect(rendered.getByText('Phases')).toBeTruthy()
      expect(rendered.getByText('Build, Train, Sharpen')).toBeTruthy()
      expect(rendered.getByText('Weekly rhythm')).toBeTruthy()
      expect(rendered.getByText('Adapts to your training days')).toBeTruthy()
      expect(rendered.getByText('Reassessment')).toBeTruthy()
      expect(rendered.getByText('Recalibrates each phase')).toBeTruthy()
      expect(rendered.getByText('Membership details confirm at checkout')).toBeTruthy()

      expectNoForbiddenCopy(rendered.toJSON())
    }
  )

  it('fires primary, restore, and dismiss callbacks', () => {
    const onStartTraining = jest.fn()
    const onRestorePurchase = jest.fn()
    const onDismiss = jest.fn()

    const { getByTestId } = render(
      <PaywallScreen
        sport="soccer"
        scheme="chalkboard"
        onStartTraining={onStartTraining}
        onRestorePurchase={onRestorePurchase}
        onDismiss={onDismiss}
      />,
      { wrapper: AllTheProviders }
    )

    fireEvent.press(getByTestId('paywall-start-button'))
    fireEvent.press(getByTestId('paywall-restore-action'))
    fireEvent.press(getByTestId('paywall-dismiss-action'))

    expect(onStartTraining).toHaveBeenCalledTimes(1)
    expect(onRestorePurchase).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})

describe('LandingScreen', () => {
  it.each(['chalkboard', 'whiteboard'] as const)(
    'uses boardSurface root, renders SportBoard, and keeps neutral CTA on %s',
    (scheme: Scheme) => {
      const theme = sportTheme('soccer', scheme)
      const expectedLabel = scheme === 'chalkboard' ? theme.ink.hex : theme.chalk.hex

      const rendered = render(<LandingScreen sport="soccer" scheme={scheme} />, {
        wrapper: AllTheProviders,
      })

      const rootStyle = StyleSheet.flatten(rendered.getByTestId('landing-screen').props.style)
      const boardStyle = StyleSheet.flatten(rendered.getByTestId('landing-play-board').props.style)
      const primaryBtnStyle = StyleSheet.flatten(
        rendered.getByTestId('landing-build-button').props.style
      )
      const primaryLabelStyle = StyleSheet.flatten(
        rendered.getByText('Build your play').props.style
      )

      expect(rootStyle.backgroundColor).toBe(theme.boardSurface.hex)
      expect(boardStyle.maxWidth).toBe(320)
      expect(boardStyle.aspectRatio).toBeCloseTo(370 / 360)

      expect(primaryBtnStyle.backgroundColor).toBe(theme.button.hex)
      expect(primaryBtnStyle.backgroundColor).not.toBe(theme.marker.hex)
      expect(primaryLabelStyle.color).toBe(expectedLabel)

      expect(rendered.getByText('WanderFit')).toBeTruthy()
      expect(rendered.getByText('Sign in')).toBeTruthy()
      expect(rendered.getByText('Train for your season')).toBeTruthy()
      expect(
        rendered.getByText(
          'A strength and conditioning play drawn for your sport, your training days, and your first game.'
        )
      ).toBeTruthy()
      expect(rendered.getByText('Replay the play')).toBeTruthy()

      expectNoForbiddenCopy(rendered.toJSON())
    }
  )

  it('fires primary CTA, sign-in, and replay callbacks', () => {
    const onBuildPlay = jest.fn()
    const onSignIn = jest.fn()
    const onReplay = jest.fn()

    const { getByTestId } = render(
      <LandingScreen
        sport="basketball"
        scheme="chalkboard"
        onBuildPlay={onBuildPlay}
        onSignIn={onSignIn}
        onReplay={onReplay}
      />,
      { wrapper: AllTheProviders }
    )

    fireEvent.press(getByTestId('landing-build-button'))
    fireEvent.press(getByTestId('landing-sign-in-action'))
    fireEvent.press(getByTestId('landing-replay-action'))

    expect(onBuildPlay).toHaveBeenCalledTimes(1)
    expect(onSignIn).toHaveBeenCalledTimes(1)
    expect(onReplay).toHaveBeenCalledTimes(1)
    expect(getByTestId('landing-play-board')).toBeTruthy()
  })
})
