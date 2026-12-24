import React from 'react'
import {
  Dimensions,
  Platform,
  StyleSheet,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { fireEvent, render, within } from '@testing-library/react-native'
import { ChevronDown, ChevronRight } from '@tamagui/lucide-icons'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { sportTheme, type Scheme } from '../../../../lib/sportTokens'
import { FeedbackOpener } from '../../../feedback/opener'
import { SAMPLE_MAXES, maxTilesFit } from '../maxes'
import { MaxSheet } from '../MaxSheet'
import { ProfileScreen, SAMPLE_UNSET_MAXES } from '../ProfileScreen'
import { ADDRESS_HINT, SettingsScreen } from '../SettingsScreen'
import { TrainingScienceScreen } from '../TrainingScienceScreen'
import { UnderstandingNumbersScreen, workingLoad } from '../UnderstandingNumbersScreen'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}))

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

/** Boards on screen: SportBoard is the only element read aloud as an image. */
function boardsOf(rendered: ReturnType<typeof render>) {
  return rendered.UNSAFE_root.findAll(
    (node) => typeof node.type === 'string' && node.props.accessibilityRole === 'image'
  )
}

const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']
const FORBIDDEN = [/\b1[23]\s*weeks\b/i, /\$35\b/, /\b[GS]PP\b/, /\bSSP\b/]

function expectNoForbiddenCopy(rendered: ReturnType<typeof render>) {
  const text = JSON.stringify(rendered.toJSON())
  for (const pattern of FORBIDDEN) {
    expect(text).not.toMatch(pattern)
  }
}

