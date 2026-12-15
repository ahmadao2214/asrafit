import React, { useEffect, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { FirstRunAboutScreen } from '../../components/screens/onboarding/FirstRunAboutScreen'
import { FirstRunDaysScreen } from '../../components/screens/onboarding/FirstRunDaysScreen'
import { FirstRunSeasonScreen } from '../../components/screens/onboarding/FirstRunSeasonScreen'
import { FirstRunSportScreen } from '../../components/screens/onboarding/FirstRunSportScreen'
import { DEFAULT_TRAINING_DAYS, type YearsChoice } from '../../lib/firstRun'
import { boardSpecFor } from '../../lib/sportBoards'
import {
  ALL_SPORTS,
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type SportSlug,
} from '../../lib/sportTokens'
import type { AgeGroup } from '../../types'
import { figmaDesign } from './frame/design'
import { useFrame } from './frame/StoryFrame'

function hexToRgbString(hex: string): string {
  const raw = hex.startsWith('#') ? hex.slice(1) : hex
  const r = Number.parseInt(raw.slice(0, 2), 16)
  const g = Number.parseInt(raw.slice(2, 4), 16)
  const b = Number.parseInt(raw.slice(4, 6), 16)
  return `rgb(${r}, ${g}, ${b})`
}

function assertNoForbiddenCopy(root: HTMLElement) {
  const text = root.textContent ?? ''
  expect(text).not.toMatch(/\b1[23]\s*weeks\b/i)
  expect(text).not.toMatch(/\$35\b/)
  expect(text).not.toMatch(/\b[GS]PP\b/)
  expect(text).not.toMatch(/\bSSP\b/)
}

function assertNeutralPrimaryCta(cta: HTMLElement, sport: SportSlug, scheme: Scheme) {
  const theme = sportTheme(sport, scheme)
  const bg = window.getComputedStyle(cta).backgroundColor
  expect(bg).toBe(hexToRgbString(theme.button.hex))
  expect(bg).not.toBe(hexToRgbString(theme.marker.hex))
  expect(bg).not.toBe('rgb(37, 99, 235)')
}

function resolveGlobals(globals: Record<string, unknown>): {
  sport: SportSlug
  scheme: Scheme
} {
  const sport = resolveSportSlug(typeof globals.sport === 'string' ? globals.sport : 'basketball')
  const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
  return { sport, scheme }
}

function Step1SportStory() {
  const { sport, scheme } = useFrame()
  const [selectedSport, setSelectedSport] = useState<SportSlug>(sport)

  useEffect(() => {
    setSelectedSport(sport)
  }, [sport])

  return (
    <FirstRunSportScreen
      sport={selectedSport}
      scheme={scheme}
      onSelectSport={setSelectedSport}
      onContinue={() => {}}
    />
  )
}

function Step2SeasonStory() {
  const { sport, scheme } = useFrame()
  const [seasonStart, setSeasonStart] = useState<string | null>('2027-05-15')

  return (
    <FirstRunSeasonScreen
      sport={sport}
      scheme={scheme}
      seasonStart={seasonStart}
      defaultDate="2027-05-15"
      onChangeSeasonStart={setSeasonStart}
      onContinue={() => {}}
      onBack={() => {}}
    />
  )
}

function Step3DaysStory() {
  const { sport, scheme } = useFrame()
  const [trainingDays, setTrainingDays] = useState<number[]>([...DEFAULT_TRAINING_DAYS])

  return (
    <FirstRunDaysScreen
      sport={sport}
      scheme={scheme}
      trainingDays={trainingDays}
      onChangeTrainingDays={setTrainingDays}
      onContinue={() => {}}
      onBack={() => {}}
    />
  )
}

function Step4AboutStory() {
  const { sport, scheme } = useFrame()
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('18-35')
  const [years, setYears] = useState<YearsChoice>('1-2')

  return (
    <FirstRunAboutScreen
      sport={sport}
      scheme={scheme}
      ageGroup={ageGroup}
      years={years}
      onSelectAgeGroup={setAgeGroup}
      onSelectYears={setYears}
      onContinue={() => {}}
      onBack={() => {}}
    />
  )
}

const meta = {
  title: 'Page 01 · Onboarding/First Run 1–4',
  component: Step1SportStory,
  parameters: figmaDesign('43:1285'),
} satisfies Meta<typeof Step1SportStory>

export default meta

export const Step1Sport: StoryObj<typeof meta> = {
  render: () => <Step1SportStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertNoForbiddenCopy(canvasElement)

    const cta = canvas.getByTestId('first-run-primary-cta')
    assertNeutralPrimaryCta(cta, sport, scheme)

    const initialRow = canvas.getByTestId(`sport-row-${sport}`)
    await expect(initialRow).toHaveAttribute('aria-checked', 'true')

    const altSport: SportSlug = sport === 'soccer' ? 'basketball' : 'soccer'
    const altRow = canvas.getByTestId(`sport-row-${altSport}`)
    await userEvent.click(altRow)
    await waitFor(() => expect(altRow).toHaveAttribute('aria-checked', 'true'))
    expect(window.getComputedStyle(altRow).backgroundColor).toBe('rgba(0, 0, 0, 0)')

    // Search filter + empty state, then restore for clean screenshot.
    const searchInput = canvas.getByTestId('sport-search-input')
    await userEvent.type(searchInput, 'swim')
    await expect(canvas.getByTestId('sport-row-swimming')).toBeVisible()
    await expect(canvas.getByTestId('sport-row-basketball')).toBeVisible()
    await expect(canvas.queryByTestId('sport-row-tennis')).toBeNull()

    await userEvent.clear(searchInput)
    await userEvent.type(searchInput, 'zzzz-none')
    await expect(canvas.getByTestId('sport-search-empty')).toHaveTextContent(
      'No sports match that search.'
    )

    await userEvent.clear(searchInput)
    await userEvent.click(canvas.getByTestId(`sport-row-${sport}`))
    await waitFor(() =>
      expect(canvas.getByTestId(`sport-row-${sport}`)).toHaveAttribute('aria-checked', 'true')
    )
    assertNoForbiddenCopy(canvasElement)
  },
}

