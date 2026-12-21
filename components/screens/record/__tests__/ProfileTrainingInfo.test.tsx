import React from 'react'
import { ScrollView, StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { ProfileScreen, SAMPLE_PROFILE, trainingInfoExplanation } from '../ProfileScreen'
import { CATEGORY_WHY, EXPERIENCE_WHY, TrainingScienceScreen } from '../TrainingScienceScreen'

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

function renderProfile(onOpenTrainingScience?: jest.Mock) {
  return render(
    <ProfileScreen
      sport="Basketball"
      scheme="whiteboard"
      profile={SAMPLE_PROFILE}
      onOpenTrainingScience={onOpenTrainingScience}
    />,
    { wrapper: AllTheProviders }
  )
}

const ROWS = [
  {
    id: 'profile-category',
    spoken: 'Category, Power',
    says: ["Power is your sport's training category.", CATEGORY_WHY],
    section: 'category',
  },
  {
    id: 'profile-training-days',
    spoken: 'Training days, 3 a week',
    says: ['Your plan schedules 3 workouts a week, the number of days you said you can train.'],
    section: undefined,
  },
  {
    id: 'profile-experience',
    spoken: 'Experience, 1–2 years',
    says: ['Your assessment answer: 1–2 years.', EXPERIENCE_WHY],
    section: 'factors',
  },
  {
    id: 'profile-assessment',
    spoken: 'Last assessment, Sep 28',
    says: [
      'You last answered the assessment on Sep 28. Your answers there, such as your sport, age and experience, set your program.',
    ],
    section: 'factors',
  },
] as const

describe('Profile Training info rows (#384)', () => {
  for (const row of ROWS) {
    it(`${row.id} is a button that explains the athlete's value and links to Training Science`, () => {
      const onOpen = jest.fn()
      const { getByTestId, queryByTestId } = renderProfile(onOpen)
      const button = getByTestId(row.id)
      expect(button.props.accessibilityRole).toBe('button')
      expect(button.props.accessibilityLabel).toBe(row.spoken)
      expect(
        (StyleSheet.flatten(button.props.style as StyleProp<ViewStyle>) ?? {}).minHeight
      ).toBeGreaterThanOrEqual(44)
      expect(button.props.accessibilityState).toMatchObject({ expanded: false })
      expect(queryByTestId(`${row.id}-explanation`)).toBeNull()

      fireEvent.press(button)
      expect(getByTestId(row.id).props.accessibilityState).toMatchObject({ expanded: true })
      const explanation = getByTestId(`${row.id}-explanation`)
      for (const line of row.says) {
        expect(explanation).toHaveTextContent(line, { exact: false })
      }

      fireEvent.press(getByTestId(`${row.id}-learn-more`))
      expect(onOpen).toHaveBeenCalledTimes(1)
      expect(onOpen.mock.calls[0][0]).toBe(row.section)

      fireEvent.press(getByTestId(row.id))
      expect(queryByTestId(`${row.id}-explanation`)).toBeNull()
    })
  }

  it('keeps one explanation open at a time', () => {
    const { getByTestId, queryByTestId } = renderProfile(jest.fn())
    fireEvent.press(getByTestId('profile-category'))
    fireEvent.press(getByTestId('profile-experience'))
    expect(queryByTestId('profile-category-explanation')).toBeNull()
    expect(getByTestId('profile-experience-explanation')).toBeTruthy()
  })

  it('drops the link when Training Science is not wired', () => {
    const { getByTestId, queryByTestId } = renderProfile()
    fireEvent.press(getByTestId('profile-category'))
    expect(getByTestId('profile-category-explanation')).toBeTruthy()
    expect(queryByTestId('profile-category-learn-more')).toBeNull()
  })

  it('still opens Training Science from the Learn row with no section', () => {
    const onOpen = jest.fn()
    const { getByTestId } = renderProfile(onOpen)
    fireEvent.press(getByTestId('profile-training-science'))
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onOpen.mock.calls[0]).toEqual([])
  })

  it('says workout, not workouts, for one day a week', () => {
    expect(trainingInfoExplanation('days', { ...SAMPLE_PROFILE, daysPerWeek: 1 }).lines[0]).toBe(
      'Your plan schedules 1 workout a week, the number of days you said you can train.'
    )
  })
})

describe('TrainingScienceScreen initialSection', () => {
  function renderScience(props: Partial<React.ComponentProps<typeof TrainingScienceScreen>>) {
    return render(<TrainingScienceScreen sport="Basketball" scheme="whiteboard" {...props} />, {
      wrapper: AllTheProviders,
    })
  }

  it('opens the linked section, worded as Profile words it', () => {
    const { getByTestId } = renderScience({ initialSection: 'factors' })
    expect(getByTestId('training-science-factors-row').props.accessibilityState).toMatchObject({
      expanded: true,
    })
    expect(getByTestId('training-science-factors-body')).toHaveTextContent(EXPERIENCE_WHY, {
      exact: false,
    })
  })

  it('scrolls a linked section into view once, and leaves an unlinked visit at the top', () => {
    const linked = renderScience({ initialSection: 'factors' })
    const scroll = linked.UNSAFE_getByType(ScrollView).instance
    const scrollTo = jest.spyOn(scroll, 'scrollTo').mockImplementation(() => {})
    const anchor = linked.getByTestId('training-science-sections-anchor')
    fireEvent(anchor, 'layout', {
      nativeEvent: { layout: { x: 0, y: 900, width: 360, height: 300 } },
    })
    expect(scrollTo).toHaveBeenCalledWith({ y: 884, animated: false })
    // A later layout (opening another section) doesn't pull the page back
    fireEvent(anchor, 'layout', {
      nativeEvent: { layout: { x: 0, y: 900, width: 360, height: 400 } },
    })
    expect(scrollTo).toHaveBeenCalledTimes(1)
    linked.unmount()

    const plain = renderScience({})
    const plainScrollTo = jest
      .spyOn(plain.UNSAFE_getByType(ScrollView).instance, 'scrollTo')
      .mockImplementation(() => {})
    // The mocked ScrollView shares one scrollTo, so drop the linked visit's call
    plainScrollTo.mockClear()
    fireEvent(plain.getByTestId('training-science-sections-anchor'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 900, width: 360, height: 300 } },
    })
    expect(plainScrollTo).not.toHaveBeenCalled()
  })

  it('opens the category section with the shared copy', () => {
    const { getByTestId } = renderScience({ initialSection: 'category' })
    expect(getByTestId('training-science-category-body')).toHaveTextContent(CATEGORY_WHY, {
      exact: false,
    })
  })

  it('opens nothing for numbers, its own screen, or for a category the athlete lacks', () => {
    const onOpenNumbers = jest.fn()
    const numbers = renderScience({ initialSection: 'numbers', onOpenNumbers })
    expect(numbers.queryByTestId('training-science-numbers-body')).toBeNull()
    expect(onOpenNumbers).not.toHaveBeenCalled()
    numbers.unmount()
    const noCategory = renderScience({ initialSection: 'category', categoryName: null })
    expect(noCategory.queryByTestId('training-science-category-body')).toBeNull()
  })
})
