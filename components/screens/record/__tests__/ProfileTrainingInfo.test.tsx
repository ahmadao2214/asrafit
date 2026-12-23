import React from 'react'
import { ScrollView, StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { ProfileScreen, SAMPLE_PROFILE } from '../ProfileScreen'
import {
  CATEGORY_WHY,
  EXPERIENCE_WHY,
  TrainingScienceScreen,
  scrollTarget,
} from '../TrainingScienceScreen'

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
    id: 'profile-experience',
    spoken: 'Experience, 1–2 years',
    says: ['Your assessment answer: 1–2 years.', EXPERIENCE_WHY],
    section: 'experience',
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

  it('opens the editor from Experience, not an explanation, once it can be changed (#385)', () => {
    const onEditExperience = jest.fn()
    const { getByTestId, queryByTestId } = render(
      <ProfileScreen
        sport="Basketball"
        scheme="whiteboard"
        profile={SAMPLE_PROFILE}
        onEditExperience={onEditExperience}
      />,
      { wrapper: AllTheProviders }
    )
    const row = getByTestId('profile-experience')
    expect(row.props.accessibilityLabel).toBe('Experience, 1–2 years')
    fireEvent.press(row)
    expect(onEditExperience).toHaveBeenCalledTimes(1)
    expect(queryByTestId('profile-experience-explanation')).toBeNull()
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

  it('opens the sheet from Training days, and only states the number without one (#266)', () => {
    const onChangeDays = jest.fn()
    const screen = (change?: () => void) => (
      <ProfileScreen
        sport="Basketball"
        scheme="whiteboard"
        profile={SAMPLE_PROFILE}
        onChangeDays={change}
      />
    )
    const { getByTestId, rerender } = render(screen(onChangeDays), { wrapper: AllTheProviders })
    const row = () => getByTestId('profile-training-days')
    expect(row().props.accessibilityLabel).toBe('Training days, 3 a week')
    fireEvent.press(row())
    expect(onChangeDays).toHaveBeenCalledTimes(1)
    rerender(screen())
    expect(row().props.accessibilityRole).not.toBe('button')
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

  // Each Profile link lands on its own explanation (Training days opens the top)
  const LINKS = [
    { link: 'category', open: 'category', has: CATEGORY_WHY, lacks: undefined },
    {
      link: 'experience',
      open: 'factors',
      has: EXPERIENCE_WHY,
      // The target is the Training experience part, past Age and the intro
      lacks: 'Younger athletes',
    },
    { link: 'factors', open: 'factors', has: 'Beyond your sport', lacks: undefined },
  ] as const

  for (const { link, open, has, lacks } of LINKS) {
    it(`lands the ${link} link on its explanation and scrolls there once`, () => {
      const rendered = renderScience({ initialSection: link })
      expect(rendered.getByTestId(`training-science-${open}-body`)).toBeTruthy()
      const target = rendered.getByTestId('training-science-link-target')
      expect(target).toHaveTextContent(has, { exact: false })
      if (lacks) expect(target).not.toHaveTextContent(lacks, { exact: false })

      const scroll = rendered.UNSAFE_getByType(ScrollView).instance
      const scrollTo = jest.spyOn(scroll, 'scrollTo').mockImplementation(() => {})
      scrollTo.mockClear()
      const targetHost = rendered.UNSAFE_root.findAll(
        (node) => node.props.testID === 'training-science-link-target' && node.instance
      )[0].instance
      const measureLayout = jest
        .spyOn(targetHost, 'measureLayout')
        .mockImplementation((_anchor: unknown, onSuccess: any) => onSuccess(0, 420, 360, 200))
      // Mocked host views share one measureLayout too
      measureLayout.mockClear()
      const anchor = rendered.getByTestId('training-science-sections-anchor')
      const layout = { nativeEvent: { layout: { x: 0, y: 900, width: 360, height: 600 } } }
      fireEvent(anchor, 'layout', layout)
      expect(measureLayout).toHaveBeenCalledTimes(1)
      expect(scrollTo).toHaveBeenCalledWith({ y: 900 + 420 - 16, animated: false })
      // A later layout (the athlete opening another section) doesn't pull the page back
      fireEvent(anchor, 'layout', layout)
      expect(scrollTo).toHaveBeenCalledTimes(1)
    })
  }

  it('keeps Back outside the scrolling content when a link opens below the fold', () => {
    const onBack = jest.fn()
    const page = renderScience({ initialSection: 'experience', onBack })
    const back = page.getByTestId('training-science-back')
    expect(page.getByTestId('training-science-scroll')).not.toContainElement(back)
    fireEvent.press(back)
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('leaves an unlinked visit at the top', () => {
    const plain = renderScience({})
    const scrollTo = jest
      .spyOn(plain.UNSAFE_getByType(ScrollView).instance, 'scrollTo')
      .mockImplementation(() => {})
    // The mocked ScrollView shares one scrollTo, so drop earlier calls
    scrollTo.mockClear()
    fireEvent(plain.getByTestId('training-science-sections-anchor'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 900, width: 360, height: 300 } },
    })
    expect(plain.queryByTestId('training-science-link-target')).toBeNull()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('never scrolls above the top', () => {
    expect(scrollTarget(4, 2)).toBe(0)
    expect(scrollTarget(900, 420)).toBe(1304)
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
