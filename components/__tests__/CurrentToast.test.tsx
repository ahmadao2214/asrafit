import React, { useEffect } from 'react'
import { StyleSheet, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { act, render } from '@testing-library/react-native'
import { ToastProvider, ToastViewport, useToastController, useToastState } from '@tamagui/toast'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { contrastRatio } from '../../lib/contrast'
import { sportTheme, type Scheme, type SportSlug } from '../../lib/sportTokens'
import { CurrentToast, toastSportColors } from '../CurrentToast'
import { useFeedbackToast, type FeedbackToastTheme } from '../feedback/useFeedbackToast'
import { SystemThemeProvider } from '../system'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

/** A style colour as lowercase #rrggbb: Tamagui gives the frame `rgba(r, g, b, 1)` and text a hex. */
function hex(color: unknown): string {
  if (String(color).startsWith('#')) return String(color).toLowerCase()
  const [r, g, b] = String(color).match(/\d+/g)!.map(Number)
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

// The old flame orange (`$accent`), which no toast paints any more.
const OLD_ACCENT = '#f97316'

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

/** The sport and scheme the toast carries. Every sport paints alike, so colour can't show it. */
function ToastSport() {
  const theme = useToastState()?.customData?.sportTheme
  return theme ? <Text testID="toast-sport">{`${theme.sport} ${theme.scheme}`}</Text> : null
}

function Toasts({ children }: { children: React.ReactNode }) {
  return (
    <TamaguiProvider config={config} defaultTheme="light">
      <ToastProvider swipeDirection="horizontal" duration={Infinity} native={[]}>
        {children}
        <CurrentToast />
        <ToastSport />
        <ToastViewport />
      </ToastProvider>
    </TamaguiProvider>
  )
}

/** Shows a toast the way a non-feedback caller would: Tamagui's controller, no theme. */
function PlainToast() {
  const toast = useToastController()
  useEffect(() => {
    toast.show('Saved', { message: 'Your changes are in.' })
  }, [toast])
  return null
}

/** Shows the feedback success toast the way the Bug, Idea and Rating sheets do. */
function FeedbackToast(props: FeedbackToastTheme) {
  const toast = useFeedbackToast(props)
  useEffect(() => {
    toast.show('Bug report sent', 'Thanks for helping us catch this.')
    // Show once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

async function renderToast(ui: React.ReactElement) {
  const utils = render(<Toasts>{ui}</Toasts>)
  await act(async () => {})
  const frame = flatStyle(utils.getByTestId('current-toast'))
  const title = flatStyle(utils.getByText('Bug report sent'))
  const message = flatStyle(utils.getByText('Thanks for helping us catch this.'))
  return { ...utils, frame, title, message }
}

describe('CurrentToast', () => {
  const cases: [SportSlug, Scheme][] = [
    ['basketball', 'whiteboard'],
    ['basketball', 'chalkboard'],
    ['soccer', 'whiteboard'],
    ['soccer', 'chalkboard'],
  ]

  it.each(cases)(
    'paints the %s feedback toast in the %s scheme with AA contrast',
    async (sport, scheme) => {
      const tokens = sportTheme(sport, scheme)
      const { frame, title, message } = await renderToast(
        <FeedbackToast sport={sport} scheme={scheme} />
      )

      expect(hex(frame.backgroundColor)).toBe(tokens.instrumentBackground.hex.toLowerCase())
      expect(hex(frame.borderColor ?? frame.borderTopColor)).toBe(tokens.marker.hex.toLowerCase())
      expect(hex(frame.backgroundColor)).not.toBe(OLD_ACCENT)
      expect(hex(title.color)).toBe(tokens.marker.hex.toLowerCase())
      const words = scheme === 'chalkboard' ? tokens.chalk : tokens.ink
      expect(hex(message.color)).toBe(words.hex.toLowerCase())
      expect(contrastRatio(hex(message.color), hex(frame.backgroundColor))).toBeGreaterThanOrEqual(
        4.5
      )
      expect({
        pair: `${sport}/${scheme}`,
        passesAA: contrastRatio(hex(title.color), hex(frame.backgroundColor)) >= 4.5,
      }).toEqual({ pair: `${sport}/${scheme}`, passesAA: true })
    }
  )

  it('takes the sport and scheme from the surrounding system theme when the sheet passes none', async () => {
    const { title, getByTestId } = await renderToast(
      <SystemThemeProvider sport="soccer" scheme="chalkboard">
        <FeedbackToast />
      </SystemThemeProvider>
    )

    expect(getByTestId('toast-sport')).toHaveTextContent('soccer chalkboard')
    expect(hex(title.color)).toBe(sportTheme('soccer', 'chalkboard').marker.hex.toLowerCase())
  })

  it('resolves a display name or legacy sport to its slug before it reaches the toast', async () => {
    const { getByTestId } = await renderToast(<FeedbackToast sport="track" scheme="whiteboard" />)

    expect(getByTestId('toast-sport')).toHaveTextContent('track-sprints-jumps whiteboard')
  })

  it('paints a toast that carries no theme in the accent, for the device scheme', async () => {
    const { getByTestId, getByText } = render(
      <Toasts>
        <PlainToast />
      </Toasts>
    )
    await act(async () => {})

    const theme = sportTheme('basketball', 'whiteboard')
    expect(hex(flatStyle(getByTestId('current-toast')).backgroundColor)).toBe(
      theme.instrumentBackground.hex
    )
    expect(hex(flatStyle(getByText('Saved')).color)).toBe(theme.marker.hex)
  })
})

describe('toastSportColors', () => {
  it('ignores anything but a known sport and scheme', () => {
    expect(toastSportColors(undefined)).toBeNull()
    expect(toastSportColors({})).toBeNull()
    expect(
      toastSportColors({
        sportTheme: { sport: 'curling', scheme: 'chalkboard' },
      })
    ).toBeNull()
    expect(toastSportColors({ sportTheme: { sport: 'soccer', scheme: 'neon' } })).toBeNull()
    expect(toastSportColors({ sportTheme: 'soccer' })).toBeNull()
  })
})
