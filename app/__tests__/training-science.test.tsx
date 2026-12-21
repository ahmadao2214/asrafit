import React from 'react'
import { BackHandler } from 'react-native'
import { act, fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'

let mockProgram: any
let mockCoreLifts: any[] | undefined = []
const mockBack = jest.fn()
const mockNavigate = jest.fn()
const mockDismiss = jest.fn()
let mockCanDismiss = false
let mockParams: { section?: string } = {}
let mockFocus: (() => void) | null = null

// The loading screens' mark runs on reanimated, whose worklets runtime doesn't load under Jest
jest.mock('react-native-reanimated', () => jest.requireActual('../../jest/reanimatedMock'))
jest.mock('convex/react', () => ({
  useQuery: (name: string) => {
    if (name === 'getCurrentProgramState') return mockProgram
    if (name === 'getCoreLiftExercises') return mockCoreLifts
    return undefined
  },
}))

jest.mock('../../convex/_generated/api', () => ({
  api: {
    userPrograms: { getCurrentProgramState: 'getCurrentProgramState' },
    userMaxes: { getCoreLiftExercises: 'getCoreLiftExercises' },
  },
}))

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  // Runs on mount like a first focus; mockFocus() is a later return to this tab
  useFocusEffect: (callback: () => void) => {
    mockFocus = callback
    require('react').useEffect(() => callback(), [callback])
  },
  useRouter: () => ({
    back: mockBack,
    navigate: mockNavigate,
    dismiss: mockDismiss,
    canDismiss: () => mockCanDismiss,
    push: jest.fn(),
  }),
}))

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))

let mockScheme: 'chalkboard' | 'whiteboard' = 'whiteboard'
jest.mock('../../hooks/useSportScheme', () => ({ useSportScheme: () => mockScheme }))

let mockUser: any = { _id: 'user_1', name: 'Test User' }
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, isLoading: false }),
}))

import TrainingSciencePage from '../(athlete)/training-science/index'
import { SPORT_SCHEMES, paint, paintedColors, sportPaint } from '../../jest/sportPaint'

const AllTheProviders = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

function renderPage() {
  return render(<TrainingSciencePage />, { wrapper: AllTheProviders })
}