describe('ProfileScreen', () => {
  /** Renders at a phone width and text size (React Native's Jest setup reports a font scale of 2). */
  function atSize<T>(fontScale: number, width: number, body: () => T): T {
    const dims = jest
      .spyOn(Dimensions, 'get')
      .mockReturnValue({ width, height: 874, scale: 3, fontScale })
    try {
      return body()
    } finally {
      dims.mockRestore()
    }
  }

  // One max set, so the other two show as "+ Add max" tiles
  const SOME_UNSET = SAMPLE_UNSET_MAXES.map((max, i) => (i === 0 ? { ...max, value: 135 } : max))

  it('shows one Add your maxes row with no max set, readable at the largest text size', () => {
    for (const fontScale of [1, 3.1]) {
      atSize(fontScale, 375, () => {
        const onAddMaxes = jest.fn()
        const rendered = render(
          <ProfileScreen
            sport="soccer"
            scheme="chalkboard"
            maxes={SAMPLE_UNSET_MAXES}
            onAddMaxes={onAddMaxes}
          />,
          { wrapper: AllTheProviders }
        )
        const row = rendered.getByTestId('profile-add-maxes')
        expect(row.props.accessibilityRole).toBe('button')
        expect(row.props.accessibilityLabel).toBe(
          'Add your maxes: Back squat, Bench press and Trap bar deadlift'
        )
        expect(flatStyle(row).minHeight).toBeGreaterThanOrEqual(44)
        // The lift names wrap freely: never clipped to a line count
        const lifts = rendered.getByTestId('profile-add-maxes-lifts')
        expect(lifts).toHaveTextContent('Back squat, Bench press and Trap bar deadlift')
        expect(lifts.props.numberOfLines).toBeUndefined()
        expect(rendered.queryByTestId('profile-maxes-tiles')).toBeNull()
        fireEvent.press(row)
        expect(onAddMaxes).toHaveBeenCalledTimes(1)
      })
    }
  })

  it('keeps three max tiles across at the default text size, and lists them one per row at large sizes', () => {
    const layout = (fontScale: number, width: number) =>
      atSize(fontScale, width, () => {
        const rendered = render(
          <ProfileScreen sport="soccer" scheme="chalkboard" maxes={SOME_UNSET} />,
          {
            wrapper: AllTheProviders,
          }
        )
        return rendered.queryByTestId('profile-maxes-tiles') ? 'tiles' : 'rows'
      })
    expect(layout(1, 402)).toBe('tiles')
    expect(layout(1, 375)).toBe('tiles')
    expect(layout(1.35, 402)).toBe('rows')
    expect(layout(3.1, 402)).toBe('rows')
  })

  it('never splits "+ Add max" or a value from its unit: each stays one unbroken group', () => {
    atSize(3.1, 375, () => {
      const rendered = render(
        <ProfileScreen
          sport="soccer"
          scheme="chalkboard"
          maxes={[
            { slug: 'back_squat', name: 'Back squat', value: 1995 },
            { slug: 'bench_press', name: 'Bench press', value: null },
            {
              slug: 'trap_bar_deadlift',
              name: 'Trap bar deadlift',
              value: 235,
            },
          ]}
        />,
        { wrapper: AllTheProviders }
      )
      expect(rendered.getByTestId('profile-maxes-rows')).toBeTruthy()
      // The value and "lb" sit in a row that never shrinks, so the number can't break across lines
      const value = rendered.getByTestId('profile-max-back_squat-value')
      expect(value.props.children).toBe('1995')
      expect(flatStyle(value.parent?.parent as never).flexShrink ?? 0).toBe(0)
      const add = rendered.getByTestId('profile-max-bench_press-value')
      expect(add.props.children).toBe('Add max')
      // The lift name takes the rest of the row and wraps by word; it is never clipped to two lines here
      expect(
        rendered.getByTestId('profile-max-trap_bar_deadlift-label').props.numberOfLines
      ).toBeUndefined()
      // Each row still opens the Max sheet, and says what it holds
      expect(rendered.getByTestId('profile-max-bench_press').props.accessibilityLabel).toBe(
        'Add Bench press max'
      )
    })
  })

  it('lists the maxes one per row when a lift name would not fit a tile, even at the default size', () => {
    expect(
      maxTilesFit(
        [
          {
            name: 'Single-arm landmine Romanian deadlift variation',
            value: 100,
          },
        ],
        {
          innerWidth: 368,
          fontScale: 1,
        }
      )
    ).toBe(false)
    expect(
      maxTilesFit([{ name: 'Supercalifragilisticexpialidocious', value: 100 }], {
        innerWidth: 368,
        fontScale: 1,
      })
    ).toBe(false)
    // A long value at the default size: "1999.5 lb" doesn't fit a third of the card
    expect(
      maxTilesFit([{ name: 'Back squat', value: 1999.5 }], {
        innerWidth: 368,
        fontScale: 1,
      })
    ).toBe(false)
    expect(maxTilesFit(SAMPLE_MAXES, { innerWidth: 341, fontScale: 1 })).toBe(true)
  })

  it('lets a fact row put its value under its label when they do not fit on one line, instead of squeezing the label', () => {
    const rendered = render(
      <ProfileScreen
        sport="soccer"
        scheme="chalkboard"
        profile={{
          name: 'Jordan',
          category: 'Explosive power and change of direction',
          experience: 'More than ten years',
        }}
      />,
      { wrapper: AllTheProviders }
    )
    const sides = flatStyle(rendered.getByTestId('profile-category-sides'))
    expect(sides.flexWrap).toBe('wrap')
    // The label can take the whole width, so it wraps by word, never mid-word
    const value = rendered.getByTestId('profile-category-value')
    expect(value.props.numberOfLines).toBeUndefined()
    expect(flatStyle(value).flexShrink).toBe(1)
    expect(flatStyle(value).textAlign).toBe('left')
    // The icon and the row's other end never shrink
    expect(
      flatStyle(rendered.getByTestId('profile-category-icon', { hidden: true })).flexShrink
    ).toBe(0)
  })

  it('centres a row icon on the row, like the chevron at its other end', () => {
    const rendered = render(
      <ProfileScreen sport="soccer" scheme="chalkboard" onOpenSettings={jest.fn()} />,
      { wrapper: AllTheProviders }
    )
    const icon = rendered.getByTestId('profile-app-settings-icon', {
      hidden: true,
    })
    expect(
      flatStyle(icon.parent as never).alignItems ??
        flatStyle((icon.parent as any).parent).alignItems
    ).toBe('center')
  })

  it.each(SCHEMES)(
    'shows the name, max tiles, training info and one row for App settings on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onEditMax = jest.fn()
      const onEditEquipment = jest.fn()
      const onOpenSettings = jest.fn()
      const rendered = render(
        <ProfileScreen
          sport="basketball"
          scheme={scheme}
          onEditMax={onEditMax}
          onEditEquipment={onEditEquipment}
          onOpenSettings={onOpenSettings}
        />,
        { wrapper: AllTheProviders }
      )

      expect(flatStyle(rendered.getByTestId('profile')).backgroundColor).toBe(
        theme.instrumentBackground.hex
      )
      expect(boardsOf(rendered)).toHaveLength(0)
      expect(rendered.getByText('Jordan Lee')).toBeTruthy()
      expect(rendered.getByTestId('profile-supporting').props.children).toBe('Novice · Basketball')
      expect(rendered.getByTestId('profile-category-value').props.children).toBe('Power')
      expect(rendered.getByTestId('profile-training-days-value').props.children).toBe('3 a week')
      expect(rendered.getByTestId('profile-experience-value').props.children).toBe('1–2 years')
      expect(rendered.getByTestId('profile-equipment').props.accessibilityLabel).toBe(
        'Training equipment, Gym'
      )

      expect(rendered.getByText('Back squat')).toBeTruthy()
      const squatValue = rendered.getByTestId('profile-max-back_squat-value')
      expect(squatValue.props.children).toBe('135')
      expect(flatStyle(squatValue).fontVariant).toEqual(['tabular-nums'])
      fireEvent.press(rendered.getByTestId('profile-max-back_squat'))
      expect(onEditMax).toHaveBeenCalledWith('back_squat')

      // Every row carries an icon, so each fact is recognisable at a glance
      for (const id of [
        'profile-category',
        'profile-training-days',
        'profile-equipment',
        'profile-experience',
        'profile-app-settings',
      ]) {
        expect(rendered.getByTestId(`${id}-icon`, { hidden: true })).toBeTruthy()
      }
      fireEvent.press(rendered.getByTestId('profile-equipment'))
      expect(onEditEquipment).toHaveBeenCalledTimes(1)
      fireEvent.press(rendered.getByTestId('profile-app-settings'))
      expect(onOpenSettings).toHaveBeenCalledTimes(1)

      // The app and the account live behind App settings, with nothing left here
      expect(
        rendered.queryByText(
          /Week \d|Last assessment|Training Science|feedback|bug|Email|tour|Sign out/i
        )
      ).toBeNull()

      // No filled button face anywhere on Profile.
      const filled = rendered.UNSAFE_root.findAll(
        (node) => typeof node.type === 'string' && node.props.accessibilityRole === 'button'
      ).filter((node) => flatStyle(node).backgroundColor === theme.button.hex)
      expect(filled).toHaveLength(0)

      expect(rendered.getByTestId('tab-profile').props.accessibilityState).toMatchObject({
        selected: true,
      })
      expectNoForbiddenCopy(rendered)
    }
  )
})

