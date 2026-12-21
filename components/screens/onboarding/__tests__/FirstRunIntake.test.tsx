import React from 'react'
import { Platform, StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { fireEvent, render, screen, within } from '@testing-library/react-native'
import { Path } from 'react-native-svg'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { DEFAULT_TRAINING_DAYS, YEARS_CHOICES, formatSeasonDate } from '../../../../lib/firstRun'
import { ALL_SPORTS, MUTED_ALPHA, sportTheme, type Scheme } from '../../../../lib/sportTokens'
import { SPORT_MARKS } from '../../../../lib/sportMarks'
import { hexWithAlpha } from '../../../system'
import { FirstRunAboutScreen } from '../FirstRunAboutScreen'
import { FirstRunDaysScreen, TRAINING_WEEKDAYS } from '../FirstRunDaysScreen'
import { FirstRunEquipmentScreen } from '../FirstRunEquipmentScreen'
import { FirstRunSeasonScreen } from '../FirstRunSeasonScreen'
import {
  FirstRunSportScreen,
  PINNED_SPORTS,
  SPORT_DISPLAY_NAMES,
  popularColumns,
} from '../FirstRunSportScreen'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))

jest.mock('expo-router', () => ({ useFocusEffect: () => {} }))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => false,
}))

jest.mock('lottie-react-native', () => {
  const ReactActual = require('react')
  const { View } = require('react-native')
  return {
    __esModule: true,
    default: () => ReactActual.createElement(View, { testID: 'lottie-mark' }),
  }
})

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function flatStyle(node: { props: { style?: unknown } }): ViewStyle & TextStyle {
  return (StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>) ?? {}) as ViewStyle &
    TextStyle
}

function isChecked(node: { props: Record<string, unknown> }): unknown {
  const state = node.props.accessibilityState as
    | { checked?: unknown; selected?: unknown }
    | undefined
  return node.props['aria-checked'] ?? state?.checked ?? state?.selected
}

function isDisabled(node: { props: Record<string, unknown> }): unknown {
  const state = node.props.accessibilityState as { disabled?: unknown } | undefined
  return node.props['aria-disabled'] ?? state?.disabled
}

function collectText(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(collectText).join(' ')
  if (node && typeof node === 'object' && 'children' in node) {
    return collectText((node as { children?: unknown }).children)
  }
  return ''
}

const FORBIDDEN_PATTERNS: readonly RegExp[] = [
  /\b1[23]\s*weeks\b/i,
  /\b8\s*weeks\b/i,
  /\$35\b/,
  /\b[GS]PP\b/,
  /\bSSP\b/,
]

function expectNoForbiddenCopy(tree: unknown) {
  const text = collectText(tree)
  for (const pattern of FORBIDDEN_PATTERNS) {
    expect(text).not.toMatch(pattern)
  }
}

const SCHEMES: readonly Scheme[] = ['chalkboard', 'whiteboard']

