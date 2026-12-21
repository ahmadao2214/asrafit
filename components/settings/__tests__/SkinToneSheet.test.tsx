import React, { useState } from 'react'
import { AccessibilityInfo, Platform } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'
import {
  SkinToneSheet,
  SKIN_TONE_NOT_KEPT,
  SKIN_TONE_PREVIEW_SLUG,
  SKIN_TONE_SAVE_ERROR,
} from '../SkinToneSheet'
import type { SkinTone } from '../../../lib/exerciseFigure/skinTone'

const mockFigure = jest.fn()
// true: the figure can't draw here (Expo Go, no WebGPU), so it renders its fallback
let mockNoFigure = false
jest.mock('../../exercise-figure/ExerciseDemoFigure', () => ({
  ExerciseDemoFigure: (props: { fallback?: React.ReactNode }) => {
    mockFigure(props)
    return mockNoFigure ? props.fallback : null
  },
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

function Harness({ initial = 'b' as SkinTone, onChange = jest.fn(), saveFailed = false }) {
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
        saveFailed={saveFailed}
      />
    </TamaguiProvider>
  )
}

const lastFigure = () =>
  mockFigure.mock.calls.at(-1)?.[0] as {
    skinTone: SkinTone
    slug: string
  }

describe('SkinToneSheet', () => {
  beforeEach(() => {
    mockFigure.mockClear()
    mockNoFigure = false
  })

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
      expect.objectContaining({
        skinTone: 'b',
        slug: SKIN_TONE_PREVIEW_SLUG,
        holdOpeningPose: true,
      })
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

  it('fits five 44 pt targets on a 320 pt screen inside the sheet padding', async () => {
    const view = render(<Harness />)
    await act(async () => {})
    const widths = ['a', 'b', 'c', 'd', 'e'].map((t) => {
      const node = view.getByTestId(`settings-skin-tone-${t}`)
      const style = [node.props.style].flat().reduce((acc, s) => ({ ...acc, ...s }), {})
      expect(style.width).toBeGreaterThanOrEqual(44)
      return style.width as number
    })
    // $2 gaps (8 pt) between swatches; the sheet pads 16 pt each side
    const row = widths.reduce((sum, w) => sum + w, 0) + 4 * 8
    expect(row).toBeLessThanOrEqual(320 - 2 * 16)
  })

  it('without a live figure, shows the tone and says the preview is unavailable', async () => {
    mockNoFigure = true
    const view = render(<Harness initial="d" />)
    await act(async () => {})
    const hidden = { includeHiddenElements: true }
    expect(view.getByTestId('settings-skin-tone-preview-fallback-d', hidden)).toBeTruthy()
    expect(view.getByText("Live preview isn't available on this device.")).toBeTruthy()
    // the swatches stay usable: a tap still chooses, and the fallback follows the tone
    fireEvent.press(view.getByTestId('settings-skin-tone-a'))
    expect(view.getByTestId('settings-skin-tone-preview-fallback-a', hidden)).toBeTruthy()
    expect(view.getByTestId('settings-skin-tone-a').props.accessibilityState.checked).toBe(true)
  })

  it('says when a choice could not be kept, and stays quiet otherwise', async () => {
    const quiet = render(<Harness />)
    await act(async () => {})
    expect(quiet.queryByTestId('settings-skin-tone-error')).toBeNull()
    quiet.unmount()
    const view = render(<Harness initial="d" saveFailed />)
    await act(async () => {})
    const error = view.getByTestId('settings-skin-tone-error')
    expect(error.props.accessibilityLiveRegion).toBe('polite')
    expect(view.getByText(SKIN_TONE_SAVE_ERROR)).toBeTruthy()
    // the shown choice is kept
    expect(view.getByTestId('settings-skin-tone-d').props.accessibilityState.checked).toBe(true)
  })

  describe('saying a failed save', () => {
    const os = Platform.OS
    let announce: jest.SpyInstance
    const setOS = (value: string) =>
      Object.defineProperty(Platform, 'OS', { value, configurable: true })
    beforeEach(() => {
      announce = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibility')
        .mockImplementation(() => {})
    })
    afterEach(() => {
      announce.mockRestore()
      setOS(os)
    })
    const sheet = (open: boolean, saveFailed: boolean) => (
      <TamaguiProvider config={config}>
        <SkinToneSheet
          open={open}
          value="e"
          onChange={() => {}}
          onClose={() => {}}
          sport="basketball"
          scheme="chalkboard"
          saveFailed={saveFailed}
        />
      </TamaguiProvider>
    )

    it.each([true, false])('updates an existing web live region when open=%s', async (open) => {
      setOS('web')
      const view = render(sheet(open, false))
      await act(async () => {})
      const status = view.getByTestId('settings-skin-tone-status')
      expect(status.props.children).toBe('')
      view.rerender(sheet(open, true))
      expect(view.getByTestId('settings-skin-tone-status')).toBe(status)
      expect(status.props.children).toBe(open ? SKIN_TONE_SAVE_ERROR : SKIN_TONE_NOT_KEPT)
      expect(announce).not.toHaveBeenCalled()
    })

    it('never says a failure that was already there when it mounted', async () => {
      setOS('ios')
      const view = render(sheet(false, true))
      await act(async () => {})
      view.rerender(sheet(true, true))
      await act(async () => {})
      expect(announce).not.toHaveBeenCalled()
    })

    it('says a new failure once: on iOS while open, where there is no live region', async () => {
      setOS('ios')
      const view = render(sheet(true, false))
      await act(async () => {})
      view.rerender(sheet(true, true))
      await act(async () => {})
      view.rerender(sheet(false, true))
      await act(async () => {})
      view.rerender(sheet(true, true))
      await act(async () => {})
      expect(announce.mock.calls).toEqual([[SKIN_TONE_SAVE_ERROR]])
    })

    it("leaves an open sheet's failure to its live region on Android", async () => {
      setOS('android')
      const view = render(sheet(true, false))
      await act(async () => {})
      view.rerender(sheet(true, true))
      await act(async () => {})
      expect(view.getByTestId('settings-skin-tone-error').props.accessibilityLiveRegion).toBe(
        'polite'
      )
      expect(announce).not.toHaveBeenCalled()
    })

    it('says a failure that lands after the sheet closed, on iOS and Android', async () => {
      for (const platform of ['ios', 'android']) {
        setOS(platform)
        announce.mockClear()
        const view = render(sheet(false, false))
        await act(async () => {})
        view.rerender(sheet(false, true))
        await act(async () => {})
        expect({ platform, calls: announce.mock.calls }).toEqual({
          platform,
          calls: [[SKIN_TONE_NOT_KEPT]],
        })
        view.unmount()
      }
    })
  })

  it('on web, Use default moves focus to the default swatch before it goes away', async () => {
    const os = Platform.OS
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true })
    try {
      const order: string[] = []
      const onChange = jest.fn((next: SkinTone) => order.push(`choose ${next}`))
      const view = render(<Harness initial="e" onChange={onChange} />)
      await act(async () => {})
      // the default swatch's node (Jest's View stand-in) records the focus it is given
      const node = view.UNSAFE_root.findAll(
        (n) =>
          n.props.testID === 'settings-skin-tone-b' &&
          typeof (n.instance as { focus?: unknown } | null)?.focus === 'function'
      )[0]?.instance as { focus: () => void }
      jest.spyOn(node, 'focus').mockImplementation(() => order.push('focus default'))
      fireEvent.press(view.getByTestId('settings-skin-tone-reset'))
      expect(order).toEqual(['focus default', 'choose b'])
      expect(view.queryByTestId('settings-skin-tone-reset')).toBeNull()
      // the default swatch is now the group's one tab stop
      expect(view.getByTestId('settings-skin-tone-b').props.tabIndex).toBe(0)
    } finally {
      Object.defineProperty(Platform, 'OS', { value: os, configurable: true })
    }
  })
})