export const Step1All27Sports: StoryObj<typeof meta> = {
  parameters: { ...figmaDesign('43:1285'), frame: 'fluid' },
  render: () => <Step1SportStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertNoForbiddenCopy(canvasElement)

    assertNeutralPrimaryCta(canvas.getByTestId('first-run-primary-cta'), sport, scheme)

    await expect(canvas.getByText('Popular')).toBeVisible()
    const radios = canvas.getAllByRole('radio')
    expect(radios).toHaveLength(ALL_SPORTS.length)
    expect(radios.slice(0, 6).map((row) => row.getAttribute('data-testid'))).toEqual([
      'sport-row-basketball',
      'sport-row-soccer',
      'sport-row-football',
      'sport-row-baseball',
      'sport-row-volleyball',
      'sport-row-track-sprints-jumps',
    ])
    await expect(canvas.getByTestId(`sport-row-${sport}`)).toHaveAttribute('aria-checked', 'true')
  },
}

export const Step2FirstGame: StoryObj<typeof meta> = {
  render: () => <Step2SeasonStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertNoForbiddenCopy(canvasElement)
    expect(canvasElement.textContent ?? '').not.toMatch(/\b\d+\s*weeks\b/i)

    assertNeutralPrimaryCta(canvas.getByTestId('first-run-primary-cta'), sport, scheme)

    const expectedEvent = boardSpecFor(sport).firstEvent.toLowerCase()
    await expect(canvas.getByTestId('first-run-title')).toHaveTextContent(
      `When is your ${expectedEvent}?`
    )

    const noSeasonChoice = canvas.getByTestId('season-choice-none')
    await expect(canvas.queryByTestId('season-choice-date')).toBeNull()
    await expect(noSeasonChoice).toHaveAttribute('aria-checked', 'false')
    await expect(canvas.getByTestId('season-calendar')).toBeVisible()
    await expect(canvas.getByTestId('season-date-display')).toHaveTextContent('Sat, May 15')

    await userEvent.click(canvas.getByTestId('season-day-2027-05-16'))
    await waitFor(() =>
      expect(canvas.getByTestId('season-date-display')).toHaveTextContent('Sun, May 16')
    )

    await userEvent.click(noSeasonChoice)
    await waitFor(() => expect(noSeasonChoice).toHaveAttribute('aria-checked', 'true'))
    await expect(canvas.queryByTestId('season-date-display')).toBeNull()

    await userEvent.click(canvas.getByTestId('season-day-2027-05-15'))
    await waitFor(() =>
      expect(canvas.getByTestId('season-date-display')).toHaveTextContent('Sat, May 15')
    )
    assertNoForbiddenCopy(canvasElement)
  },
}

