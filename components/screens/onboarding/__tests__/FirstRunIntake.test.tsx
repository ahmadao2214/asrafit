import React from 'react'
import {
  AccessibilityInfo,
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  type KeyboardEvent,
} from 'react-native'
import { act, fireEvent, render, screen, within } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import * as webKeyboard from '../../../../hooks/useWebKeyboardInset'
import { positionQuestion } from '../../../../lib/positions'
import { ALL_SPORTS } from '../../../../lib/sportTokens'
import { FirstRunAboutScreen } from '../FirstRunAboutScreen'
import { FirstRunDaysScreen, TRAINING_WEEKDAYS } from '../FirstRunDaysScreen'
import { FirstRunEquipmentScreen } from '../FirstRunEquipmentScreen'
import { FirstRunSeasonScreen } from '../FirstRunSeasonScreen'
import {
  FirstRunSportScreen,
  PINNED_SPORTS,
  popularColumns,
  tightLabels,
} from '../FirstRunSportScreen'

jest.mock('react-native-reanimated', () => jest.requireActual('../../../../jest/reanimatedMock'))
jest.mock('expo-router', () => ({ useFocusEffect: () => {} }))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
const mockReduced = { current: true }
jest.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.current,
}))

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)
const HIDDEN = { includeHiddenElements: true }
const press = (id: string) => fireEvent.press(screen.getByTestId(id, HIDDEN))
const checked = (id: string) => {
  const { props } = screen.getByTestId(id)
  return props['aria-checked'] ?? props.accessibilityState?.checked
}
const canContinue = () =>
  !screen.getByTestId('first-run-primary-cta').props.accessibilityState?.disabled

beforeEach(() => {
  jest.clearAllMocks()
  mockReduced.current = true
})