describe('TrainingSciencePage', () => {
  beforeEach(() => {
    mockProgram = { phase: 'SPP', gppCategoryId: 4, sportName: 'Basketball' }
    mockCoreLifts = [{ slug: 'back_squat', currentMax: 200, lastUpdated: null }]
    mockUser = { _id: 'user_1', name: 'Test User' }
    mockBack.mockReset()
    mockNavigate.mockReset()
    mockDismiss.mockReset()
    mockCanDismiss = false
    mockParams = {}
    mockFocus = null
  })

  it('opens the newly linked section on a second visit while the screen stays mounted', () => {
    mockParams = { section: 'category' }
    const page = renderPage()
    expect(page.getByTestId('training-science-category-body')).toBeTruthy()
    // Back to Profile, then Experience's link: same mounted screen, new param
    mockParams = { section: 'factors' }
    act(() => mockFocus?.())
    page.rerender(<TrainingSciencePage />)
    expect(page.queryByTestId('training-science-category-body')).toBeNull()
    expect(page.getByTestId('training-science-factors-body')).toBeTruthy()
  })

  it('reopens the same linked section on re-entry after the athlete closed it', () => {
    mockParams = { section: 'factors' }
    const page = renderPage()
    fireEvent.press(page.getByTestId('training-science-factors-row'))
    expect(page.queryByTestId('training-science-factors-body')).toBeNull()
    act(() => mockFocus?.())
    expect(page.getByTestId('training-science-factors-body')).toBeTruthy()
  })

  it('arrives with nothing open from the Learn row after a linked visit', () => {
    mockParams = { section: 'factors' }
    const page = renderPage()
    mockParams = {}
    act(() => mockFocus?.())
    page.rerender(<TrainingSciencePage />)
    expect(page.queryByTestId('training-science-factors-body')).toBeNull()
  })

  it('opens Your profile factors for the Experience link', () => {
    mockParams = { section: 'experience' }
    const page = renderPage()
    expect(page.getByTestId('training-science-factors-body')).toBeTruthy()
    expect(page.getByTestId('training-science-link-target')).toHaveTextContent(
      'Your years of training experience',
      { exact: false }
    )
  })

  it('opens the section a Profile row links to, and ignores an unknown one', () => {
    mockParams = { section: 'factors' }
    const linked = renderPage()
    expect(linked.getByTestId('training-science-factors-body')).toBeTruthy()
    linked.unmount()
    mockParams = { section: 'nope' }
    const unknown = renderPage()
    expect(unknown.queryByTestId('training-science-factors-body')).toBeNull()
  })

  it('shows the loading state until the program arrives', () => {
    mockProgram = undefined
    const { getByTestId, queryByTestId } = renderPage()
    expect(getByTestId('training-science-loading')).toBeTruthy()
    expect(queryByTestId('training-science')).toBeNull()
  })

  it('has one title, the intro line, the three phases as words and every section', () => {
    const { getByTestId, getByText, queryByText } = renderPage()
    expect(getByTestId('training-science-title')).toHaveTextContent('Training Science')
    expect(getByText(/built on sports science principles/i)).toBeTruthy()
    expect(getByText('The three phases')).toBeTruthy()
    for (const phase of ['build', 'train', 'sharpen']) {
      expect(getByTestId(`training-science-phase-${phase}`)).toBeTruthy()
    }
    for (const label of [
      'Understanding your numbers',
      'Training intensity',
      'Your sport category',
      'Your profile factors',
      'Rest periods',
    ]) {
      expect(getByText(label)).toBeTruthy()
    }
    expect(queryByText(/\b(GPP|SPP|SSP)\b/)).toBeNull()
  })

  it('says the recovery week cuts sets and keeps weight, reps and effort (#275)', () => {
    const { getByTestId, queryByText } = renderPage()
    fireEvent.press(getByTestId('training-science-intensity-row'))
    expect(getByTestId('training-science-intensity-recovery')).toHaveTextContent(
      /recovery week\. You do fewer sets\. Weight, reps and effort stay the same\./
    )
    expect(queryByText(/Low, Moderate, and High/)).toBeNull()
  })

  it("marks the athlete's phase Current", () => {
    const { getByTestId } = renderPage()
    expect(getByTestId('training-science-phase-train')).toHaveTextContent(/Current/)
    expect(getByTestId('training-science-phase-build')).not.toHaveTextContent(/Current/)
  })

  it("names the athlete's sport category, without its number", () => {
    const { getByTestId } = renderPage()
    fireEvent.press(getByTestId('training-science-category-row'))
    expect(getByTestId('training-science-category-name')).toHaveTextContent('Strength')
    expect(getByTestId('training-science-category-body')).toHaveTextContent(
      /Maximum Strength & Power/
    )
    expect(getByTestId('training-science-category-body')).not.toHaveTextContent(/Category 4/)
  })

  it('leaves the category section and Current off with no program', () => {
    mockProgram = null
    const { queryByTestId, queryByText } = renderPage()
    expect(queryByTestId('training-science-category-row')).toBeNull()
    expect(queryByText('Current')).toBeNull()
  })

  it("opens Understanding your numbers in place, on the athlete's own back squat", () => {
    const { getByTestId, queryByTestId } = renderPage()
    fireEvent.press(getByTestId('training-science-numbers-row'))
    expect(queryByTestId('training-science')).toBeNull()
    expect(getByTestId('understanding-numbers-title')).toHaveTextContent(
      'Understanding your numbers'
    )
    expect(getByTestId('understanding-numbers-worked')).toHaveTextContent(
      'Your back squat 1RM is 200 lb. A Build set at 65% of it is 130 lb, rounded down to the nearest 5 lb.'
    )
    fireEvent.press(getByTestId('understanding-numbers-back'))
    expect(getByTestId('training-science')).toBeTruthy()
    expect(mockBack).not.toHaveBeenCalled()
  })

  it('works the example from a sample max when no back squat max is set', () => {
    mockCoreLifts = [{ slug: 'back_squat', currentMax: null, lastUpdated: null }]
    const { getByTestId } = renderPage()
    fireEvent.press(getByTestId('training-science-numbers-row'))
    expect(getByTestId('understanding-numbers-worked')).toHaveTextContent(
      /^Say your back squat 1RM is 135 lb\./
    )
  })

  it('handles Android hardware Back to close Understanding your numbers in place', () => {
    const listeners: Array<() => boolean | null | undefined> = []
    const spy = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_event, handler) => {
        const fn = handler as unknown as () => boolean | null | undefined
        listeners.push(fn)
        return {
          remove: () => {
            const idx = listeners.indexOf(fn)
            if (idx >= 0) listeners.splice(idx, 1)
          },
        }
      })
    try {
      const { getByTestId, queryByTestId } = renderPage()
      fireEvent.press(getByTestId('training-science-numbers-row'))
      expect(queryByTestId('training-science')).toBeNull()
      expect(listeners).toHaveLength(1)
      let handled: boolean | null | undefined = false
      act(() => {
        handled = listeners[0]()
      })
      expect(handled).toBe(true)
      expect(getByTestId('training-science')).toBeTruthy()
      expect(mockBack).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })

  it.each([false, true])('returns to Profile even with a dismissible stack (%s)', (canDismiss) => {
    mockParams = { section: 'category' }
    mockCanDismiss = canDismiss
    const { getByTestId } = renderPage()
    fireEvent.press(getByTestId('training-science-back'))
    expect(mockNavigate).toHaveBeenCalledWith('/(athlete)/profile')
    expect(mockDismiss).not.toHaveBeenCalled()
    expect(mockBack).not.toHaveBeenCalled()
  })

  it.each(SPORT_SCHEMES)('sits on the %s instrument ground with no phase fill', (scheme) => {
    mockScheme = scheme
    try {
      const { getByTestId } = renderPage()
      const root = getByTestId('training-science') as unknown as Parameters<typeof paintedColors>[0]
      expect(paint(root).backgroundColor).toBe(sportPaint(scheme).ground)
      const fills = ['#3B82F6', '#1D4ED8', '#1E3A8A', '#BFDBFE', '#60A5FA']
      expect(paintedColors(root).filter((c) => [...fills, '#2563EB'].includes(c))).toEqual([])
    } finally {
      mockScheme = 'whiteboard'
    }
  })
})
