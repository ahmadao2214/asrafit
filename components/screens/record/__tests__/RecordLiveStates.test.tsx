import React from 'react'
import { fireEvent, render } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../../tamagui.config'
import { sportTheme } from '../../../../lib/sportTokens'
import { HistoryEmptyScreen } from '../HistoryEmptyScreen'
import { HistoryScreen, SAMPLE_HISTORY_EDGE_WEEKS, sessionMeta } from '../HistoryScreen'
import { MaxSheet } from '../MaxSheet'
import { SAMPLE_MAXES } from '../maxes'
import {
  ProfileScreen,
  SAMPLE_PROFILE,
  SAMPLE_PROFILE_NEW_ATHLETE,
  SAMPLE_UNSET_MAXES,
} from '../ProfileScreen'
import { RecordLoadingScreen } from '../RecordLoadingScreen'
import { TrainingScienceScreen } from '../TrainingScienceScreen'
import { UnderstandingNumbersScreen } from '../UnderstandingNumbersScreen'

jest.mock('expo-router', () => ({ useIsFocused: () => true }))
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

function renderIt(ui: React.ReactElement) {
  return render(ui, { wrapper: AllTheProviders })
}

describe('History, with real-data states', () => {
  it('leaves a missing duration or phase off the meta line', () => {
    expect([
      sessionMeta({
        id: 'a',
        name: 'A',
        dateLabel: 'Tue, Nov 24',
        minutes: null,
        phase: 'Train',
      }),
      sessionMeta({
        id: 'b',
        name: 'B',
        dateLabel: 'Tue, Nov 24',
        minutes: 40,
        phase: null,
      }),
      sessionMeta({ id: 'c', name: 'C', dateLabel: 'Tue, Nov 24' }),
    ]).toEqual(['Tue, Nov 24 · Train', 'Tue, Nov 24 · 40 min', 'Tue, Nov 24'])
  })

  it('says Not finished in words, with no check, and Done with one', () => {
    const { getByTestId } = renderIt(
      <HistoryScreen sport="basketball" scheme="chalkboard" weeks={SAMPLE_HISTORY_EDGE_WEEKS} />
    )
    expect(getByTestId('history-session-e1-status')).toHaveTextContent('Not finished')
    expect(getByTestId('history-session-e3-status')).toHaveTextContent('Done')
    expect(getByTestId('history-session-e3-name')).toHaveTextContent(/Landing Mechanics$/)
  })

  it('shows the summary it is given in place of the row count', () => {
    const { getByTestId } = renderIt(
      <HistoryScreen
        sport="basketball"
        scheme="chalkboard"
        summary="15 workouts done · 2 weeks on plan"
      />
    )
    expect(getByTestId('history-supporting')).toHaveTextContent(
      '15 workouts done · 2 weeks on plan'
    )
  })

  it('draws no tab bar of its own when the host navigator draws one', () => {
    const own = renderIt(<HistoryScreen sport="basketball" scheme="chalkboard" />)
    expect(own.getByTestId('history-tab-bar')).toBeTruthy()
    const hosted = renderIt(<HistoryScreen sport="basketball" scheme="chalkboard" hostTabBar />)
    expect(hosted.queryByTestId('history-tab-bar')).toBeNull()
    const empty = renderIt(<HistoryEmptyScreen sport="basketball" scheme="chalkboard" hostTabBar />)
    expect(empty.queryByTestId('history-empty-tab-bar')).toBeNull()
    expect(empty.getByTestId('history-empty-start')).toBeTruthy()
  })
})

describe('Profile, with real-data states', () => {
  it('for a new athlete: a long name, no program rows, and one Add your maxes row', () => {
    const { getByTestId, queryByTestId } = renderIt(
      <ProfileScreen
        sport="basketball"
        scheme="whiteboard"
        profile={SAMPLE_PROFILE_NEW_ATHLETE}
        maxes={SAMPLE_UNSET_MAXES}
        onEditMax={() => {}}
      />
    )
    expect(getByTestId('profile-title')).toHaveTextContent('Alexandra Montgomery-Okonkwo')
    expect(queryByTestId('profile-supporting')).toBeNull()
    expect(queryByTestId('profile-phase-line')).toBeNull()
    expect(queryByTestId('profile-category')).toBeNull()
    // A long address stays on one line, clipped in the middle; the row still says all of it
    expect(getByTestId('profile-email-value')).toHaveTextContent(
      SAMPLE_PROFILE_NEW_ATHLETE.email ?? ''
    )
    expect(getByTestId('profile-email').props.accessibilityLabel).toBe(
      `Email, ${SAMPLE_PROFILE_NEW_ATHLETE.email}`
    )
    // No max set: one action naming all three lifts, not three "+ Add max" tiles
    expect(getByTestId('profile-add-maxes').props.accessibilityLabel).toBe(
      'Add your maxes: Back squat, Bench press and Trap bar deadlift'
    )
    for (const max of SAMPLE_UNSET_MAXES) {
      expect(queryByTestId(`profile-max-${max.slug}`)).toBeNull()
    }
  })

  it('shows Feedback and Settings only when they are wired', () => {
    const bare = renderIt(
      <ProfileScreen sport="basketball" scheme="whiteboard" profile={SAMPLE_PROFILE} />
    )
    expect(bare.queryByTestId('profile-feedback')).toBeNull()
    expect(bare.queryByTestId('profile-settings')).toBeNull()
    const onOpenFeedback = jest.fn()
    const wired = renderIt(
      <ProfileScreen
        sport="basketball"
        scheme="whiteboard"
        profile={SAMPLE_PROFILE}
        onOpenFeedback={onOpenFeedback}
        onOpenSettings={() => {}}
      />
    )
    fireEvent.press(wired.getByTestId('profile-feedback-bug'))
    expect(onOpenFeedback).toHaveBeenCalledWith('bug')
    expect(wired.getByTestId('profile-app-settings')).toBeTruthy()
  })

  it('draws no tab bar of its own when the host navigator draws one', () => {
    const { queryByTestId } = renderIt(
      <ProfileScreen sport="basketball" scheme="whiteboard" hostTabBar />
    )
    expect(queryByTestId('profile-tab-bar')).toBeNull()
  })
})