describe('Step 1, the sport', () => {
  const base = {
    sport: 'basketball',
    scheme: 'chalkboard' as const,
    onSelectSport: jest.fn(),
    onContinue: jest.fn(),
  }
  const search = (words: string) =>
    fireEvent.changeText(screen.getByLabelText('Search sports'), words)

  it('pins the eight popular sports, then lists the rest A to Z, each once', () => {
    render(<FirstRunSportScreen {...base} />, { wrapper })
    const names = screen.getAllByRole('radio').map((tile) => tile.props.accessibilityLabel)
    expect(names.slice(0, 8)).toEqual([
      'Basketball',
      'Soccer',
      'Volleyball',
      'Pickleball',
      'Track',
      'Football',
      'Weightlifting',
      'General Fitness',
    ])
    expect(names.slice(8)).toEqual(names.slice(8).sort((a, b) => a.localeCompare(b)))
    expect([names.length, new Set(names).size]).toEqual([ALL_SPORTS.length, ALL_SPORTS.length])
    expect([checked('sport-row-basketball'), checked('sport-row-soccer')]).toEqual([true, false])
    press('sport-row-soccer')
    expect(base.onSelectSport).toHaveBeenCalledWith('soccer')
  })

  describe('on the web', () => {
    const { OS } = Platform
    const dom = globalThis as { HTMLElement?: unknown }
    beforeEach(() => {
      Platform.OS = 'web'
      dom.HTMLElement = class {}
    })
    afterEach(() => {
      Platform.OS = OS
      delete dom.HTMLElement
    })

    const click = (detail: number) =>
      fireEvent.press(screen.getByTestId('sport-row-soccer'), {
        nativeEvent: { detail, offsetX: 20, offsetY: 30 },
      })
    it.each([
      ['a tap', () => click(1), true],
      ['the arrow keys', () => click(0), false],
      [
        'the space bar',
        () =>
          fireEvent(screen.getByTestId('sport-row-soccer'), 'keyDown', {
            key: ' ',
            preventDefault: () => {},
          }),
        false,
      ],
    ] as const)('draws and moves a mark picked with %s: %#', (_, choose, moves) => {
      mockReduced.current = false
      const { rerender } = render(<FirstRunSportScreen {...base} />, { wrapper })
      choose()
      expect(base.onSelectSport.mock.calls).toEqual([['soccer']])
      rerender(<FirstRunSportScreen {...base} sport="soccer" />)
      const mark = screen.getByTestId('sport-icon-soccer-picked', HIDDEN)
      // The pen's lines, which only a mark that goes on to move has.
      const drawn = mark.findAll((node) => node.props.strokeDashoffset !== undefined)
      expect(drawn.length > 0).toBe(moves)
    })
  })

  it('asks once whether a screen reader is on, not once a tile', () => {
    render(<FirstRunSportScreen {...base} />, { wrapper })
    expect(AccessibilityInfo.isScreenReaderEnabled).toHaveBeenCalledTimes(1)
  })

  it('searches every sport, the popular ones too', () => {
    render(<FirstRunSportScreen {...base} />, { wrapper })
    search('swim')
    expect(screen.getByTestId('sport-row-swimming')).toBeTruthy()
    expect(screen.queryByTestId('sport-row-golf')).toBeNull()
    search('Pickle')
    press('sport-match-pickleball')
    expect(base.onSelectSport).toHaveBeenLastCalledWith('pickleball')
    search(' Jogging ')
    expect(screen.queryByTestId('sport-match-track-sprints-jumps')).toBeNull()
    expect(screen.getByTestId('sport-row-running')).toBeTruthy()
    expect(screen.queryByTestId('sport-search-empty')).toBeNull()
  })

  it('offers General Fitness and the whole list when nothing matches', () => {
    render(<FirstRunSportScreen {...base} />, { wrapper })
    search(' Curling ')
    expect(screen.getByText('No sport by that name.')).toBeTruthy()
    press('sport-match-general-fitness')
    expect(base.onSelectSport).toHaveBeenLastCalledWith('general-fitness')
    // Without this room the page can't scroll the field up over a keyboard.
    const room = () =>
      StyleSheet.flatten(screen.getByTestId('sport-search-results').props.style)?.minHeight
    expect(room()).toBeGreaterThan(300)
    press('sport-search-clear')
    expect(room()).toBeUndefined()
    expect(screen.getByLabelText('Search sports').props.value).toBe('')
    expect(screen.queryByTestId('sport-search-empty')).toBeNull()
    expect(screen.getByTestId('sport-row-golf')).toBeTruthy()
  })

  it('never offers General Fitness when the backend cannot save it', () => {
    const availableSports = ALL_SPORTS.filter((slug) => slug !== 'general-fitness')
    render(<FirstRunSportScreen {...base} availableSports={availableSports} />, { wrapper })
    search('curling')
    expect(screen.getByText('No sport by that name.')).toBeTruthy()
    expect(screen.queryByText(/General Fitness/)).toBeNull()
  })

  it('keeps the room a phone browser’s keyboard takes, so the field still reaches the top', () => {
    const keyboard = jest.spyOn(webKeyboard, 'useWebKeyboardHeight')
    const room = (height: number) => {
      keyboard.mockReturnValue(height)
      const view = render(<FirstRunSportScreen {...base} />, { wrapper })
      search('curling')
      const results = screen.getByTestId('sport-search-results')
      const { minHeight } = StyleSheet.flatten(results.props.style)
      view.unmount()
      return minHeight
    }
    expect(room(300) - room(0)).toBe(300)
    keyboard.mockRestore()
  })

  it('brings the field back when a phone browser’s keyboard comes up, whatever else moves', () => {
    const keyboard = jest.spyOn(webKeyboard, 'useWebKeyboardHeight').mockReturnValue(0)
    const view = render(<FirstRunSportScreen {...base} />, { wrapper })
    const scrollTo = screen.UNSAFE_getByType(ScrollView).instance.scrollTo as jest.Mock
    fireEvent(screen.getByLabelText('Search sports'), 'focus')
    scrollTo.mockClear()
    keyboard.mockReturnValue(336)
    view.rerender(<FirstRunSportScreen {...base} />)
    expect(scrollTo).toHaveBeenCalledTimes(1)
    keyboard.mockRestore()
  })

  it('makes Popular and the matches a group each, with one picked sport at most', () => {
    render(<FirstRunSportScreen {...base} sport="soccer" />, { wrapper })
    search('soc')
    const picked = ['Popular sports', 'All sports'].map((name) =>
      within(screen.getByLabelText(name))
        .getAllByRole('radio')
        .filter((radio) => radio.props.accessibilityState?.selected)
        .map((radio) => radio.props.accessibilityLabel)
    )
    expect(picked).toEqual([['Soccer'], ['Soccer']])
  })

  /** What a search lists, in order, under the popular tiles. */
  const found = (words: string) => {
    search(words)
    return screen
      .getAllByRole('radio')
      .slice(PINNED_SPORTS.length)
      .map((tile) => tile.props.accessibilityLabel)
  }

  it.each([
    'distance',
    'distance runner',
    'long distance',
    '5k',
    'Track (Distance)',
    'track distance',
    'cross country',
    'Cross-Country',
    'xc',
    'jogging',
    'runner',
    'marathon',
  ])('finds Running, and only Running, for "%s"', (words) => {
    render(<FirstRunSportScreen {...base} />, { wrapper })
    expect(found(` ${words} `)).toEqual(['Running'])
  })

  it('finds Martial Arts, and only it, for every art its styles name', () => {
    const arts = positionQuestion('martial-arts')!.choices.flatMap(({ covers }) =>
      covers!.split(/,\s*/)
    )
    expect(arts).toEqual(expect.arrayContaining(['Boxing', 'Muay Thai', 'Jiu-jitsu', 'MMA']))
    render(<FirstRunSportScreen {...base} />, { wrapper })
    expect(arts.filter((art) => found(art).join() !== 'Martial Arts')).toEqual([])
  })

  it.each([
    'box',
    'Boxer',
    'kick boxing',
    'Kick-Boxing',
    'thai boxing',
    'tae kwon do',
    'Tae-Kwon-Do',
    'jiu jitsu',
    'jiujitsu',
    'jujitsu',
    'BJJ',
    'Brazilian Jiu-Jitsu',
    'brazilian jiu jitsu',
    'mma',
    'Mixed Martial Arts',
    'muaythai',
    'kung fu',
    'krav maga',
    'fighter',
    'ka',
  ])('finds Martial Arts, and only Martial Arts, for "%s"', (words) => {
    render(<FirstRunSportScreen {...base} />, { wrapper })
    expect(found(` ${words} `)).toEqual(['Martial Arts'])
  })

  it('lists a sport with the search in its name before one also known by it', () => {
    render(<FirstRunSportScreen {...base} />, { wrapper })
    expect(found('wrestling')).toEqual(['Wrestling'])
    // Track is also "sprints, jumps"
    expect(found('ju')).toEqual(['Track', 'Martial Arts'])
    const b = found('b')
    expect(b).toEqual(expect.arrayContaining(['Basketball', 'Rugby', 'Softball']))
    expect(b.at(-1)).toBe('Martial Arts')
  })

  it('shows Running next to Track for "track", so a distance runner sees both', () => {
    render(<FirstRunSportScreen {...base} />, { wrapper })
    search('track')
    expect(screen.getByTestId('sport-match-track-sprints-jumps')).toBeTruthy()
    expect(screen.getByTestId('sport-row-running')).toBeTruthy()
  })

  it('keeps the search field at the top while the keyboard is up, so its matches show', () => {
    const listen = jest.spyOn(Keyboard, 'addListener')
    render(<FirstRunSportScreen {...base} />, { wrapper })
    const scrollTo = screen.UNSAFE_getByType(ScrollView).instance.scrollTo as jest.Mock
    const lay = (element: ReturnType<typeof screen.getByTestId>, y: number) =>
      fireEvent(element, 'layout', { nativeEvent: { layout: { x: 0, y, width: 361, height: 48 } } })
    lay(screen.getByTestId('sport-choices'), 40)
    lay(screen.getByLabelText('Search sports'), 330)
    expect(scrollTo).not.toHaveBeenCalled()

    fireEvent(screen.getByLabelText('Search sports'), 'focus')
    scrollTo.mockClear()
    listen.mock.calls.find(([event]) => event === 'keyboardDidShow')?.[1]({} as KeyboardEvent)
    expect(scrollTo.mock.calls).toEqual([[{ y: 362, animated: true }]])
    // Fewer matches make a shorter page.
    search('tennis')
    expect(scrollTo).toHaveBeenCalledTimes(2)
    // Android says the keyboard is up before the page has made room to scroll.
    fireEvent(screen.getByTestId('first-run-scroll'), 'layout')
    expect(scrollTo).toHaveBeenCalledTimes(3)
    // The athlete scrolled the matches: the page leaves them there until the next search.
    fireEvent(screen.getByTestId('first-run-scroll'), 'scrollBeginDrag')
    fireEvent(screen.getByTestId('first-run-scroll'), 'layout')
    expect(scrollTo).toHaveBeenCalledTimes(3)
    search('golf')
    expect(scrollTo).toHaveBeenCalledTimes(4)
    scrollTo.mockClear()
    fireEvent(screen.getByLabelText('Search sports'), 'blur')
    fireEvent(screen.getByTestId('first-run-scroll'), 'layout')
    expect(scrollTo).not.toHaveBeenCalled()
    listen.mockRestore()
  })

  it('leaves out a sport the backend cannot save, from the tiles and from search', () => {
    const availableSports = ALL_SPORTS.filter((slug) => slug !== 'pickleball')
    render(<FirstRunSportScreen {...base} availableSports={availableSports} />, { wrapper })
    expect(PINNED_SPORTS.filter((slug) => !screen.queryByTestId(`sport-row-${slug}`))).toEqual([
      'pickleball',
    ])
    search('pickle')
    expect(screen.getByText('No sport by that name.')).toBeTruthy()
  })

  it('fits the popular names in their tiles at every text size', () => {
    // Bold "Weightlifting" is 76.3pt wide at 12pt, and "Basketball" 61.7pt.
    const cut: string[] = []
    for (const width of [320, 360, 375, 393, 430, 768])
      for (const fontScale of [1, 1.05, 1.12, 1.24, 1.35, 1.5, 2, 3.1]) {
        const share = popularColumns(width, fontScale) === 4 ? 0.235 : 0.485
        const room = (Math.min(width, 640) - 32) * share - 12
        const longest = tightLabels(width, fontScale) ? 61.7 : 76.3
        if (longest * Math.min(fontScale, 1.5) > room) cut.push(`${width} at ${fontScale}`)
      }
    expect(cut).toEqual([])
  })
})