describe('MaxSheet', () => {
  it.each(SCHEMES)(
    'edits a saved Back squat max in place, with one neutral Save, on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)
      const onSave = jest.fn()
      const onOpenChange = jest.fn()
      const rendered = render(
        <MaxSheet
          open
          onOpenChange={onOpenChange}
          sport="basketball"
          scheme={scheme}
          lifts={[SAMPLE_MAXES[0]]}
          onSave={onSave}
        />,
        { wrapper: AllTheProviders }
      )

      expect(rendered.getByText('Back squat 1RM')).toBeTruthy()
      expect(boardsOf(rendered)).toHaveLength(0)
      // The known number opens as a one-rep set, ready to edit directly
      const weight = rendered.getByTestId('max-sheet-weight')
      expect(weight).toHaveDisplayValue('135')
      expect(rendered.getByTestId('max-sheet-reps')).toHaveDisplayValue('1')
      expect(flatStyle(weight).fontVariant).toEqual(['tabular-nums'])
      expect(flatStyle(weight).minHeight).toBeGreaterThanOrEqual(44)

      const save = rendered.getByTestId('max-sheet-save')
      // Unchanged: nothing to save
      expect(save.props.accessibilityState).toMatchObject({ disabled: true })
      fireEvent.changeText(weight, '140')
      expect(rendered.queryByTestId('max-sheet-estimate')).toBeNull()
      expect(flatStyle(rendered.getByTestId('max-sheet-save')).backgroundColor).toBe(
        theme.button.hex
      )
      fireEvent.press(rendered.getByTestId('max-sheet-save'))
      expect(onSave).toHaveBeenCalledWith([{ slug: 'back_squat', oneRepMax: 140 }])

      fireEvent.press(rendered.getByTestId('max-sheet-close'))
      expect(onOpenChange).toHaveBeenCalledWith(false)
    }
  )

  it('says why a set with no reps blocks Save, and counts only valid maxes (#374)', () => {
    const onSave = jest.fn()
    const rendered = render(
      <MaxSheet
        open
        onOpenChange={jest.fn()}
        sport="basketball"
        scheme="chalkboard"
        lifts={SAMPLE_UNSET_MAXES}
        onSave={onSave}
      />,
      { wrapper: AllTheProviders }
    )
    fireEvent.changeText(rendered.getByTestId('max-sheet-back_squat-weight'), '135')
    fireEvent.changeText(rendered.getByTestId('max-sheet-back_squat-reps'), '5')
    fireEvent.changeText(rendered.getByTestId('max-sheet-bench_press-weight'), '95')

    expect(rendered.getByTestId('max-sheet-bench_press-invalid')).toHaveTextContent(
      'Enter reps (1 for a known max).'
    )
    // Reps are never filled in for the athlete
    expect(rendered.getByTestId('max-sheet-bench_press-reps')).toHaveDisplayValue('')
    expect(rendered.queryByTestId('max-sheet-back_squat-invalid')).toBeNull()
    let save = rendered.getByTestId('max-sheet-save')
    expect(save.props.accessibilityState).toMatchObject({ disabled: true })
    expect(save).toHaveTextContent('Save max')
    fireEvent.press(save)
    expect(onSave).not.toHaveBeenCalled()

    fireEvent.changeText(rendered.getByTestId('max-sheet-bench_press-reps'), '1')
    expect(rendered.queryByTestId('max-sheet-bench_press-invalid')).toBeNull()
    fireEvent.changeText(rendered.getByTestId('max-sheet-trap_bar_deadlift-weight'), '225')
    fireEvent.changeText(rendered.getByTestId('max-sheet-trap_bar_deadlift-reps'), '10')

    save = rendered.getByTestId('max-sheet-save')
    expect(save).toHaveTextContent('Save 3 maxes')
    fireEvent.press(save)
    expect(onSave).toHaveBeenCalledWith([
      { slug: 'back_squat', oneRepMax: 158 },
      { slug: 'bench_press', oneRepMax: 95 },
      { slug: 'trap_bar_deadlift', oneRepMax: 300 },
    ])
  })

  it('will not save a zero max', () => {
    const onSave = jest.fn()
    const rendered = render(
      <MaxSheet
        open
        onOpenChange={jest.fn()}
        sport="basketball"
        scheme="chalkboard"
        lifts={[SAMPLE_MAXES[0]]}
        onSave={onSave}
      />,
      { wrapper: AllTheProviders }
    )
    fireEvent.changeText(rendered.getByTestId('max-sheet-weight'), '0')
    expect(rendered.getByTestId('max-sheet-invalid')).toBeTruthy()
    const save = rendered.getByTestId('max-sheet-save')
    expect(save.props.accessibilityState).toMatchObject({ disabled: true })
    fireEvent.press(save)
    expect(onSave).not.toHaveBeenCalled()
  })
})