describe('Max sheet, with real-data states', () => {
  const lift = SAMPLE_MAXES[0]
  const sheet = (props: Partial<React.ComponentProps<typeof MaxSheet>>) => (
    <MaxSheet
      open
      onOpenChange={() => {}}
      sport="basketball"
      scheme="chalkboard"
      lifts={[{ ...lift, value: null }]}
      {...props}
    />
  )

  it('opens an unset lift blank, and a saved one on its max and tested date', () => {
    const unset = renderIt(sheet({}))
    expect(unset.getByTestId('max-sheet-intro')).toHaveTextContent(
      'Enter a recent set or use 1 rep for a known max.'
    )
    expect(unset.getByTestId('max-sheet-weight')).toHaveDisplayValue('')
    expect(
      renderIt(sheet({ lifts: [lift], lastTestedLabel: 'Sep 28' })).getByTestId('max-sheet-intro')
    ).toHaveTextContent(/^Current max 135 lb, last tested Sep 28\./)
  })

  it('takes no second save while one is in flight', () => {
    const onSave = jest.fn()
    const { getByTestId } = renderIt(sheet({ saving: true, onSave }))
    fireEvent.changeText(getByTestId('max-sheet-weight'), '150')
    fireEvent.changeText(getByTestId('max-sheet-reps'), '1')
    fireEvent.press(getByTestId('max-sheet-save'))
    expect(onSave).not.toHaveBeenCalled()
  })

  it('states a failed save in words', () => {
    const { getByTestId } = renderIt(sheet({ error: 'Could not save.' }))
    expect(getByTestId('max-sheet-error')).toHaveTextContent('Could not save.')
  })
})

describe('Training Science, with real-data states', () => {
  it('leaves the category section and Current off before there is a program', () => {
    const { queryByTestId, queryByText } = renderIt(
      <TrainingScienceScreen
        sport="basketball"
        scheme="chalkboard"
        currentPhase={null}
        categoryName={null}
      />
    )
    expect(queryByTestId('training-science-category-row')).toBeNull()
    expect(queryByText('Current')).toBeNull()
  })

  it('calls onOpenNumbers when the section opens, not when it closes', () => {
    const onOpenNumbers = jest.fn()
    const { getByTestId } = renderIt(
      <TrainingScienceScreen sport="basketball" scheme="chalkboard" onOpenNumbers={onOpenNumbers} />
    )
    fireEvent.press(getByTestId('training-science-numbers-row'))
    fireEvent.press(getByTestId('training-science-numbers-row'))
    expect(onOpenNumbers).toHaveBeenCalledTimes(1)
  })

  it('works the example from a sample max, and says so, when no max is set', () => {
    const { getByTestId } = renderIt(
      <UnderstandingNumbersScreen sport="basketball" scheme="chalkboard" oneRepMax={null} />
    )
    expect(getByTestId('understanding-numbers-worked')).toHaveTextContent(
      'Say your back squat 1RM is 135 lb. A Build set at 65% of it is 85 lb, rounded down to the nearest 5 lb.'
    )
  })
})

describe('RecordLoadingScreen', () => {
  it('shows the loading mark and Loading… on the instrument ground', () => {
    const { getByTestId, getByText } = renderIt(
      <RecordLoadingScreen sport="soccer" scheme="whiteboard" testID="x" />
    )
    expect(getByText('Loading…', { includeHiddenElements: true })).toBeTruthy() // hidden from screen readers until the 450 ms delay
    const style = Array.isArray(getByTestId('x').props.style)
      ? Object.assign({}, ...getByTestId('x').props.style)
      : getByTestId('x').props.style
    expect(style.backgroundColor).toBe(sportTheme('soccer', 'whiteboard').instrumentBackground.hex)
  })
})
