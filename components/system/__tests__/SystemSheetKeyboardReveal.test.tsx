import React, { useContext } from 'react'
import { Keyboard, Platform, TextInput } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider, Text } from 'tamagui'
import config from '../../../tamagui.config'
import { FeedbackField } from '../../feedback/FeedbackParts'
import { SheetFieldFocusContext, SystemSheet } from '../SystemSheet'

// #388: on Android, Gboard covered the lower multiline field in the feedback
// sheets. Sheets that opt in scroll the focused field above the keyboard; the
// geometry is covered in lib/__tests__/keyboardReveal.test.ts.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}))

jest.setTimeout(20000)

const Providers = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

type Listener = (event?: unknown) => void

function captureKeyboard() {
  const listeners: Record<string, Listener[]> = {}
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, cb: Listener) => {
    ;(listeners[name] ??= []).push(cb)
    return {
      remove: () => {
        listeners[name] = (listeners[name] ?? []).filter((l) => l !== cb)
      },
    }
  }) as never)
  return (name: string, event?: unknown) => (listeners[name] ?? []).forEach((cb) => cb(event))
}

function RevealProbe() {
  const reveal = useContext(SheetFieldFocusContext)
  return <Text testID="probe">{reveal ? 'reveals' : 'static'}</Text>
}

function renderSheet(revealFocusedInput: boolean) {
  return render(
    <SystemSheet
      open
      onOpenChange={jest.fn()}
      sport="basketball"
      scheme="chalkboard"
      title="Report a bug"
      revealFocusedInput={revealFocusedInput}
      testID="sheet"
    >
      <RevealProbe />
    </SystemSheet>,
    { wrapper: Providers }
  )
}

describe('SystemSheet focused-field reveal', () => {
  const originalOS = Platform.OS

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOS })
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  function setOS(os: typeof Platform.OS) {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: os })
  }

  it('reveals the focused field after the keyboard opens on Android', () => {
    setOS('android')
    jest.useFakeTimers()
    const emit = captureKeyboard()
    const focused = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined)
    const { getByTestId } = renderSheet(true)
    expect(getByTestId('probe').props.children).toBe('reveals')

    act(() => emit('keyboardDidShow', { endCoordinates: { screenY: 520, height: 300 } }))
    expect(focused).not.toHaveBeenCalled()
    act(() => jest.advanceTimersByTime(300))
    expect(focused).toHaveBeenCalledTimes(1)
  })

  it('does nothing when the keyboard is closed', () => {
    setOS('android')
    jest.useFakeTimers()
    captureKeyboard()
    const focused = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(undefined)
    renderSheet(true)
    act(() => jest.advanceTimersByTime(300))
    expect(focused).not.toHaveBeenCalled()
  })

  it('stays off for sheets that do not opt in, and on iOS', () => {
    setOS('android')
    expect(renderSheet(false).getByTestId('probe').props.children).toBe('static')
    setOS('ios')
    expect(renderSheet(true).getByTestId('probe').props.children).toBe('static')
  })

  it('a feedback field asks the sheet to reveal it when it takes focus', () => {
    const reveal = jest.fn()
    const { getByTestId } = render(
      <SheetFieldFocusContext.Provider value={reveal}>
        <FeedbackField
          label="What happened?"
          value=""
          onChangeText={jest.fn()}
          maxLength={500}
          multiline
          testID="bug-details-input"
        />
      </SheetFieldFocusContext.Provider>,
      { wrapper: Providers }
    )
    fireEvent(getByTestId('bug-details-input'), 'focus')
    expect(reveal).toHaveBeenCalledTimes(1)
  })
})