describe('TrainingScienceScreen', () => {
  it.each(SCHEMES)('names the phases Build, Train, Sharpen with no phase fill on %s', (scheme) => {
    const theme = sportTheme('basketball', scheme)
    const onOpenNumbers = jest.fn()
    const rendered = render(
      <TrainingScienceScreen sport="basketball" scheme={scheme} onOpenNumbers={onOpenNumbers} />,
      { wrapper: AllTheProviders }
    )

    expect(flatStyle(rendered.getByTestId('training-science')).backgroundColor).toBe(
      theme.instrumentBackground.hex
    )
    expect(boardsOf(rendered)).toHaveLength(0)
    expect(rendered.getByText('Build')).toBeTruthy()
    expect(rendered.getByText('Train')).toBeTruthy()
    expect(rendered.getByText('Sharpen')).toBeTruthy()
    // The loads main lifts really get, from the scaler
    expect(rendered.getByText('65%')).toBeTruthy()
    expect(rendered.getByText('70–75%')).toBeTruthy()
    expect(rendered.getByText('75–80%')).toBeTruthy()
    // First-year athletes stay at 65%, and start at 60% at ages 14–17
    expect(rendered.getByTestId('training-science-phase-build-spec-load-note')).toHaveTextContent(
      'First year, ages 14–17: 60%'
    )
    expect(rendered.getByTestId('training-science-phase-train-spec-load-note')).toHaveTextContent(
      'First year: 65%'
    )
    expect(rendered.getByTestId('training-science-phase-sharpen-spec-load-note')).toHaveTextContent(
      'First year: 65%'
    )
    for (const phase of ['build', 'train', 'sharpen']) {
      expect(
        flatStyle(rendered.getByTestId(`training-science-phase-${phase}`)).backgroundColor
      ).toBe(theme.instrumentBackground.hex)
    }
    // The current phase is marked by a marker label, not a fill.
    const current = rendered.getByTestId('training-science-current')
    expect(flatStyle(current).color).toBe(theme.marker.hex)
    expect(flatStyle(current).backgroundColor).toBeUndefined()

    expect(rendered.queryByText('What is 1RM?')).toBeNull()
    fireEvent.press(rendered.getByTestId('training-science-numbers-row'))
    expect(onOpenNumbers).toHaveBeenCalledTimes(1)
    expect(rendered.getByText('What is 1RM?')).toBeTruthy()
    expect(rendered.getByTestId('training-science-numbers-body-prescription').props.children).toBe(
      '4 × 8 @ 135 lb'
    )
    expectNoForbiddenCopy(rendered)
  })
})

