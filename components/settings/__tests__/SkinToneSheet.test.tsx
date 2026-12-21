import React, { useState } from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import { SkinToneSheet, SKIN_TONE_PREVIEW_SLUG } from '../SkinToneSheet'
import type { SkinTone } from '../../../lib/exerciseFigure/skinTone'

const mockFigure = jest.fn()
jest.mock('../../exercise-figure/ExerciseDemoFigure', () => ({
  ExerciseDemoFigure: (props: unknown) => {
    mockFigure(props)
    return null
  },
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

function Harness({ initial = 'b' as SkinTone, onChange = jest.fn() }) {
  const [tone, setTone] = useState<SkinTone>(initial)
  return (
    <TamaguiProvider config={config}>
      <SkinToneSheet
        open
        value={tone}
        onChange={(next) => {
          onChange(next)
          setTone(next)
        }}
        onClose={() => {}}
        sport="basketball"
        scheme="chalkboard"
      />
    </TamaguiProvider>
  )
}

const lastFigure = () => mockFigure.mock.calls.at(-1)?.[0] as { skinTone: SkinTone; slug: string }

describe('SkinToneSheet', () => {
  beforeEach(() => mockFigure.mockClear())

  it('shows B selected by default and previews the real figure in it', async () => {
    const view = render(<Harness />)
    await act(async () => {})
    const b = view.getByTestId('settings-skin-tone-b')
    expect(b.props.accessibilityState).toEqual({
      checked: true,
      selected: true,
    })
    expect(b.props.accessibilityLabel).toBe('Medium light skin tone')
    expect(view.getByTestId('settings-skin-tone-b-check')).toBeTruthy()
    expect(view.queryByTestId('settings-skin-tone-reset')).toBeNull()
    expect(lastFigure()).toEqual(
      expect.objectContaining({ skinTone: 'b', slug: SKIN_TONE_PREVIEW_SLUG })
    )
  })

  it('gives every tone a descriptive name and a 44 pt target', async () => {
    const view = render(<Harness />)
    await act(async () => {})
    const names = ['a', 'b', 'c', 'd', 'e'].map(
      (t) => view.getByTestId(`settings-skin-tone-${t}`).props.accessibilityLabel
    )
    expect(names).toEqual([
      'Light skin tone',
      'Medium light skin tone',
      'Medium skin tone',
      'Medium dark skin tone',
      'Dark skin tone',
    ])
    for (const t of ['a', 'e']) {
      const node = view.getByTestId(`settings-skin-tone-${t}`)
      const style = [node.props.style].flat().reduce((acc, s) => ({ ...acc, ...s }), {})
      expect(style.width).toBeGreaterThanOrEqual(44)
      expect(style.height).toBeGreaterThanOrEqual(44)
    }
  })

  it('applies a choice at once: selection moves, the check follows, the preview redraws', async () => {
    const onChange = jest.fn()
    const view = render(<Harness onChange={onChange} />)
    await act(async () => {})
    fireEvent.press(view.getByTestId('settings-skin-tone-d'))
    expect(onChange).toHaveBeenCalledWith('d')
    expect(view.getByTestId('settings-skin-tone-d').props.accessibilityState.checked).toBe(true)
    expect(view.getByTestId('settings-skin-tone-b').props.accessibilityState.checked).toBe(false)
    expect(view.getByTestId('settings-skin-tone-d-check')).toBeTruthy()
    expect(view.queryByTestId('settings-skin-tone-b-check')).toBeNull()
    expect(lastFigure().skinTone).toBe('d')
  })

  it('restores B with one tap', async () => {
    const onChange = jest.fn()
    const view = render(<Harness initial="e" onChange={onChange} />)
    await act(async () => {})
    fireEvent.press(view.getByTestId('settings-skin-tone-reset'))
    expect(onChange).toHaveBeenCalledWith('b')
    expect(view.getByTestId('settings-skin-tone-b').props.accessibilityState.checked).toBe(true)
    expect(view.queryByTestId('settings-skin-tone-reset')).toBeNull()
  })
})