export const Step3TrainingDays: StoryObj<typeof meta> = {
  render: () => <Step3DaysStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertNoForbiddenCopy(canvasElement)

    const cta = canvas.getByTestId('first-run-primary-cta')
    assertNeutralPrimaryCta(cta, sport, scheme)

    const monday = canvas.getByTestId('day-toggle-1')
    const tuesday = canvas.getByTestId('day-toggle-2')
    const wednesday = canvas.getByTestId('day-toggle-3')
    const friday = canvas.getByTestId('day-toggle-5')

    await expect(monday).toHaveAttribute('aria-pressed', 'true')
    await expect(tuesday).toHaveAttribute('aria-pressed', 'false')
    await expect(canvas.getByTestId('training-days-summary')).toHaveTextContent('3 sessions a week')
    await expect(canvas.getByTestId('training-days-list')).toHaveTextContent('Mon / Wed / Fri')

    await userEvent.click(tuesday)
    await waitFor(() => expect(tuesday).toHaveAttribute('aria-pressed', 'true'))
    await expect(canvas.getByTestId('training-days-summary')).toHaveTextContent('4 sessions a week')
    expect(window.getComputedStyle(tuesday).backgroundColor).toBe('rgba(0, 0, 0, 0)')

    tuesday.focus()
    await userEvent.keyboard(' ')
    await waitFor(() => expect(tuesday).toHaveAttribute('aria-pressed', 'false'))
    await expect(canvas.getByTestId('training-days-summary')).toHaveTextContent('3 sessions a week')

    await userEvent.click(monday)
    await userEvent.click(wednesday)
    await waitFor(() => expect(friday).toHaveAttribute('aria-pressed', 'true'))
    await expect(canvas.getByTestId('training-days-summary')).toHaveTextContent('1 session a week')
    await userEvent.click(friday)
    await expect(friday).toHaveAttribute('aria-pressed', 'true')

    await userEvent.click(monday)
    await userEvent.click(wednesday)
    await waitFor(() =>
      expect(canvas.getByTestId('training-days-summary')).toHaveTextContent('3 sessions a week')
    )
    await expect(cta).not.toHaveAttribute('aria-disabled', 'true')
    assertNoForbiddenCopy(canvasElement)
  },
}

export const Step4About: StoryObj<typeof meta> = {
  render: () => <Step4AboutStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertNoForbiddenCopy(canvasElement)

    assertNeutralPrimaryCta(canvas.getByTestId('first-run-primary-cta'), sport, scheme)

    const groups = canvas.getAllByRole('radiogroup')
    expect(groups).toHaveLength(2)

    const perfAge = canvas.getByTestId('age-choice-18-35')
    const vitalityAge = canvas.getByTestId('age-choice-36+')
    await expect(perfAge).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(vitalityAge)
    await waitFor(() => expect(vitalityAge).toHaveAttribute('aria-checked', 'true'))
    await expect(perfAge).toHaveAttribute('aria-checked', 'false')

    const midYears = canvas.getByTestId('years-choice-1-2')
    const vetYears = canvas.getByTestId('years-choice-3+')
    await expect(midYears).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(vetYears)
    await waitFor(() => expect(vetYears).toHaveAttribute('aria-checked', 'true'))
    await expect(midYears).toHaveAttribute('aria-checked', 'false')
    canvas.getByTestId('first-run-scroll').scrollTop = 0
    assertNoForbiddenCopy(canvasElement)
  },
}