describe('UnderstandingNumbersScreen', () => {
  it('rounds the working load down to a 5 lb jump', () => {
    expect(workingLoad(135, 75)).toBe(100)
    expect(workingLoad(180, 75)).toBe(135)
    expect(workingLoad(200, 80)).toBe(160)
  })

  it.each(SCHEMES)('explains 1RM with a worked example in words, no play, on %s', (scheme) => {
    const theme = sportTheme('basketball', scheme)
    const rendered = render(<UnderstandingNumbersScreen sport="basketball" scheme={scheme} />, {
      wrapper: AllTheProviders,
    })

    expect(flatStyle(rendered.getByTestId('understanding-numbers')).backgroundColor).toBe(
      theme.instrumentBackground.hex
    )
    expect(boardsOf(rendered)).toHaveLength(0)
    expect(rendered.getByText('The most weight you can lift once, with good form.')).toBeTruthy()
    expect(rendered.getByTestId('understanding-numbers-worked').props.children).toBe(
      'Your back squat 1RM is 135 lb. A Build set at 65% of it is 85 lb, rounded down to the nearest 5 lb.'
    )
    const prescription = rendered.getByTestId('understanding-numbers-prescription')
    expect(prescription.props.children).toBe('4 × 10 @ 85 lb')
    expect(flatStyle(prescription).fontVariant).toEqual(['tabular-nums'])
    expect(JSON.stringify(rendered.toJSON())).not.toMatch(/injur|roster|guarantee/i)
    expectNoForbiddenCopy(rendered)
  })
})