describe('First Run Intake (Steps 1–5)', () => {
  it.each(SCHEMES)(
    'renders Steps 1–5 on boardSurface with safe-area padding, tabular step indicators, and neutral CTA on %s',
    (scheme) => {
      const theme = sportTheme('basketball', scheme)

      const step1 = render(
        <FirstRunSportScreen
          sport="basketball"
          scheme={scheme}
          onSelectSport={jest.fn()}
          onContinue={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )
      expect(flatStyle(step1.getByTestId('first-run-sport-screen')).backgroundColor).toBe(
        theme.boardSurface.hex
      )
      expect(flatStyle(step1.getByTestId('first-run-stage')).paddingTop).toBe(44 + 12)
      expect(flatStyle(step1.getByTestId('first-run-footer')).paddingBottom).toBe(34 + 16)
      expect(step1.getByTestId('first-run-scroll').props.keyboardShouldPersistTaps).toBe('handled')
      expect(step1.getByTestId('first-run-step').props.children).toBe('1/6')
      expect(flatStyle(step1.getByTestId('first-run-step')).fontVariant).toEqual(['tabular-nums'])
      expect(step1.getByTestId('first-run-progress-val-sport').props.children).toBe('BASKETBALL')
      const step1CtaStyle = flatStyle(step1.getByTestId('first-run-primary-cta'))
      expect(step1CtaStyle.backgroundColor).toBe(theme.button.hex)
      expect(step1CtaStyle.backgroundColor).not.toBe(theme.marker.hex)
      expectNoForbiddenCopy(step1.toJSON())
      step1.unmount()

      const step2 = render(
        <FirstRunSeasonScreen
          sport="basketball"
          scheme={scheme}
          seasonStart="2027-05-15"
          onChangeSeasonStart={jest.fn()}
          onContinue={jest.fn()}
          onBack={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )
      expect(flatStyle(step2.getByTestId('first-run-season-screen')).backgroundColor).toBe(
        theme.boardSurface.hex
      )
      expect(step2.getByTestId('first-run-step').props.children).toBe('2/6')
      expect(flatStyle(step2.getByTestId('first-run-primary-cta')).backgroundColor).toBe(
        theme.button.hex
      )
      expectNoForbiddenCopy(step2.toJSON())
      step2.unmount()

      const step3 = render(
        <FirstRunDaysScreen
          sport="basketball"
          scheme={scheme}
          trainingDays={DEFAULT_TRAINING_DAYS}
          onChangeTrainingDays={jest.fn()}
          onContinue={jest.fn()}
          onBack={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )
      expect(flatStyle(step3.getByTestId('first-run-days-screen')).backgroundColor).toBe(
        theme.boardSurface.hex
      )
      expect(step3.getByTestId('first-run-step').props.children).toBe('3/6')
      expect(step3.getByTestId('first-run-progress-val-days').props.children).toBe('3/WK')
      expect(flatStyle(step3.getByTestId('first-run-primary-cta')).backgroundColor).toBe(
        theme.button.hex
      )
      expectNoForbiddenCopy(step3.toJSON())
      step3.unmount()

      const equipment = render(
        <FirstRunEquipmentScreen
          sport="basketball"
          scheme={scheme}
          scorebug={{ trainingDays: DEFAULT_TRAINING_DAYS }}
          preset="gym"
          gear={[]}
          onSelectPreset={jest.fn()}
          onSaveGear={jest.fn()}
          onContinue={jest.fn()}
          onBack={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )
      expect(flatStyle(equipment.getByTestId('first-run-equipment-screen')).backgroundColor).toBe(
        theme.boardSurface.hex
      )
      expect(equipment.getByTestId('first-run-step').props.children).toBe('4/6')
      expect(equipment.getByTestId('first-run-progress-val-gear').props.children).toBe('GYM')
      expect(equipment.getByTestId('first-run-progress-val-days').props.children).toBe('3/WK')
      expect(flatStyle(equipment.getByTestId('first-run-primary-cta')).backgroundColor).toBe(
        theme.button.hex
      )
      expectNoForbiddenCopy(equipment.toJSON())
      equipment.unmount()

      const step5 = render(
        <FirstRunAboutScreen
          sport="basketball"
          scheme={scheme}
          ageGroup="18-35"
          ageAnswered
          years="1-2"
          strengthTrainingExperience="new"
          onSelectStrengthTrainingExperience={jest.fn()}
          birthMonth=""
          birthYear=""
          onChangeBirthMonth={jest.fn()}
          onChangeBirthYear={jest.fn()}
          onContactSupport={jest.fn()}
          onSelectYears={jest.fn()}
          onContinue={jest.fn()}
          onBack={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )
      expect(flatStyle(step5.getByTestId('first-run-about-screen')).backgroundColor).toBe(
        theme.boardSurface.hex
      )
      expect(step5.getByTestId('first-run-step').props.children).toBe('5/6')
      expect(step5.getByTestId('first-run-progress-val-age').props.children).toBe('18-35')
      expect(flatStyle(step5.getByTestId('first-run-primary-cta')).backgroundColor).toBe(
        theme.button.hex
      )
      expectNoForbiddenCopy(step5.toJSON())
      step5.unmount()
    }
  )

  describe('Step 1: FirstRunSportScreen', () => {
    it('draws the picked sport solid in the marker and every other sport as a line in the words colour', () => {
      const theme = sportTheme('soccer', 'chalkboard')
      render(
        <FirstRunSportScreen
          sport="soccer"
          scheme="chalkboard"
          onSelectSport={jest.fn()}
          onContinue={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )
      const bodyOf = (slug: string) => {
        const icon = screen.getByTestId(`sport-icon-${slug}`, { includeHiddenElements: true })
        return within(icon)
          .UNSAFE_getAllByType(Path)
          .find((node) => node.props.d === SPORT_MARKS[slug as 'soccer'][0].d)?.props
      }
      expect(bodyOf('soccer')).toMatchObject({
        fill: theme.marker.hex,
        stroke: theme.marker.hex,
        fillOpacity: 1,
      })
      expect(
        ALL_SPORTS.filter((slug) => slug !== 'soccer').filter((slug) => {
          const body = bodyOf(slug)
          return body?.fill !== 'none' || body?.stroke !== theme.chalk.hex
        })
      ).toEqual([])
    })

    it('renders every sport inside a radiogroup, styles selected row with marker border/label (never filled), and fires onSelectSport', () => {
      const onSelectSport = jest.fn()
      const onContinue = jest.fn()
      const theme = sportTheme('basketball', 'chalkboard')
      const wordsHex = theme.chalk.hex

      const { getByTestId, getByLabelText } = render(
        <FirstRunSportScreen
          sport="basketball"
          scheme="chalkboard"
          onSelectSport={onSelectSport}
          onContinue={onContinue}
        />,
        { wrapper: AllTheProviders }
      )

      const searchInput = getByLabelText('Search sports')
      const searchStyle = flatStyle(searchInput)
      expect(searchStyle.minHeight).toBeGreaterThanOrEqual(48)
      expect(searchStyle.borderColor).toBe(hexWithAlpha(wordsHex, MUTED_ALPHA))

      expect(getByTestId('sport-radio-group').props.role).toBe('radiogroup')
      expect(getByTestId('sport-popular-label').props.children).toBe('Popular')
      expect(getByTestId('sport-all-label').props.children).toBe('All sports')
      for (const slug of ALL_SPORTS) {
        expect(getByTestId(`sport-row-${slug}`)).toBeTruthy()
        const label = String(getByTestId(`sport-row-${slug}-label`).props.children)
        expect(label).toBe(SPORT_DISPLAY_NAMES[slug])
        expect(getByTestId(`sport-row-${slug}`).props.accessibilityLabel).toBe(
          SPORT_DISPLAY_NAMES[slug]
        )
      }

      const selectedRow = getByTestId('sport-row-basketball')
      expect(selectedRow.props.role).toBe('radio')
      expect(isChecked(selectedRow)).toBe(true)
      const selectedStyle = flatStyle(selectedRow)
      expect(selectedStyle.minHeight).toBeGreaterThanOrEqual(48)
      expect(selectedStyle.borderWidth).toBe(2)
      expect(selectedStyle.borderColor).toBe(theme.marker.hex)
      expect(selectedStyle.backgroundColor).toBe('transparent')
      expect(flatStyle(getByTestId('sport-row-basketball-label')).color).toBe(theme.marker.hex)

      const soccerRow = getByTestId('sport-row-soccer')
      expect(isChecked(soccerRow)).toBe(false)
      fireEvent.press(soccerRow)
      expect(onSelectSport).toHaveBeenCalledWith('soccer')

      fireEvent.press(getByTestId('first-run-primary-cta'))
      expect(onContinue).toHaveBeenCalledTimes(1)
    })

    it('filters sports via search input and shows plain Supporting empty state', () => {
      const { getByTestId, queryByTestId, getByText } = render(
        <FirstRunSportScreen
          sport="basketball"
          scheme="whiteboard"
          onSelectSport={jest.fn()}
          onContinue={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )

      const searchInput = getByTestId('sport-search-input')
      fireEvent.changeText(searchInput, 'swim')
      expect(getByTestId('sport-row-swimming')).toBeTruthy()
      expect(getByTestId('sport-row-basketball')).toBeTruthy()
      expect(queryByTestId('sport-row-golf')).toBeNull()

      fireEvent.changeText(searchInput, 'no-such-sport-xyz')
      expect(getByTestId('sport-row-basketball')).toBeTruthy()
      expect(queryByTestId('sport-row-golf')).toBeNull()
      expect(getByText('No sports match that search.')).toBeTruthy()

      fireEvent.changeText(searchInput, '')
      expect(getByTestId('sport-row-basketball')).toBeTruthy()
    })

    it('pins the eight popular sports in order, shows each sport once, and lists the rest A to Z', () => {
      const { getAllByRole } = render(
        <FirstRunSportScreen
          sport="basketball"
          scheme="chalkboard"
          onSelectSport={jest.fn()}
          onContinue={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )
      const names = getAllByRole('radio').map((tile) => tile.props.accessibilityLabel)
      expect(names.slice(0, 8)).toEqual([
        'Basketball',
        'Soccer',
        'Volleyball',
        'Track',
        'Football',
        'Baseball',
        'Tennis',
        'Pickleball',
      ])
      expect(new Set(names).size).toBe(ALL_SPORTS.length)
      expect(names).toHaveLength(ALL_SPORTS.length)
      expect(names.slice(8)).toEqual(names.slice(8).sort((a, b) => a.localeCompare(b)))
    })

    it('points a search for a popular sport at its tile instead of saying nothing matches', () => {
      const { getByTestId, getByText, queryByText } = render(
        <FirstRunSportScreen
          sport="basketball"
          scheme="chalkboard"
          onSelectSport={jest.fn()}
          onContinue={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )
      fireEvent.changeText(getByTestId('sport-search-input'), 'Pickle')
      expect(getByText('In Popular, above: Pickleball.')).toBeTruthy()
      expect(queryByText('No sports match that search.')).toBeNull()
    })

    it('leaves out a sport the backend cannot save, from the tiles and from search', () => {
      const { getByTestId, queryByTestId, getByText } = render(
        <FirstRunSportScreen
          sport="basketball"
          scheme="chalkboard"
          availableSports={ALL_SPORTS.filter((slug) => slug !== 'pickleball')}
          onSelectSport={jest.fn()}
          onContinue={jest.fn()}
        />,
        { wrapper: AllTheProviders }
      )
      expect(PINNED_SPORTS.filter((slug) => queryByTestId(`sport-row-${slug}`) === null)).toEqual([
        'pickleball',
      ])
      fireEvent.changeText(getByTestId('sport-search-input'), 'pickle')
      expect(getByText('No sports match that search.')).toBeTruthy()
    })

    it('puts four popular sports across a phone, and two when the screen is narrow or the text is large', () => {
      expect(popularColumns(375, 1)).toBe(4)
      expect(popularColumns(360, 1)).toBe(4)
      expect(popularColumns(320, 1)).toBe(2)
      expect(popularColumns(393, 1.35)).toBe(2)
      expect(popularColumns(393, 0.85)).toBe(4)
    })
  })

  describe('Step 2: FirstRunSeasonScreen', () => {
    it('adapts question to firstEvent (game vs meet), picks a calendar day, and toggles No set season', () => {
      const onChangeSeasonStart = jest.fn()
      const onBack = jest.fn()

      const { getByTestId, getByText, queryByTestId, rerender, toJSON } = render(
        <FirstRunSeasonScreen
          sport="basketball"
          scheme="chalkboard"
          seasonStart="2027-05-15"
          onChangeSeasonStart={onChangeSeasonStart}
          onContinue={jest.fn()}
          onBack={onBack}
        />,
        { wrapper: AllTheProviders }
      )

      expect(getByTestId('first-run-title').props.children).toBe('When is your first game?')
      expect(getByTestId('season-date-display').props.children).toBe(formatSeasonDate('2027-05-15'))
      expect(flatStyle(getByTestId('season-date-display')).fontVariant).toEqual(['tabular-nums'])
      expect(getByTestId('season-month').props.children).toBe('May 2027')
      expect(queryByTestId('season-choice-date')).toBeNull()

      expect(collectText(toJSON())).not.toMatch(/\b\d+\s*weeks\b/i)
      expectNoForbiddenCopy(toJSON())

      expect(flatStyle(getByTestId('season-next-month')).minHeight).toBeGreaterThanOrEqual(44)
      expect(flatStyle(getByTestId('season-next-month')).minWidth).toBeGreaterThanOrEqual(44)
      expect(flatStyle(getByTestId('season-day-2027-05-16')).height).toBeGreaterThanOrEqual(44)

      fireEvent.press(getByTestId('season-day-2027-05-16'))
      expect(onChangeSeasonStart).toHaveBeenLastCalledWith('2027-05-16')

      fireEvent.press(getByTestId('season-next-month'))
      expect(getByTestId('season-month').props.children).toBe('June 2027')

      fireEvent.press(getByTestId('season-choice-none'))
      expect(onChangeSeasonStart).toHaveBeenLastCalledWith(null)

      fireEvent.press(getByTestId('first-run-back'))
      expect(onBack).toHaveBeenCalledTimes(1)

      // Rerender with track (first meet) and null seasonStart ("No set season").
      rerender(
        <FirstRunSeasonScreen
          sport="track-sprints-jumps"
          scheme="chalkboard"
          seasonStart={null}
          defaultDate="2027-05-15"
          onChangeSeasonStart={onChangeSeasonStart}
          onContinue={jest.fn()}
          onBack={onBack}
        />
      )

      expect(getByText('When is your first meet?')).toBeTruthy()
      expect(queryByTestId('season-date-display')).toBeNull()
      expect(isChecked(getByTestId('season-choice-none'))).toBe(true)

      fireEvent.press(getByTestId('season-prev-month'))
      fireEvent.press(getByTestId('season-day-2027-05-15'))
      expect(onChangeSeasonStart).toHaveBeenLastCalledWith('2027-05-15')
    })
  })

  describe('Step 3: FirstRunDaysScreen', () => {
    it('toggles training days with marker border/label (no filled marker button) and disables CTA at 0 days', () => {
      const onChangeTrainingDays = jest.fn()
      const onContinue = jest.fn()
      const theme = sportTheme('soccer', 'chalkboard')

      const { getByTestId, getByLabelText, rerender } = render(
        <FirstRunDaysScreen
          sport="soccer"
          scheme="chalkboard"
          trainingDays={[1, 3, 5]}
          onChangeTrainingDays={onChangeTrainingDays}
          onContinue={onContinue}
        />,
        { wrapper: AllTheProviders }
      )

      for (const item of TRAINING_WEEKDAYS) {
        const btn = getByLabelText(item.full)
        expect(btn.props.accessibilityRole).toBe('button')
        const style = flatStyle(btn)
        expect(style.minHeight).toBeGreaterThanOrEqual(48)
        expect(style.minWidth).toBeGreaterThanOrEqual(44)
        expect(style.backgroundColor).toBe('transparent')
      }

      const monday = getByTestId('day-toggle-1')
      expect(monday.props['aria-pressed']).toBe(true)
      expect(flatStyle(monday).borderWidth).toBe(2)
      expect(flatStyle(monday).borderColor).toBe(theme.marker.hex)
      expect(flatStyle(getByTestId('day-toggle-1-label')).color).toBe(theme.marker.hex)

      const tuesday = getByTestId('day-toggle-2')
      expect(tuesday.props['aria-pressed']).toBe(false)
      expect(getByTestId('training-days-summary').props.children).toBe('3 sessions a week')
      expect(getByTestId('training-days-list').props.children).toBe('Mon / Wed / Fri')
      expect(flatStyle(getByTestId('training-days-summary')).fontVariant).toEqual(['tabular-nums'])

      fireEvent.press(tuesday)
      expect(onChangeTrainingDays).toHaveBeenLastCalledWith([1, 2, 3, 5])

      fireEvent.press(monday)
      expect(onChangeTrainingDays).toHaveBeenLastCalledWith([3, 5])

      fireEvent.press(getByTestId('first-run-primary-cta'))
      expect(onContinue).toHaveBeenCalledTimes(1)

      // 0 days selected disables the primary CTA.
      rerender(
        <FirstRunDaysScreen
          sport="soccer"
          scheme="chalkboard"
          trainingDays={[]}
          onChangeTrainingDays={onChangeTrainingDays}
          onContinue={onContinue}
        />
      )
      expect(getByTestId('training-days-summary').props.children).toBe('0 sessions a week')
      expect(getByTestId('training-days-list').props.children).toBe('Pick at least one day')
      expect(isDisabled(getByTestId('first-run-primary-cta'))).toBe(true)
      fireEvent.press(getByTestId('first-run-primary-cta'))
      expect(onContinue).toHaveBeenCalledTimes(1)
    })
  })

  describe('Step 4: FirstRunEquipmentScreen', () => {
    const base = {
      sport: 'soccer',
      scheme: 'chalkboard' as const,
      gear: [] as string[],
      onSelectPreset: jest.fn(),
      onSaveGear: jest.fn(),
      onContinue: jest.fn(),
    }
    const theme = sportTheme('soccer', 'chalkboard')

    beforeEach(() => {
      base.onSelectPreset.mockClear()
      base.onSaveGear.mockClear()
      base.onContinue.mockClear()
    })

    it('offers Bodyweight, Full gym and Some equipment as radios, under the same court', () => {
      const { getByTestId, getAllByRole, queryByText } = render(
        <FirstRunEquipmentScreen {...base} preset="gym" />,
        { wrapper: AllTheProviders }
      )
      expect(getByTestId('first-run-title').props.children).toBe('What can you train with?')
      expect(getByTestId('first-run-board')).toBeTruthy()
      const radios = getAllByRole('radio')
      expect(radios.map((radio) => radio.props.accessibilityLabel)).toEqual([
        'Bodyweight. No equipment needed',
        'Full gym. Racks, bars and machines',
        'Some equipment. Choose your gear',
      ])
      expect(queryByText(/home/i)).toBeNull()

      const gym = getByTestId('first-run-equipment-gym')
      expect(isChecked(gym)).toBe(true)
      expect(flatStyle(gym).borderColor).toBe(theme.marker.hex)
      expect(flatStyle(gym).borderWidth).toBe(2)
      const body = getByTestId('first-run-equipment-bodyweight')
      expect(isChecked(body)).toBe(false)
      expect(flatStyle(body).borderWidth).toBe(1)
      for (const radio of radios) {
        // The exercise figure paints its own ground; the cards share it.
        expect(flatStyle(radio).backgroundColor).toBe(theme.instrumentBackground.hex)
        expect(flatStyle(radio).minHeight).toBeGreaterThanOrEqual(44)
      }

      fireEvent.press(body)
      expect(base.onSelectPreset).toHaveBeenLastCalledWith('bodyweight')
      expect(getAllByRole('radio')).toHaveLength(3)
      fireEvent.press(getByTestId('first-run-primary-cta'))
      expect(base.onContinue).toHaveBeenCalledTimes(1)
    })

    it('on web, is one tab stop that the arrow keys move through', () => {
      const os = jest.replaceProperty(Platform, 'OS', 'web')
      const dom = globalThis as { HTMLElement?: unknown }
      dom.HTMLElement = class {}
      try {
        const { getAllByRole } = render(<FirstRunEquipmentScreen {...base} preset="gym" />, {
          wrapper: AllTheProviders,
        })
        const radios = getAllByRole('radio')
        expect(radios.map((radio) => radio.props.tabIndex)).toEqual([-1, 0, -1])
        // Only Some equipment opens a sheet, so an arrow stops there without opening it.
        expect(radios.map((radio) => radio.props.dataSet?.opensSheet)).toEqual([
          undefined,
          undefined,
          'true',
        ])
      } finally {
        os.restore()
        delete dom.HTMLElement
      }
    })

    it('picks gear in a sheet: Save counts it, Cancel drops it', () => {
      const { getByTestId, getAllByRole, queryAllByRole } = render(
        <FirstRunEquipmentScreen {...base} preset="gym" />,
        { wrapper: AllTheProviders }
      )
      expect(queryAllByRole('checkbox')).toHaveLength(0)
      fireEvent.press(getByTestId('first-run-equipment-home'))
      expect(base.onSelectPreset).not.toHaveBeenCalled()
      const boxes = getAllByRole('checkbox')
      expect(boxes).toHaveLength(8)
      for (const box of boxes) {
        expect(flatStyle(box).minHeight).toBeGreaterThanOrEqual(44)
        expect(isChecked(box)).toBe(false)
      }
      expect(isDisabled(getByTestId('first-run-gear-save'))).toBe(true)

      fireEvent.press(getByTestId('first-run-equipment-gear-kettlebell'))
      expect(isChecked(getByTestId('first-run-equipment-gear-kettlebell'))).toBe(true)
      fireEvent.press(getByTestId('first-run-gear-cancel'))
      expect(base.onSaveGear).not.toHaveBeenCalled()
      expect(queryAllByRole('checkbox')).toHaveLength(0)

      fireEvent.press(getByTestId('first-run-equipment-home'))
      expect(isChecked(getByTestId('first-run-equipment-gear-kettlebell'))).toBe(false)
      fireEvent.press(getByTestId('first-run-equipment-gear-kettlebell'))
      fireEvent.press(getByTestId('first-run-equipment-gear-dumbbell'))
      expect(getByTestId('first-run-gear-save')).toHaveTextContent('Save gear (2)')
      fireEvent.press(getByTestId('first-run-gear-save'))
      // In the gear list's own order, whatever was tapped first.
      expect(base.onSaveGear).toHaveBeenCalledWith(['dumbbell', 'kettlebell'])
    })

    it('shows how much was picked, never the pile, so the page keeps its length', () => {
      const { getByTestId, getByText, getAllByRole, queryAllByRole, rerender } = render(
        <FirstRunEquipmentScreen {...base} preset="home" gear={['band']} />,
        { wrapper: AllTheProviders }
      )
      const rows = () => getAllByRole('radio').map((row) => flatStyle(row).minHeight)
      const before = rows()
      expect(getByText('1 selected')).toBeTruthy()
      rerender(
        <FirstRunEquipmentScreen
          {...base}
          preset="home"
          gear={['band', 'bench', 'box', 'dumbbell', 'kettlebell']}
        />
      )
      expect(getByText('5 selected')).toBeTruthy()
      expect(getByText('Edit')).toBeTruthy()
      expect(rows()).toEqual(before)
      expect(queryAllByRole('checkbox')).toHaveLength(0)
      expect(getByTestId('first-run-equipment-home').props.accessibilityLabel).toBe(
        'Some equipment. 5 selected. Edit'
      )
      expect(getByTestId('first-run-progress-val-gear').props.children).toBe('SOME')
    })

    it('holds Continue for an old draft with Some equipment and no gear', () => {
      const { getByTestId } = render(<FirstRunEquipmentScreen {...base} preset="home" />, {
        wrapper: AllTheProviders,
      })
      expect(isDisabled(getByTestId('first-run-primary-cta'))).toBe(true)
    })
  })

  describe('Step 5: FirstRunAboutScreen', () => {
    const base = {
      sport: 'basketball',
      scheme: 'whiteboard' as const,
      birthMonth: '',
      birthYear: '',
      ageAnswered: false,
      onChangeBirthMonth: jest.fn(),
      onChangeBirthYear: jest.fn(),
      onContactSupport: jest.fn(),
      onSelectYears: jest.fn(),
      onSelectStrengthTrainingExperience: jest.fn(),
      strengthTrainingExperience: '1-2' as const,
      onContinue: jest.fn(),
    }

    beforeEach(() => jest.clearAllMocks())

    it('asks for birth month and year with a neutral question, never an age group list', () => {
      const { getByTestId, queryByTestId, queryByText } = render(
        <FirstRunAboutScreen {...base} />,
        { wrapper: AllTheProviders }
      )
      expect(getByTestId('about-years-group').props.role).toBe('radiogroup')
      expect(getByTestId('birth-month-input').props.role).toBe('radiogroup')
      expect(getByTestId('birth-month-1')).toBeTruthy()
      for (const choice of YEARS_CHOICES) {
        expect(getByTestId(`years-choice-${choice.value}`)).toBeTruthy()
      }
      expect(getByTestId('birth-year-input')).toBeTruthy()
      expect(queryByTestId('age-choice-18-35')).toBeNull()
      // Neutral: nothing hints at a minimum age.
      expect(queryByText(/14|minimum|old enough|at least/i)).toBeNull()
    })

    it('asks the two experience questions apart, three answers each', () => {
      const { getByTestId, getByText, queryByText, rerender } = render(
        <FirstRunAboutScreen {...base} strengthTrainingExperience={undefined} />,
        { wrapper: AllTheProviders }
      )
      expect(getByText('Years of basketball training')).toBeTruthy()
      expect(getByText('Years of strength training')).toBeTruthy()
      expect(getByTestId('about-years-group').props.role).toBe('radiogroup')
      expect(getByTestId('about-strength-years-group').props.role).toBe('radiogroup')
      expect(queryByText(/full years|privacy|private|only used/i)).toBeNull()

      fireEvent.press(getByTestId('strength-years-choice-3+'))
      expect(base.onSelectStrengthTrainingExperience).toHaveBeenCalledWith('3+')
      expect(base.onSelectYears).not.toHaveBeenCalled()

      // Continue waits for both.
      const answered = { ...base, birthMonth: '5', birthYear: '2001' }
      rerender(
        <FirstRunAboutScreen {...answered} years="new" strengthTrainingExperience={undefined} />
      )
      expect(isDisabled(getByTestId('first-run-primary-cta'))).toBe(true)
      rerender(<FirstRunAboutScreen {...answered} years={undefined} />)
      expect(isDisabled(getByTestId('first-run-primary-cta'))).toBe(true)
      rerender(<FirstRunAboutScreen {...answered} years="new" />)
      expect(isDisabled(getByTestId('first-run-primary-cta'))).toBe(false)
    })

    it('circles each answer by hand, one per question', () => {
      const hidden = { includeHiddenElements: true }
      const { getByTestId, queryByTestId } = render(
        <FirstRunAboutScreen {...base} years="3+" strengthTrainingExperience="new" />,
        { wrapper: AllTheProviders }
      )
      expect(getByTestId('years-choice-3+-circle', hidden)).toBeTruthy()
      expect(getByTestId('strength-years-choice-new-circle', hidden)).toBeTruthy()
      expect(queryByTestId('years-choice-new-circle', hidden)).toBeNull()
      expect(queryByTestId('strength-years-choice-3+-circle', hidden)).toBeNull()
      expect(getByTestId('years-choice-3+').props.accessibilityLabel).toBe(
        'Years of basketball training, 3+ years'
      )
    })

    it('reports month and year taps, and waits for both before Continue', () => {
      const { getByTestId, rerender } = render(<FirstRunAboutScreen {...base} years="3+" />, {
        wrapper: AllTheProviders,
      })
      expect(isDisabled(getByTestId('first-run-primary-cta'))).toBe(true)
      fireEvent.press(getByTestId('birth-month-5'))
      expect(base.onChangeBirthMonth).toHaveBeenCalledWith('5')
      fireEvent.press(getByTestId('birth-year-2001', { includeHiddenElements: true }))
      expect(base.onChangeBirthYear).toHaveBeenCalledWith('2001')
      fireEvent.press(getByTestId('years-choice-new'))
      expect(base.onSelectYears).toHaveBeenCalledWith('new')

      rerender(<FirstRunAboutScreen {...base} years="3+" birthMonth="5" birthYear="20" />)
      expect(getByTestId('birth-month-5').props.accessibilityState.checked).toBe(true)
      expect(isDisabled(getByTestId('first-run-primary-cta'))).toBe(true)

      rerender(<FirstRunAboutScreen {...base} years="3+" birthMonth="5" birthYear="2001" />)
      expect(isDisabled(getByTestId('first-run-primary-cta'))).toBe(false)
      fireEvent.press(getByTestId('first-run-primary-cta'))
      expect(base.onContinue).toHaveBeenCalledTimes(1)
    })

    it('lets a checked age group continue with empty birth fields', () => {
      const { getByTestId } = render(
        <FirstRunAboutScreen {...base} years="new" ageGroup="18-35" ageAnswered />,
        { wrapper: AllTheProviders }
      )
      expect(isDisabled(getByTestId('first-run-primary-cta'))).toBe(false)
    })

    it('shows an invalid answer inline', () => {
      const { getByTestId } = render(
        <FirstRunAboutScreen {...base} birthError="Check your birth month and year." />,
        { wrapper: AllTheProviders }
      )
      expect(getByTestId('birth-error')).toHaveTextContent('Check your birth month and year.')
    })

    it('when restricted, hides the question and offers support and a date to check again', () => {
      const until = new Date(2027, 0, 15).getTime()
      const { getByTestId, getByText, queryByTestId } = render(
        <FirstRunAboutScreen {...base} restrictedUntil={until} />,
        { wrapper: AllTheProviders }
      )
      expect(queryByTestId('birth-year-input')).toBeNull()
      expect(getByText(/check again on/i)).toBeTruthy()
      fireEvent.press(getByTestId('about-contact-support'))
      expect(base.onContactSupport).toHaveBeenCalledTimes(1)
    })
  })
})
