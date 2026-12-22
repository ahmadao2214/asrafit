import React from 'react'
import { processColor, StyleSheet } from 'react-native'
import { fireEvent, render, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { SavePlanSheet } from '../SavePlanSheet'

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 20, left: 0, right: 0 }),
}))
jest.mock('../../../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }))

const Providers = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

const base = { open: true, onOpenChange: jest.fn(), testID: 'save-plan' }

describe('Save your plan inputs', () => {
  it.each(['choose', 'name', 'account', 'code'] as const)(
    'lets iOS scroll the focused %s field above the keyboard',
    (step) => {
      const screen = render(<SavePlanSheet {...base} step={step} />, { wrapper: Providers })
      const scroll = screen.getByTestId('save-plan-scroll')
      expect(scroll.props.automaticallyAdjustKeyboardInsets).toBe(true)
      expect(scroll.props.keyboardShouldPersistTaps).toBe('handled')
    }
  )

  it('paints six boxes around one AutoFill field and submits a spaced paste once', () => {
    const onSubmitCode = jest.fn()
    const screen = render(<SavePlanSheet {...base} step="code" onSubmitCode={onSubmitCode} />, {
      wrapper: Providers,
    })
    const field = screen.getByLabelText('Verification code')
    expect(field).toHaveStyle({ width: '100%', height: '100%' })
    // Android reads the color 0 ('transparent') as unset and draws the code over the boxes.
    const color = Number(processColor(StyleSheet.flatten(field.props.style).color))
    expect(color).not.toBe(0)
    expect(color >>> 24).toBe(0)
    expect(field.props.textContentType).toBe('oneTimeCode')
    expect(field.props.autoComplete).toBe('one-time-code')
    const boxes = screen.getAllByTestId(/^save-plan-code-digit-/, { includeHiddenElements: true })
    expect(boxes).toHaveLength(6)
    fireEvent.changeText(field, '12')
    fireEvent.changeText(field, '1')
    expect(field.props.value).toBe('1')
    expect(onSubmitCode).not.toHaveBeenCalled()
    fireEvent.changeText(field, '1034 567')
    expect(onSubmitCode).toHaveBeenCalledTimes(1)
    expect(onSubmitCode).toHaveBeenCalledWith('034567')
    for (const [index, digit] of [...'034567'].entries()) {
      expect(within(boxes[index]).getByText(digit, { includeHiddenElements: true })).toBeTruthy()
    }
  })

  it('clears a rejected code and any partial digits on resend, and locks input during verification', () => {
    const onSubmitCode = jest.fn()
    const onResendCode = jest.fn()
    const props = { ...base, step: 'code' as const, onSubmitCode, onResendCode }
    const screen = render(<SavePlanSheet {...props} />, { wrapper: Providers })
    const code = () => screen.getByTestId('save-plan-code')
    fireEvent.changeText(code(), '123456')
    screen.rerender(<SavePlanSheet {...props} isSubmitting />)
    expect(code().props.editable).toBe(false)
    fireEvent.changeText(code(), '222222')
    expect(onSubmitCode).toHaveBeenCalledTimes(1)
    screen.rerender(<SavePlanSheet {...props} initialError="Try again" />)
    expect(code().props.value).toBe('')
    fireEvent.changeText(code(), '12')
    fireEvent.press(screen.getByTestId('save-plan-resend'))
    expect(onResendCode).toHaveBeenCalledTimes(1)
    expect(code().props.value).toBe('')
  })
})