describe('Step 2, the date', () => {
  const base = {
    sport: 'basketball',
    scheme: 'chalkboard' as const,
    onChangeSeasonStart: jest.fn(),
    onContinue: jest.fn(),
  }
  const circles = () =>
    screen
      .queryAllByTestId(/^season-day-.*-circle$/, { includeHiddenElements: true })
      .map(({ props }) => props.testID)
  const canContinue = () =>
    !screen.getByTestId('first-run-primary-cta').props.accessibilityState.disabled

  it('opens with nothing picked, and Continue waits', () => {
    render(<FirstRunSeasonScreen {...base} seasonStart={undefined} />, { wrapper })
    expect(screen.getByText('What date are you training for?')).toBeTruthy()
    expect(circles()).toEqual([])
    expect(checked('season-choice-none')).toBe(false)
    expect(canContinue()).toBe(false)
  })

  it('opens on a month with a day to pick, even on the last of one', () => {
    jest.useFakeTimers({ now: new Date(2026, 11, 31, 9) })
    try {
      render(<FirstRunSeasonScreen {...base} seasonStart={undefined} />, { wrapper })
      expect(screen.getByText('January 2027')).toBeTruthy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('stops offering a day once midnight makes it today', () => {
    jest.useFakeTimers({ now: new Date(2027, 4, 9, 23, 59, 59) })
    try {
      const onChangeSeasonStart = jest.fn()
      const props = { ...base, onChangeSeasonStart }
      render(<FirstRunSeasonScreen {...props} seasonStart={undefined} />, { wrapper })
      act(() => {
        jest.advanceTimersByTime(3000)
      })
      press('season-day-2027-05-10')
      expect(onChangeSeasonStart).not.toHaveBeenCalled()
      press('season-day-2027-05-11')
      expect(onChangeSeasonStart).toHaveBeenLastCalledWith('2027-05-11')
    } finally {
      jest.useRealTimers()
    }
  })

  it('takes a day, circled in marker, or No date yet', () => {
    const onChangeSeasonStart = jest.fn()
    const props = { ...base, onChangeSeasonStart }
    const { rerender } = render(<FirstRunSeasonScreen {...props} seasonStart="2027-05-15" />, {
      wrapper,
    })
    expect(circles()).toEqual(['season-day-2027-05-15-circle'])
    // React Native Web drops accessibilityState, so the web needs aria-pressed.
    const pressed = (day: number) =>
      screen.getByTestId(`season-day-2027-05-${day}`).props['aria-pressed']
    expect([pressed(15), pressed(16)]).toEqual([true, false])
    expect(canContinue()).toBe(true)
    press('season-day-2027-05-16')
    expect(onChangeSeasonStart).toHaveBeenLastCalledWith('2027-05-16')
    press('season-next-month')
    expect(screen.getByText('June 2027')).toBeTruthy()
    press('season-choice-none')
    expect(onChangeSeasonStart).toHaveBeenLastCalledWith(null)

    rerender(<FirstRunSeasonScreen {...props} seasonStart={null} />)
    expect(screen.getByLabelText('No date yet')).toBeTruthy()
    expect(checked('season-choice-none')).toBe(true)
    expect(circles()).toEqual([])
    expect(canContinue()).toBe(true)
  })

  it.each([
    ['basketball', 'Your next game, a tryout or another big day'],
    ['gymnastics', 'Your next competition, a tryout or another big day'],
    ['tennis', 'Your next match, a tryout or another big day'],
    ['running', 'Your next race, a tryout or another big day'],
    ['general-fitness', undefined],
  ])('names the event in the words of %s', (sport, hint) => {
    render(<FirstRunSeasonScreen {...base} sport={sport} seasonStart={undefined} />, { wrapper })
    expect(screen.getByText('What date are you training for?')).toBeTruthy()
    expect(screen.queryByTestId('first-run-supporting')?.props.children).toBe(hint)
    if (!hint) expect(screen.queryByText(/competition|match|game|race|tryout/i)).toBeNull()
  })
})

describe('Step 3, the days', () => {
  function Days(props: Partial<React.ComponentProps<typeof FirstRunDaysScreen>>) {
    const [days, setDays] = React.useState(props.trainingDays ?? [1, 3, 5])
    return (
      <FirstRunDaysScreen
        sport="soccer"
        scheme="chalkboard"
        // A Tuesday.
        now={new Date(2026, 11, 22, 9)}
        onContinue={jest.fn()}
        {...props}
        trainingDays={days}
        onChangeTrainingDays={setDays}
      />
    )
  }
  const says = (day: number) =>
    screen.getByTestId(`day-toggle-${day}`).props.accessibilityValue.text

  it('is Monday to Sunday, one button a day, each saying its workout or Rest', () => {
    render(<Days />, { wrapper })
    const rows = screen.getAllByTestId(/^day-toggle-\d$/)
    expect(rows.map(({ props }) => props.accessibilityLabel)).toEqual(
      TRAINING_WEEKDAYS.map(({ full }) => full)
    )
    expect(rows.map(({ props }) => props['aria-pressed'])).toEqual(
      TRAINING_WEEKDAYS.map(({ day }) => [1, 3, 5].includes(day))
    )
    expect(says(3)).toBe('Lower Body A, Wed, Dec 23')
    expect(says(4)).toBe('Rest')
  })

  it('says what a change moved, added and left out', () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {})
    render(<Days />, { wrapper })
    press('day-toggle-2')
    expect(says(2)).toBe('Lower Body A, Tue, Dec 22, was Wed')
    expect(says(1)).toMatch(/, added to your week$/)
    press('day-toggle-2')
    press('day-toggle-1')
    expect(announce).toHaveBeenLastCalledWith('Not in your week: Power & Conditioning')
    announce.mockRestore()
  })

  it('keeps the last day on, and says so in its row', () => {
    render(<Days trainingDays={[3]} />, { wrapper })
    press('day-toggle-3')
    expect(screen.getByTestId('day-toggle-3').props['aria-pressed']).toBe(true)
    expect(
      within(screen.getByTestId('day-workout-3', HIDDEN)).getByText(
        'Keep at least one day.',
        HIDDEN
      )
    ).toBeTruthy()
  })
})

describe('Step 4, the equipment', () => {
  const base = {
    sport: 'soccer',
    scheme: 'chalkboard' as const,
    gear: [] as string[],
    onSelectPreset: jest.fn(),
    onSaveGear: jest.fn(),
    onContinue: jest.fn(),
  }

  it('offers three radios, one tab stop on web, where an arrow opens no sheet', () => {
    const os = jest.replaceProperty(Platform, 'OS', 'web')
    const dom = globalThis as { HTMLElement?: unknown }
    dom.HTMLElement = class {}
    try {
      render(<FirstRunEquipmentScreen {...base} preset="gym" />, { wrapper })
      const radios = screen.getAllByRole('radio').map(({ props }) => props)
      expect(
        radios.map((radio) => [radio['aria-label'] ?? radio.accessibilityLabel, radio.tabIndex])
      ).toEqual([
        ['Bodyweight. No equipment needed', -1],
        ['Some equipment. Choose your gear', -1],
        ['Full gym. Racks, bars and machines', 0],
      ])
      expect(radios.map((radio) => radio.dataSet?.opensSheet)).toEqual([
        undefined,
        'true',
        undefined,
      ])
    } finally {
      os.restore()
      delete dom.HTMLElement
    }
  })

  it('picks gear in a sheet: Save answers with it, Cancel drops it', () => {
    render(<FirstRunEquipmentScreen {...base} preset="gym" />, { wrapper })
    press('first-run-equipment-home')
    expect(screen.getAllByRole('checkbox')).toHaveLength(8)
    press('first-run-equipment-gear-kettlebell')
    press('first-run-gear-cancel')
    expect(base.onSaveGear).not.toHaveBeenCalled()

    press('first-run-equipment-home')
    expect(checked('first-run-equipment-gear-kettlebell')).toBe(false)
    press('first-run-equipment-gear-kettlebell')
    press('first-run-equipment-gear-dumbbell')
    expect(screen.getByTestId('first-run-gear-save')).toHaveTextContent('Save gear (2)')
    press('first-run-gear-save')
    // In the gear list's own order, whatever was tapped first.
    expect(base.onSaveGear).toHaveBeenCalledWith(['dumbbell', 'kettlebell'])
    expect(base.onSelectPreset).not.toHaveBeenCalled()
  })

  it('holds Continue for Some equipment until gear is picked, then says how much', () => {
    const { rerender } = render(<FirstRunEquipmentScreen {...base} preset="home" />, { wrapper })
    expect(canContinue()).toBe(false)
    rerender(<FirstRunEquipmentScreen {...base} preset="home" gear={['band', 'box']} />)
    expect(canContinue()).toBe(true)
    expect(screen.getByLabelText('Some equipment. 2 selected. Edit')).toBeTruthy()
  })
})

describe('Step 5, about the athlete', () => {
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
    onSelectGender: jest.fn(),
    onContinue: jest.fn(),
  }
  const years = { years: 'new', strengthTrainingExperience: '1-2' } as const
  const show = (props: Partial<React.ComponentProps<typeof FirstRunAboutScreen>> = {}) =>
    render(<FirstRunAboutScreen {...base} {...props} />, { wrapper })

  it('asks for the years, the birth month, then the gender, and hints at no age', () => {
    show()
    const order = ['about-years-group', 'about-strength-years-group', 'about-birth', 'about-gender']
    const found = screen
      .getByTestId('first-run-scroll')
      .findAll(({ type, props }) => typeof type === 'string' && order.includes(props.testID))
    expect(found.map(({ props }) => props.testID)).toEqual(order)
    expect(screen.queryByText(/14|minimum|old enough|at least|optional/i)).toBeNull()
    press('years-choice-3+')
    expect(base.onSelectYears).toHaveBeenCalledWith('3+')
    press('strength-years-choice-new')
    expect(base.onSelectStrengthTrainingExperience).toHaveBeenCalledWith('new')
  })

  it('takes the birth month and year from their sheets, which close on a pick', () => {
    show()
    press('birth-month-field')
    expect(screen.getAllByTestId(/^birth-month-\d+$/)).toHaveLength(12)
    press('birth-month-3')
    expect(base.onChangeBirthMonth).toHaveBeenCalledWith('3')
    expect(screen.queryByTestId('birth-month-3')).toBeNull()

    press('birth-year-field')
    // Every year from this one back, so the list itself suggests no age.
    const now = new Date().getFullYear()
    const offered = screen.getAllByTestId(/^birth-year-\d+$/)
    expect(offered.map(({ props }) => props.accessibilityLabel)).toEqual(
      Array.from({ length: 121 }, (_, i) => String(now - i))
    )
    press('birth-year-2001')
    expect(base.onChangeBirthYear).toHaveBeenCalledWith('2001')
    expect(screen.queryByTestId('birth-year-2001')).toBeNull()
  })

  it('leaves the answer alone when a sheet is cancelled, and says each one', () => {
    show({ birthMonth: '3', birthYear: '2001' })
    expect(screen.getByLabelText('Birth year, 2001')).toBeTruthy()
    fireEvent.press(screen.getByLabelText('Birth month, March'))
    expect(screen.getByTestId('birth-month-3').props['aria-pressed']).toBe(true)
    press('birth-month-cancel')
    expect(screen.queryByTestId('birth-month-3')).toBeNull()
    expect(base.onChangeBirthMonth).not.toHaveBeenCalled()
  })

  it.each([
    ['both years and a birth month', { ...years, birthMonth: '5', birthYear: '2001' }, true],
    ['an age group checked before', { ...years, ageAnswered: true }, true],
    ['a month without a year', { ...years, birthMonth: '5' }, false],
    ['no sport years', { ...years, years: undefined, ageAnswered: true }, false],
    [
      'no strength years',
      { ...years, strengthTrainingExperience: undefined, ageAnswered: true },
      false,
    ],
  ])('with %s, can continue: %#', (_with, props, expected) => {
    show(props)
    expect(canContinue()).toBe(expected)
  })

  it('offers the gender as one more row, and tells a screen reader it can be skipped', () => {
    show({ ...years, ageAnswered: true })
    expect(screen.getByText('Gender')).toBeTruthy()
    expect(screen.getByTestId('about-gender').props.accessibilityLabel).toBe(
      'Gender. You can skip this.'
    )
    expect(
      ['male', 'female', 'prefer_not_to_say'].map((value) => checked(`about-gender-${value}`))
    ).toEqual([false, false, false])
    expect(canContinue()).toBe(true)
    fireEvent.press(screen.getByLabelText('Gender, Prefer not to say'))
    expect(base.onSelectGender).toHaveBeenCalledWith('prefer_not_to_say')
  })

  it('shows an error inline, and closes the step after an underage answer', () => {
    const { rerender } = show({ birthError: 'Check your birth month and year.' })
    expect(screen.getByRole('alert')).toHaveTextContent('Check your birth month and year.')
    rerender(<FirstRunAboutScreen {...base} restrictedUntil={new Date(2027, 0, 15).getTime()} />)
    expect(screen.queryByTestId('about-birth')).toBeNull()
    expect(screen.getByText(/check again on/i)).toBeTruthy()
    press('about-contact-support')
    expect(base.onContactSupport).toHaveBeenCalledTimes(1)
  })
})