describe('SettingsScreen', () => {
  it('says a switch didn’t save right under that switch, above the open MCP setup', () => {
    const { toJSON } = render(
      <SettingsScreen
        sport="soccer"
        scheme="chalkboard"
        assistantExpanded
        privacyError="Analytics not saved"
        assistantError="Access not saved"
      />,
      { wrapper: AllTheProviders }
    )
    const drawn = JSON.stringify(toJSON())
    const order = [
      'settings-analytics-label',
      'settings-privacy-error',
      'settings-assistant-row-label',
      'settings-assistant-access-label',
      'settings-assistant-error',
      'settings-connector',
    ].map((id) => drawn.indexOf(`"${id}"`))
    expect(order).not.toContain(-1)
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('points the MCP chevron down while its setup is open, so it doesn’t read as a link', () => {
    const at = (open: boolean) => (
      <SettingsScreen
        sport="soccer"
        scheme="chalkboard"
        assistantExpanded={open}
        onToggleAssistantExpanded={jest.fn()}
      />
    )
    const rendered = render(at(false), { wrapper: AllTheProviders })
    const trail = () =>
      within(rendered.getByTestId('settings-assistant-row-trail', { includeHiddenElements: true }))
    expect(trail().UNSAFE_queryByType(ChevronRight)).toBeTruthy()
    rendered.rerender(at(true))
    expect(trail().UNSAFE_queryByType(ChevronDown)).toBeTruthy()
    expect(trail().UNSAFE_queryByType(ChevronRight)).toBeNull()
  })

  it('clips a long email in the middle on one line, and shows it in full on a tap', () => {
    const email = 'alexandra.montgomery-okonkwo@example.com'
    const rendered = render(<SettingsScreen sport="soccer" scheme="chalkboard" email={email} />, {
      wrapper: AllTheProviders,
    })
    const value = rendered.getByTestId('settings-email-value')
    // One line, clipped in the middle so the start and the domain both stay
    expect(value.props.numberOfLines).toBe(1)
    expect(value.props.ellipsizeMode).toBe('middle')
    expect(value.props.children).toBe(email)
    const row = rendered.getByTestId('settings-email')
    // The screen reader hears all of it either way; no chevron, since the row opens nothing
    expect(row.props.accessibilityLabel).toBe(`Email, ${email}`)
    expect(rendered.queryByTestId('settings-email-trail')).toBeNull()
    fireEvent.press(row)
    expect(rendered.getByTestId('settings-email-supporting').props.children).toBe(email)
    expect(rendered.queryByTestId('settings-email-value')).toBeNull()
    fireEvent.press(rendered.getByTestId('settings-email'))
    expect(rendered.getByTestId('settings-email-value')).toBeTruthy()
  })

  it('lists the groups in order, with the account and Sign out last', () => {
    const rendered = render(
      <SettingsScreen
        sport="soccer"
        scheme="chalkboard"
        appearanceLabel="Use device"
        skinToneLabel="Dark"
        email="jordan.lee@example.com"
        onToggleAssistantExpanded={jest.fn()}
        onSendFeedback={jest.fn()}
        onReplayTour={jest.fn()}
        onDeleteAccount={jest.fn()}
      />,
      { wrapper: AllTheProviders }
    )
    const rows = rendered
      .getAllByRole(/^(button|link|switch)$/ as never)
      .map((node) => node.props.testID)
    expect(rows.filter((id) => id !== 'settings-back')).toEqual([
      'settings-appearance',
      'settings-skin-tone',
      'settings-analytics',
      'settings-assistant-row',
      'settings-send-feedback',
      'settings-whats-new',
      'settings-training-science',
      'settings-support',
      'settings-replay-tour',
      'settings-privacy',
      'settings-terms',
      'settings-disclaimer',
      'settings-delete-account',
      'settings-sign-out',
    ])
    for (const label of ['Display', 'Data & privacy', 'Help & feedback', 'Legal', 'Account']) {
      expect(rendered.getByText(label)).toBeTruthy()
    }
    expect(rendered.getByTestId('settings-email-value')).toHaveTextContent('jordan.lee@example.com')
    expect(rendered.getByTestId('settings-assistant-row').props.accessibilityLabel).toBe('MCP, On')
  })

  it('sends feedback, replays the tour and signs out from its own rows', () => {
    const onSendFeedback = jest.fn()
    const onReplayTour = jest.fn()
    const onSignOut = jest.fn()
    const rendered = render(
      <SettingsScreen
        sport="soccer"
        scheme="chalkboard"
        onSendFeedback={onSendFeedback}
        onReplayTour={onReplayTour}
        onSignOut={onSignOut}
      />,
      { wrapper: AllTheProviders }
    )
    fireEvent.press(rendered.getByTestId('settings-send-feedback'))
    expect(onSendFeedback).toHaveBeenCalledTimes(1)
    fireEvent.press(rendered.getByTestId('settings-replay-tour'))
    expect(onReplayTour).toHaveBeenCalledTimes(1)
    const signOut = rendered.getByTestId('settings-sign-out')
    expect(flatStyle(signOut).backgroundColor).toBe('transparent')
    expect(flatStyle(signOut).borderWidth).toBe(0)
    expect(flatStyle(signOut).minHeight).toBeGreaterThanOrEqual(44)
    fireEvent.press(signOut)
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })

  it('has no account rows and no Sign out with nobody signed in', () => {
    const rendered = render(
      <SettingsScreen sport="soccer" scheme="chalkboard" showAccount={false} email="a@b.co" />,
      { wrapper: AllTheProviders }
    )
    expect(rendered.queryByTestId('settings-account')).toBeNull()
    expect(rendered.queryByTestId('settings-email')).toBeNull()
    expect(rendered.queryByTestId('settings-sign-out')).toBeNull()
  })

  it.each(SCHEMES)('shows grouped rows with no filled button and no promo on %s', (scheme) => {
    const theme = sportTheme('soccer', scheme)
    const onOpenRow = jest.fn()
    const onDeleteAccount = jest.fn()
    const rendered = render(
      <SettingsScreen
        sport="soccer"
        scheme={scheme}
        assistantExpanded
        onOpenRow={onOpenRow}
        onDeleteAccount={onDeleteAccount}
      />,
      { wrapper: AllTheProviders }
    )

    expect(flatStyle(rendered.getByTestId('settings')).backgroundColor).toBe(
      theme.instrumentBackground.hex
    )
    expect(boardsOf(rendered)).toHaveLength(0)
    const analytics = rendered.getByTestId('settings-analytics')
    expect(analytics.props.accessibilityRole).toBe('switch')
    expect(analytics.props.accessibilityState).toMatchObject({
      checked: true,
    })
    expect(rendered.queryByTestId('settings-analytics-value')).toBeNull()
    expect(rendered.getByTestId('settings-analytics-switch', { hidden: true })).toBeTruthy()
    expect(rendered.getByTestId('settings-address').props.children).toBe(
      'https://example.convex.site/mcp'
    )

    fireEvent.press(rendered.getByTestId('settings-privacy'))
    expect(onOpenRow).toHaveBeenCalledWith('privacy')
    expect(rendered.getByTestId('settings-privacy').props.accessibilityLabel).toBe(
      'Privacy Policy, opens in browser'
    )
    // Every Settings row carries an icon, the switch rows included
    for (const id of [
      'analytics',
      'assistant-row',
      'training-science',
      'support',
      'privacy',
      'terms',
      'disclaimer',
      'delete-account',
    ]) {
      expect(rendered.getByTestId(`settings-${id}-icon`, { hidden: true })).toBeTruthy()
    }
    const words = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
    expect(flatStyle(rendered.getByTestId('settings-delete-account-label')).color).toBe(words)

    const del = rendered.getByTestId('settings-delete-account')
    expect(flatStyle(del).backgroundColor).not.toBe(theme.button.hex)
    fireEvent.press(del)
    expect(onDeleteAccount).toHaveBeenCalledTimes(1)

    const filled = rendered.UNSAFE_root.findAll(
      (node) => typeof node.type === 'string' && node.props.accessibilityRole === 'button'
    ).filter((node) => flatStyle(node).backgroundColor === theme.button.hex)
    expect(filled).toHaveLength(0)
    expect(rendered.queryByTestId('tab-profile')).toBeNull()
    expect(JSON.stringify(rendered.toJSON())).not.toMatch(/upgrade|% off|free trial/i)
    expectNoForbiddenCopy(rendered)
  })

  it.each(SCHEMES)(
    'paints the analytics switch thumb with marker when on and the muted words when off, on %s',
    (scheme) => {
      const theme = sportTheme('soccer', scheme)
      const onToggleAnalytics = jest.fn()
      const on = render(
        <SettingsScreen
          sport="soccer"
          scheme={scheme}
          analyticsOn
          onToggleAnalytics={onToggleAnalytics}
        />,
        { wrapper: AllTheProviders }
      )
      expect(
        flatStyle(on.getByTestId('settings-analytics-switch-thumb', { hidden: true }))
          .backgroundColor
      ).toBe(theme.marker.hex)
      // The whole row is the switch: a press anywhere on it flips the setting
      fireEvent.press(on.getByTestId('settings-analytics'))
      expect(onToggleAnalytics).toHaveBeenCalledWith(false)
      on.unmount()

      const off = render(<SettingsScreen sport="soccer" scheme={scheme} analyticsOn={false} />, {
        wrapper: AllTheProviders,
      })
      expect(
        flatStyle(off.getByTestId('settings-analytics-switch-thumb', { hidden: true }))
          .backgroundColor
      ).not.toBe(theme.marker.hex)
      expect(off.getByTestId('settings-analytics').props.accessibilityState).toMatchObject({
        checked: false,
      })
    }
  )

  it('flips the analytics switch on Space on web, and leaves other keys alone', () => {
    const os = Platform.OS
    Platform.OS = 'web'
    try {
      const onToggleAnalytics = jest.fn()
      const { getByTestId } = render(
        <SettingsScreen
          sport="soccer"
          scheme="chalkboard"
          analyticsOn
          onToggleAnalytics={onToggleAnalytics}
        />,
        { wrapper: AllTheProviders }
      )
      const row = getByTestId('settings-analytics')
      const preventDefault = jest.fn()
      row.props.onKeyDown({ key: 'a', preventDefault })
      expect(onToggleAnalytics).not.toHaveBeenCalled()
      row.props.onKeyDown({ key: ' ', preventDefault })
      // Space would scroll the page; the switch takes it instead
      expect(preventDefault).toHaveBeenCalledTimes(1)
      expect(onToggleAnalytics).toHaveBeenCalledWith(false)
    } finally {
      Platform.OS = os
    }
  })

  it('works with any assistant: no Claude-only steps, the address, and a setup prompt to copy', () => {
    const onCopyPrompt = jest.fn()
    const rendered = render(
      <SettingsScreen
        sport="basketball"
        scheme="chalkboard"
        connectorAddress="https://happy-otter-123.convex.site/mcp"
        assistantExpanded
        onCopyPrompt={onCopyPrompt}
        promptStatus=""
      />,
      { wrapper: AllTheProviders }
    )
    const text = JSON.stringify(rendered.toJSON())
    expect(text).not.toMatch(/claude\.ai|Claude desktop|Open Claude/)
    expect(rendered.getByTestId('settings-address').props.children).toBe(
      'https://happy-otter-123.convex.site/mcp'
    )
    expect(rendered.getByTestId('settings-step-1')).toBeTruthy()
    expect(rendered.getByTestId('settings-copy-prompt-icon', { hidden: true })).toBeTruthy()
    expect(rendered.getByTestId('settings-copy-prompt-status')).toBeTruthy()

    fireEvent.press(rendered.getByLabelText('Copy setup prompt'))
    expect(onCopyPrompt).toHaveBeenCalledTimes(1)
  })

  it('has one copy action in the connector card: the address is selectable text, the prompt is the action', () => {
    const rendered = render(
      <SettingsScreen
        sport="basketball"
        scheme="chalkboard"
        connectorAddress="https://happy-otter-123.convex.site/mcp"
        assistantExpanded
      />,
      { wrapper: AllTheProviders }
    )
    const address = rendered.getByTestId('settings-address')
    // React Native's Text reads userSelect from the style as `selectable`
    expect(flatStyle(address).userSelect).toBe('text')
    // The hint says how to copy it by hand, in plain words
    expect(rendered.getByTestId('settings-address-hint').props.children).toBe(ADDRESS_HINT)
    expect(rendered.queryByTestId('settings-copy')).toBeNull()
    const actions = rendered
      .getByTestId('settings-connector')
      .findAll((node) => typeof node.type === 'string' && node.props.accessibilityRole === 'button')
    expect(actions.map((node) => node.props.testID)).toEqual(['settings-copy-prompt'])
  })

  it('says the build has no address, and offers nothing to copy, when there is none', () => {
    const rendered = render(
      <SettingsScreen
        sport="basketball"
        scheme="whiteboard"
        connectorAddress={null}
        assistantExpanded
      />,
      {
        wrapper: AllTheProviders,
      }
    )
    expect(rendered.getByTestId('settings-no-address')).toBeTruthy()
    expect(rendered.queryByTestId('settings-copy-prompt')).toBeNull()
    expect(rendered.queryByTestId('settings-copy')).toBeNull()
  })

  it('shows the replay switch only while analytics is on, named for its provider', () => {
    const replay = { provider: 'sentry' as const, on: false, onToggle: jest.fn() }
    const on = render(
      <SettingsScreen sport="soccer" scheme="chalkboard" analyticsOn replay={replay} />,
      { wrapper: AllTheProviders }
    )
    const row = on.getByTestId('settings-replay')
    expect(row.props.accessibilityRole).toBe('switch')
    expect(row.props.accessibilityLabel).toBe('Send masked screen replays when something breaks')
    fireEvent.press(row)
    expect(replay.onToggle).toHaveBeenCalledWith(true)
    on.unmount()

    const off = render(
      <SettingsScreen sport="soccer" scheme="chalkboard" analyticsOn={false} replay={replay} />,
      { wrapper: AllTheProviders }
    )
    expect(off.queryByTestId('settings-replay')).toBeNull()
  })
})
