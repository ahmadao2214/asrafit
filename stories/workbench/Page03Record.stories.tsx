import React, { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import {
  CheckInScreen,
  type EffortChoice,
  type EnergyChoice,
} from '../../components/screens/record/CheckInScreen'
import { HistoryEmptyScreen } from '../../components/screens/record/HistoryEmptyScreen'
import {
  HistoryScreen,
  SAMPLE_HISTORY_EDGE_WEEKS,
} from '../../components/screens/record/HistoryScreen'
import { MaxSheet } from '../../components/screens/record/MaxSheet'
import { BugReportSheet, FeatureRequestSheet, RatingFeedbackSheet } from '../../components/feedback'
import { isSavableMax, SAMPLE_MAXES, type CoreMax } from '../../components/screens/record/maxes'
import {
  type ProfileFeedback,
  ProfileScreen,
  SAMPLE_PROFILE,
  SAMPLE_PROFILE_NEW_ATHLETE,
  SAMPLE_UNSET_MAXES,
} from '../../components/screens/record/ProfileScreen'
import { RecordLoadingScreen } from '../../components/screens/record/RecordLoadingScreen'
import { ReassessmentMaxesScreen } from '../../components/screens/record/ReassessmentMaxesScreen'
import {
  ReassessmentScreen,
  type NextStepChoice,
} from '../../components/screens/record/ReassessmentScreen'
import { SettingsScreen } from '../../components/screens/record/SettingsScreen'
import { HealthDisclaimerSheet } from '../../components/settings/HealthDisclaimerSheet'
import { MAX_FONT_SCALE, TextScalePreview } from '../../components/system'
import { TrainingScienceScreen } from '../../components/screens/record/TrainingScienceScreen'
import { UnderstandingNumbersScreen } from '../../components/screens/record/UnderstandingNumbersScreen'
import { SPORT_DISPLAY_NAMES } from '../../components/screens/onboarding/FirstRunSportScreen'
import { resolveSportSlug, sportTheme, type Scheme, type SportSlug } from '../../lib/sportTokens'
import type { ProfileFacts, ProfileMax } from '../../components/screens/record/ProfileScreen'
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

/** Every role="button" with a filled face on screen: at most the one neutral button. */
function assertAtMostOneFilledButton(root: HTMLElement, sport: SportSlug, scheme: Scheme) {
  const theme = sportTheme(sport, scheme)
  const filled = Array.from(
    root.querySelectorAll<HTMLElement>('[role="button"], [role="radio"], [role="tab"]')
  ).filter((el) => {
    const bg = window.getComputedStyle(el).backgroundColor
    return bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent'
  })
  expect(filled.length).toBeLessThanOrEqual(1)
  for (const el of filled) {
    expect(window.getComputedStyle(el).backgroundColor).toBe(hexToRgbString(theme.button.hex))
  }
}

/** Clicks leave focus on the control; clear it so the screenshot shows the resting state. */
function blurActive(doc: Document) {
  const active = doc.activeElement
  if (active instanceof HTMLElement) active.blur()
}

function assertGround(el: HTMLElement, hex: string) {
  expect(window.getComputedStyle(el).backgroundColor).toBe(hexToRgbString(hex))
}

function assertNoPlay(root: HTMLElement) {
  expect(root.querySelector('[data-testid="sport-board-svg"]')).toBeNull()
}

function resolveGlobals(globals: Record<string, unknown>): { sport: SportSlug; scheme: Scheme } {
  const sport = resolveSportSlug(typeof globals.sport === 'string' ? globals.sport : 'basketball')
  const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
  return { sport, scheme }
}

/**
 * iOS's largest accessibility text size. TextScalePreview draws the system type
 * at min(this, each role's cap), which is what the phone shows.
 */
const LARGEST_TEXT = 3.1

/**
 * Nothing on the screen runs past the phone's right edge, and no line of text
 * is wider than the screen (the hostile-content check).
 */
function assertNothingOverflows(root: HTMLElement) {
  const right = root.getBoundingClientRect().right
  const wide = Array.from(root.querySelectorAll<HTMLElement>('*')).filter((el) => {
    if (el.closest('[aria-hidden="true"]')) return false
    const box = el.getBoundingClientRect()
    return box.width > 0 && box.right > right + 1
  })
  expect(wide.map((el) => el.getAttribute('data-testid') ?? el.textContent?.slice(0, 40))).toEqual(
    []
  )
}

/** Scrolls App settings so the connector card starts at the top of the shot. */
function showConnector(root: HTMLElement) {
  const scroll = within(root).getByTestId('settings-scroll')
  const card = within(root).getByTestId('settings-assistant')
  scroll.scrollTop += card.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 16
}

/** Real worst cases for Profile: a 60-character name, a long sport, long facts, a long email, a four-digit max. */
const HOSTILE_PROFILE: ProfileFacts = {
  name: 'Maximiliana Alexandra Montgomery-Okonkwo de la Fuente-Rivera',
  sport: 'Track and Field (Sprints, Hurdles and Jumps)',
  skillLevel: 'Intermediate',
  phase: 'Sharpen',
  week: 11,
  category: 'Explosive power, speed and change of direction',
  daysPerWeek: 6,
  experience: 'More than five years of structured training',
  lastAssessment: 'Sep 28',
  email: 'maximiliana.alexandra.montgomery-okonkwo@university-athletics.example.edu',
}

/** One name with no break opportunity at all. */
const UNBROKEN_NAME = 'Wolfeschlegelsteinhausenbergerdorffvoralternwarengewissenhaft'

const HOSTILE_MAXES: readonly ProfileMax[] = [
  { slug: 'back_squat', name: 'Back squat', value: 1995 },
  { slug: 'bench_press', name: 'Bench press', value: null },
  { slug: 'trap_bar_deadlift', name: 'Trap bar deadlift', value: 1105 },
]

/** A connector address with no hyphen or space to break at. */
const HOSTILE_ADDRESS =
  'https://wanderfitproductiondeploymentwithaverylongname0123456789.convex.site/mcp'

// ---- Story views -------------------------------------------------------------

function HistoryEmptyView() {
  const { sport, scheme } = useFrame()
  return <HistoryEmptyScreen sport={sport} scheme={scheme} onStartWorkout={() => {}} />
}

function HistoryView() {
  const { sport, scheme } = useFrame()
  return <HistoryScreen sport={sport} scheme={scheme} onOpenSession={() => {}} />
}

/** Real worst cases: a long name, no duration, a session not finished, an older week, and the progress line. */
function HistoryEdgeCasesView() {
  const { sport, scheme } = useFrame()
  return (
    <HistoryScreen
      sport={sport}
      scheme={scheme}
      weeks={SAMPLE_HISTORY_EDGE_WEEKS}
      summary="15 workouts done · 2 weeks on plan"
      onOpenSession={() => {}}
    />
  )
}

function RecordLoadingView() {
  const { sport, scheme } = useFrame()
  return <RecordLoadingScreen sport={sport} scheme={scheme} />
}

function CheckInView() {
  const { sport, scheme } = useFrame()
  const [effort, setEffort] = useState<EffortChoice | null>('Just right')
  const [energy, setEnergy] = useState<EnergyChoice | null>('Moderate')
  const [notes, setNotes] = useState('')
  return (
    <CheckInScreen
      sport={sport}
      scheme={scheme}
      effort={effort}
      energy={energy}
      notes={notes}
      onChangeEffort={setEffort}
      onChangeEnergy={setEnergy}
      onChangeNotes={setNotes}
      onContinue={() => {}}
      onBack={() => {}}
    />
  )
}

function ReassessmentMaxesView() {
  const { sport, scheme } = useFrame()
  const [maxes, setMaxes] = useState<CoreMax[]>([...SAMPLE_MAXES])
  return (
    <ReassessmentMaxesScreen
      sport={sport}
      scheme={scheme}
      maxes={maxes}
      currentMaxes={SAMPLE_MAXES}
      onChangeMax={(slug, value) => {
        if (!isSavableMax(value)) return
        setMaxes((prev) => prev.map((m) => (m.slug === slug ? { ...m, value } : m)))
      }}
      onContinue={() => {}}
      onSkip={() => {}}
      onBack={() => {}}
    />
  )
}

function ReassessmentView() {
  const { sport, scheme } = useFrame()
  // The screen is controlled: the route (hooks/useReassessment.ts) sets `confirmed` once the save lands.
  const [confirmed, setConfirmed] = useState<NextStepChoice | null>(null)
  return (
    <ReassessmentScreen
      sport={sport}
      scheme={scheme}
      completedSessions={10}
      plannedSessions={10}
      confirmed={confirmed}
      onConfirm={() => setConfirmed('move-on')}
      onDone={() => {}}
      onBack={() => {}}
    />
  )
}

function ProfileView({ initialSheetOpen = false }: { initialSheetOpen?: boolean }) {
  const { sport, scheme } = useFrame()
  const [maxes, setMaxes] = useState<CoreMax[]>([...SAMPLE_MAXES])
  const [editing, setEditing] = useState<CoreMax['slug'] | null>(
    initialSheetOpen ? 'back_squat' : null
  )
  const [draft, setDraft] = useState<number>(SAMPLE_MAXES[0].value)
  const lift = maxes.find((m) => m.slug === editing) ?? maxes[0]

  return (
    <ProfileScreen
      sport={sport}
      scheme={scheme}
      profile={{ ...SAMPLE_PROFILE, sport: SPORT_DISPLAY_NAMES[sport] }}
      maxes={maxes}
      onEditMax={(slug) => {
        const current = maxes.find((m) => m.slug === slug)
        if (!current || !isSavableMax(current.value)) return
        setDraft(current.value)
        setEditing(slug)
      }}
      onOpenTrainingScience={() => {}}
      onOpenFeedback={() => {}}
      onOpenSettings={() => {}}
      onSignOut={() => {}}
      overlay={
        <MaxSheet
          open={editing !== null}
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
          sport={sport}
          scheme={scheme}
          lift={lift}
          value={draft}
          onChangeValue={setDraft}
          lastTestedLabel="Sep 28"
          onSave={() => {
            if (!isSavableMax(draft)) return
            setMaxes((prev) => prev.map((m) => (m.slug === lift.slug ? { ...m, value: draft } : m)))
            setEditing(null)
          }}
          testID="max-sheet"
        />
      }
    />
  )
}

/** Profile with one of the three feedback sheets open over it (the mutations are the Convex mock). */
function ProfileFeedbackView({ initial }: { initial: ProfileFeedback }) {
  const { sport, scheme } = useFrame()
  const [open, setOpen] = useState<ProfileFeedback | null>(initial)
  const close = (next: boolean) => {
    if (!next) setOpen(null)
  }
  return (
    <ProfileScreen
      sport={sport}
      scheme={scheme}
      profile={{ ...SAMPLE_PROFILE, sport: SPORT_DISPLAY_NAMES[sport] }}
      onOpenTrainingScience={() => {}}
      onOpenFeedback={setOpen}
      onOpenSettings={() => {}}
      onSignOut={() => {}}
      overlay={
        <>
          <RatingFeedbackSheet
            open={open === 'rate'}
            onOpenChange={close}
            trigger="profile_manual"
            screenRoute="/(athlete)/profile"
            sport={sport}
            scheme={scheme}
          />
          <BugReportSheet
            open={open === 'bug'}
            onOpenChange={close}
            source="profile"
            screenRoute="/(athlete)/profile"
            sport={sport}
            scheme={scheme}
          />
          <FeatureRequestSheet
            open={open === 'feature'}
            onOpenChange={close}
            screenRoute="/(athlete)/profile"
            sport={sport}
            scheme={scheme}
          />
        </>
      }
    />
  )
}

/** The app as it ships on this branch: no feedback or settings logic yet, a new athlete with no maxes. */
function ProfileNewAthleteView() {
  const { sport, scheme } = useFrame()
  return (
    <ProfileScreen
      sport={sport}
      scheme={scheme}
      profile={SAMPLE_PROFILE_NEW_ATHLETE}
      maxes={SAMPLE_UNSET_MAXES}
      onEditMax={() => {}}
      onOpenTrainingScience={() => {}}
      onSignOut={() => {}}
    />
  )
}

function TrainingScienceView() {
  const { sport, scheme } = useFrame()
  return (
    <TrainingScienceScreen
      sport={sport}
      scheme={scheme}
      onOpenNumbers={() => {}}
      onBack={() => {}}
    />
  )
}

function UnderstandingNumbersView({ oneRepMax }: { oneRepMax?: number | null }) {
  const { sport, scheme } = useFrame()
  return (
    <UnderstandingNumbersScreen
      sport={sport}
      scheme={scheme}
      oneRepMax={oneRepMax}
      onBack={() => {}}
    />
  )
}

function SettingsView() {
  const { sport, scheme } = useFrame()
  return <SettingsScreen sport={sport} scheme={scheme} onOpenRow={() => {}} onBack={() => {}} />
}

function ProfileWorstCaseView({ name, scale }: { name?: string; scale?: number }) {
  const { sport, scheme } = useFrame()
  const screen = (
    <ProfileScreen
      sport={sport}
      scheme={scheme}
      profile={{ ...HOSTILE_PROFILE, name: name ?? HOSTILE_PROFILE.name }}
      maxes={HOSTILE_MAXES}
      onEditMax={() => {}}
      onOpenTrainingScience={() => {}}
      onOpenFeedback={() => {}}
      onOpenSettings={() => {}}
      onSignOut={() => {}}
    />
  )
  return scale ? <TextScalePreview scale={scale}>{screen}</TextScalePreview> : screen
}

/** The everyday Profile at the largest text size. */
function ProfileLargeTextView() {
  return (
    <TextScalePreview scale={LARGEST_TEXT}>
      <ProfileView />
    </TextScalePreview>
  )
}

function SettingsWorstCaseView({ scale }: { scale?: number }) {
  const { sport, scheme } = useFrame()
  const screen = (
    <SettingsScreen
      sport={sport}
      scheme={scheme}
      connectorAddress={HOSTILE_ADDRESS}
      promptStatus=""
      replay={{ on: true, onToggle: () => {} }}
      privacyError="Couldn't save your privacy choice. Check your connection and try again."
      onOpenRow={() => {}}
      onBack={() => {}}
    />
  )
  return scale ? <TextScalePreview scale={scale}>{screen}</TextScalePreview> : screen
}

function SettingsLargeTextView() {
  return (
    <TextScalePreview scale={LARGEST_TEXT}>
      <SettingsView />
    </TextScalePreview>
  )
}

/** App settings with the Health & Fitness Disclaimer sheet open, at the largest text size. */
function DisclaimerLargeTextView() {
  const { sport, scheme } = useFrame()
  const [open, setOpen] = useState(true)
  return (
    <TextScalePreview scale={LARGEST_TEXT}>
      <SettingsScreen
        sport={sport}
        scheme={scheme}
        onOpenRow={() => setOpen(true)}
        onBack={() => {}}
        overlay={
          <HealthDisclaimerSheet open={open} onOpenChange={setOpen} sport={sport} scheme={scheme} />
        }
      />
    </TextScalePreview>
  )
}

function LargeText({ children }: { children: React.ReactNode }) {
  return <TextScalePreview scale={LARGEST_TEXT}>{children}</TextScalePreview>
}

// ---- Meta --------------------------------------------------------------------

const meta = {
  title: 'Page 03 · Record/History, Reassessment, Profile & Settings',
  component: HistoryEmptyView,
  parameters: figmaDesign('72:7268'),
} satisfies Meta<typeof HistoryEmptyView>

export default meta

type Story = StoryObj<typeof meta>

export const HistoryEmpty: Story = {
  parameters: figmaDesign('46:1686'),
  render: () => <HistoryEmptyView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertNoForbiddenCopy(canvasElement)

    assertGround(canvas.getByTestId('history-empty'), theme.boardSurface.hex)
    // A tab's own screen has no title: the selected History tab names it (RecordShell).
    expect(canvas.queryByTestId('history-empty-title')).toBeNull()
    expect(canvas.queryByText('Your completed training sessions')).toBeNull()
    await expect(canvas.getByText('No workouts logged yet')).toBeVisible()
    await expect(
      canvas.getByText('Finish today’s session to strike your first mark on the board.')
    ).toBeVisible()

    // The play already drawn: one board, no calendar.
    await expect(canvas.getByTestId('history-empty-board')).toBeVisible()
    expect(canvasElement.querySelectorAll('[data-testid="sport-board-svg"]')).toHaveLength(1)
    expect(canvasElement.textContent ?? '').not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/)

    assertNeutralPrimaryCta(canvas.getByTestId('history-empty-start'), sport, scheme)
    await expect(canvas.getByTestId('history-empty-start')).toHaveTextContent(
      'Go to today’s workout'
    )
    assertAtMostOneFilledButton(canvasElement, sport, scheme)
    await expect(canvas.getByRole('tab', { name: 'History' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  },
}

export const History: Story = {
  parameters: figmaDesign('46:3024'),
  render: () => <HistoryView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertNoForbiddenCopy(canvasElement)
    assertNoPlay(canvasElement)
    assertGround(canvas.getByTestId('history'), theme.instrumentBackground.hex)

    await expect(canvas.getByTestId('history-session-s6-name')).toHaveTextContent(
      'Lower Body Foundation'
    )
    await expect(canvas.getByTestId('history-session-s6-meta')).toHaveTextContent(
      'Wed, Nov 25 · 45 min · Build'
    )
    const done = canvas.getByTestId('history-session-s6-status')
    await expect(done).toHaveTextContent('Done')
    // Done is the word in the words colour, not a green chip.
    const words = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
    expect(window.getComputedStyle(done).color).toBe(hexToRgbString(words))
    expect(window.getComputedStyle(done).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    // A finished row opens its review
    await expect(
      canvas.getByRole('button', { name: 'Lower Body Foundation, Wed, Nov 25. Open review.' })
    ).toBeVisible()

    assertAtMostOneFilledButton(canvasElement, sport, scheme)
    await expect(canvas.getByRole('tab', { name: 'History' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  },
}

export const HistoryEdgeCases: Story = {
  name: 'History · edge cases',
  render: () => <HistoryEdgeCasesView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertNoForbiddenCopy(canvasElement)
    assertNoPlay(canvasElement)
    await expect(canvas.getByTestId('history-supporting')).toHaveTextContent(
      '15 workouts done · 2 weeks on plan'
    )
    await expect(canvas.getByTestId('history-session-e2-meta')).toHaveTextContent(
      'Tue, Nov 24 · Train'
    )
    await expect(canvas.getByTestId('history-session-e1-status')).toHaveTextContent('Not finished')
    // A row not finished opens its workout
    await expect(
      canvas.getByRole('button', {
        name: 'Power & Conditioning, Mon, Nov 23. Not finished. Open workout.',
      })
    ).toBeVisible()
    await expect(canvas.getByText('Week of Nov 8')).toBeVisible()
    assertAtMostOneFilledButton(canvasElement, sport, scheme)
  },
}

export const RecordLoading: Story = {
  name: 'Record loading',
  render: () => <RecordLoadingView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertGround(
      canvas.getByTestId('record-loading'),
      sportTheme(sport, scheme).instrumentBackground.hex
    )
    await expect(canvas.getByText('Loading...')).toBeVisible()
  },
}

export const CheckIn: Story = {
  parameters: figmaDesign('46:3119'),
  render: () => <CheckInView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertNoForbiddenCopy(canvasElement)
    assertNoPlay(canvasElement)
    assertGround(canvas.getByTestId('check-in'), theme.instrumentBackground.hex)

    for (const label of [
      'Too easy',
      'Just right',
      'Challenging',
      'Too hard',
      'Low',
      'Moderate',
      'High',
    ]) {
      await expect(canvas.getByRole('radio', { name: label })).toBeVisible()
    }
    const justRight = canvas.getByTestId('check-in-effort-just-right')
    const moderate = canvas.getByTestId('check-in-energy-moderate')
    await expect(justRight).toHaveAttribute('aria-checked', 'true')
    await expect(moderate).toHaveAttribute('aria-checked', 'true')

    // Selected = marker stroke on a transparent face, never a second filled button.
    const marker = hexToRgbString(theme.marker.hex)
    expect(window.getComputedStyle(justRight).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(window.getComputedStyle(justRight).borderTopColor).toBe(marker)
    expect(window.getComputedStyle(moderate).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(window.getComputedStyle(moderate).borderTopColor).toBe(marker)

    // Choose, then restore the sample selection for the screenshot.
    const high = canvas.getByTestId('check-in-energy-high')
    await userEvent.click(high)
    await waitFor(() => expect(high).toHaveAttribute('aria-checked', 'true'))
    await expect(moderate).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(moderate)
    await waitFor(() => expect(moderate).toHaveAttribute('aria-checked', 'true'))
    blurActive(canvasElement.ownerDocument)

    const cta = canvas.getByTestId('check-in-continue')
    await expect(cta).toHaveTextContent('Continue')
    assertNeutralPrimaryCta(cta, sport, scheme)
    assertAtMostOneFilledButton(canvasElement, sport, scheme)
  },
}

export const ReassessmentMaxes: Story = {
  parameters: figmaDesign('46:3189'),
  render: () => <ReassessmentMaxesView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertNoForbiddenCopy(canvasElement)
    assertNoPlay(canvasElement)
    assertGround(canvas.getByTestId('reassessment-maxes'), theme.instrumentBackground.hex)

    await expect(canvas.getByTestId('reassessment-maxes-back_squat-name')).toHaveTextContent(
      'Back squat'
    )
    const squat = canvas.getByTestId('reassessment-maxes-back_squat-input') as HTMLInputElement
    expect(squat.value).toBe('135')
    await expect(canvas.getByTestId('reassessment-maxes-back_squat-current')).toHaveTextContent(
      'Current 135 lb · 1RM'
    )
    expect(window.getComputedStyle(squat).fontVariantNumeric).toContain('tabular-nums')

    // A decimal stays a decimal. An empty field stays empty, and Continue stays off.
    const cta = canvas.getByTestId('reassessment-maxes-continue')
    await userEvent.clear(squat)
    await waitFor(() => expect(squat.value).toBe(''))
    await expect(cta).toBeDisabled()
    await userEvent.type(squat, '82.5')
    await waitFor(() => expect(squat.value).toBe('82.5'))
    await expect(cta).toBeEnabled()
    await userEvent.clear(squat)
    await userEvent.type(squat, '135')
    await waitFor(() => expect(squat.value).toBe('135'))
    squat.blur()

    assertNeutralPrimaryCta(cta, sport, scheme)
    const skip = canvas.getByTestId('reassessment-maxes-skip')
    await expect(skip).toHaveTextContent('Skip, keep current maxes')
    expect(window.getComputedStyle(skip).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    assertAtMostOneFilledButton(canvasElement, sport, scheme)
  },
}

export const Reassessment: Story = {
  parameters: figmaDesign('46:3252'),
  render: () => <ReassessmentView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertNoForbiddenCopy(canvasElement)
    assertGround(canvas.getByTestId('reassessment'), theme.instrumentBackground.hex)

    await expect(canvas.getByTestId('reassessment-title')).toHaveTextContent('Build complete')
    await expect(canvas.getByText('You finished Build')).toBeVisible()
    await expect(canvas.getByTestId('reassessment-count')).toHaveTextContent('10 of 10')
    await expect(canvas.getByTestId('reassessment-summary')).toHaveTextContent(
      'You trained every planned session in this phase.'
    )
    expect(
      window.getComputedStyle(canvas.getByTestId('reassessment-count')).fontVariantNumeric
    ).toContain('tabular-nums')

    // The finished play stays still until Confirm, which draws the next leg.
    const board = canvas.getByTestId('reassessment-board')
    await expect(board).toBeVisible()
    expect(canvasElement.querySelectorAll('[data-testid="sport-board-svg"]')).toHaveLength(1)
    await expect(board).not.toHaveAccessibleName(/moved to/)

    // No Repeat: the check-in always moves on (owner, 2026-12-02)
    expect(canvas.queryByText(/Repeat/)).toBeNull()
    await expect(canvas.getByTestId('reassessment-next')).toHaveTextContent('Move on to Train')

    const cta = canvas.getByTestId('reassessment-confirm')
    await expect(cta).toHaveTextContent('Confirm & start Train')
    assertNeutralPrimaryCta(cta, sport, scheme)
    assertAtMostOneFilledButton(canvasElement, sport, scheme)
    await userEvent.click(cta)
    await waitFor(() => expect(board).toHaveAccessibleName(/moved to Train/))
    // Saved: the one button now leaves for Today.
    await expect(canvas.getByTestId('reassessment-done')).toHaveTextContent('Go to Today')
    expect(canvas.queryByTestId('reassessment-confirm')).toBeNull()
    blurActive(canvasElement.ownerDocument)
  },
}

export const Profile: Story = {
  parameters: figmaDesign('46:3387'),
  render: () => <ProfileView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertNoForbiddenCopy(canvasElement)
    assertNoPlay(canvasElement)
    assertGround(canvas.getByTestId('profile'), theme.instrumentBackground.hex)

    await expect(canvas.getByTestId('profile-title')).toHaveTextContent('Jordan Lee')
    await expect(canvas.getByTestId('profile-supporting')).toHaveTextContent(
      `Novice · ${SPORT_DISPLAY_NAMES[sport]}`
    )
    await expect(canvas.getByTestId('profile-phase')).toHaveTextContent('Build')
    await expect(canvas.getByTestId('profile-week')).toHaveTextContent('Week 4')
    await expect(canvas.getByTestId('profile-category-value')).toHaveTextContent('Power')
    await expect(canvas.getByTestId('profile-training-days-value')).toHaveTextContent('3 a week')
    await expect(canvas.getByTestId('profile-experience-value')).toHaveTextContent('1–2 years')
    await expect(canvas.getByTestId('profile-max-back_squat-label')).toHaveTextContent('Back squat')
    await expect(canvas.getByTestId('profile-max-back_squat-value')).toHaveTextContent('135')
    for (const label of [
      'Training Science',
      'Understand your program',
      'Rate AsraFit',
      'Report a bug',
      'Request a feature',
      'App settings',
    ]) {
      await expect(canvas.getByText(label)).toBeVisible()
    }

    // Sign out is a text action: no fill, no stroke.
    const signOut = canvas.getByTestId('profile-sign-out')
    await expect(signOut).toHaveTextContent('Sign out')
    expect(window.getComputedStyle(signOut).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(window.getComputedStyle(signOut).borderTopWidth).toBe('0px')

    assertAtMostOneFilledButton(canvasElement, sport, scheme)
    await expect(canvas.getByRole('tab', { name: 'Profile' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  },
}

export const ProfileNewAthlete: Story = {
  name: 'Profile · new athlete',
  render: () => <ProfileNewAthleteView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertNoForbiddenCopy(canvasElement)
    assertNoPlay(canvasElement)
    await expect(canvas.getByTestId('profile-title')).toHaveTextContent(
      'Alexandra Montgomery-Okonkwo'
    )
    await expect(canvas.getByTestId('profile-max-back_squat-value')).toHaveTextContent('Add max')
    expect(canvas.queryByTestId('profile-phase-line')).toBeNull()
    // No feedback or settings logic on this branch, so those groups are off.
    expect(canvas.queryByText('Rate AsraFit')).toBeNull()
    expect(canvas.queryByText('App settings')).toBeNull()
    assertAtMostOneFilledButton(canvasElement, sport, scheme)
  },
}

export const MaxSheetOpen: Story = {
  name: 'Max sheet',
  parameters: figmaDesign('46:3506'),
  render: () => <ProfileView initialSheetOpen />,
  play: async ({ canvasElement, globals }) => {
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    const page = within(canvasElement.ownerDocument.body)

    await waitFor(
      () => expect(page.getByRole('dialog', { name: 'Back squat 1RM' })).toBeVisible(),
      {
        timeout: 3000,
      }
    )
    const dialog = page.getByRole('dialog', { name: 'Back squat 1RM' })
    assertNoForbiddenCopy(canvasElement.ownerDocument.body)
    // No court in the sheet or on Profile behind it.
    assertNoPlay(canvasElement.ownerDocument.body)
    assertGround(page.getByTestId('max-sheet-frame'), theme.instrumentBackground.hex)

    const value = page.getByTestId('max-sheet-value')
    expect(value.closest('[data-ph-no-capture]')).toBe(page.getByTestId('max-sheet-frame'))
    await expect(value).toHaveTextContent('135')
    expect(window.getComputedStyle(value).fontVariantNumeric).toContain('tabular-nums')

    await userEvent.click(page.getByTestId('max-sheet-increase'))
    await waitFor(() => expect(value).toHaveTextContent('140'))
    await userEvent.click(page.getByTestId('max-sheet-decrease'))
    await waitFor(() => expect(value).toHaveTextContent('135'))
    blurActive(canvasElement.ownerDocument)

    for (const id of ['max-sheet-increase', 'max-sheet-decrease']) {
      expect(window.getComputedStyle(page.getByTestId(id)).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    }
    const save = page.getByTestId('max-sheet-save')
    await expect(save).toHaveTextContent('Save max')
    assertNeutralPrimaryCta(save, sport, scheme)
    assertAtMostOneFilledButton(dialog, sport, scheme)
  },
}

function feedbackSheetStory(
  initial: ProfileFeedback,
  name: string,
  dialogName: string,
  frameTestID: string,
  submitTestID: string
): Story {
  return {
    name,
    render: () => <ProfileFeedbackView initial={initial} />,
    play: async ({ canvasElement, globals }) => {
      const { sport, scheme } = resolveGlobals(globals)
      const theme = sportTheme(sport, scheme)
      const page = within(canvasElement.ownerDocument.body)

      await waitFor(() => expect(page.getByRole('dialog', { name: dialogName })).toBeVisible(), {
        timeout: 3000,
      })
      const dialog = page.getByRole('dialog', { name: dialogName })
      assertNoForbiddenCopy(canvasElement.ownerDocument.body)
      assertNoPlay(canvasElement.ownerDocument.body)
      assertGround(page.getByTestId(frameTestID), theme.instrumentBackground.hex)
      // Close is text in the words; the send button is the one filled button
      expect(
        window.getComputedStyle(page.getByRole('button', { name: 'Close' })).backgroundColor
      ).toBe('rgba(0, 0, 0, 0)')
      assertNeutralPrimaryCta(page.getByTestId(submitTestID), sport, scheme)
      assertAtMostOneFilledButton(dialog, sport, scheme)
      expect(dialog.innerHTML).not.toMatch(/F59E0B|245, 158, 11/i)
    },
  }
}

export const FeedbackRateSheet = feedbackSheetStory(
  'rate',
  'Feedback: Rate AsraFit sheet',
  'Rate AsraFit',
  'rating-feedback-sheet-sheet-frame',
  'rating-submit-button'
)
export const FeedbackBugSheet = feedbackSheetStory(
  'bug',
  'Feedback: Report a bug sheet',
  'Report a bug',
  'bug-report-sheet-sheet-frame',
  'bug-submit-button'
)
export const FeedbackFeatureSheet = feedbackSheetStory(
  'feature',
  'Feedback: Request a feature sheet',
  'Request a feature',
  'feature-request-sheet-sheet-frame',
  'feature-submit-button'
)

export const TrainingScience: Story = {
  parameters: figmaDesign('46:3631'),
  render: () => <TrainingScienceView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertNoForbiddenCopy(canvasElement)
    assertNoPlay(canvasElement)
    assertGround(canvas.getByTestId('training-science'), theme.instrumentBackground.hex)

    await expect(canvas.getByTestId('training-science-title')).toHaveTextContent('Training Science')
    for (const phase of ['build', 'train', 'sharpen'] as const) {
      const card = canvas.getByTestId(`training-science-phase-${phase}`)
      // A phase has no fill: the card ground is the instrument ground.
      expect(window.getComputedStyle(card).backgroundColor).toBe(
        hexToRgbString(theme.instrumentBackground.hex)
      )
    }
    await expect(canvas.getByTestId('training-science-phase-build-title')).toHaveTextContent(
      'Build'
    )
    await expect(canvas.getByTestId('training-science-phase-train-title')).toHaveTextContent(
      'Train'
    )
    await expect(canvas.getByTestId('training-science-phase-sharpen-title')).toHaveTextContent(
      'Sharpen'
    )
    await expect(canvas.getByText('60–75%')).toBeVisible()
    const row = canvas.getByTestId('training-science-numbers-row')
    await expect(row).toHaveTextContent('Understanding your numbers')
    expect(canvas.queryByText('What is 1RM?')).toBeNull()
    await userEvent.click(row)
    await expect(canvas.getByText('What is 1RM?')).toBeVisible()
    await expect(
      canvas.getByTestId('training-science-numbers-body-prescription')
    ).toHaveTextContent('4 × 8 @ 135 lb')
    await userEvent.click(row)
    await waitFor(() => expect(canvas.queryByText('What is 1RM?')).toBeNull())
    // Opening the section scrolls it into view. The shot is the resting page.
    canvas.getByTestId('training-science-scroll').scrollTop = 0
    blurActive(canvasElement.ownerDocument)
    assertAtMostOneFilledButton(canvasElement, sport, scheme)
  },
}

export const UnderstandingYourNumbers: Story = {
  parameters: figmaDesign('46:3686'),
  render: () => <UnderstandingNumbersView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertNoForbiddenCopy(canvasElement)
    assertNoPlay(canvasElement)
    assertGround(canvas.getByTestId('understanding-numbers'), theme.instrumentBackground.hex)

    await expect(canvas.getByTestId('understanding-numbers-title')).toHaveTextContent(
      'Understanding your numbers'
    )
    await expect(
      canvas.getByText('The most weight you can lift once, with good form.')
    ).toBeVisible()
    await expect(canvas.getByTestId('understanding-numbers-worked')).toHaveTextContent(
      'Your back squat 1RM is 135 lb. A Build set at 75% of it is 100 lb, rounded down to the nearest 5 lb.'
    )
    await expect(canvas.getByTestId('understanding-numbers-prescription')).toHaveTextContent(
      '4 × 8 @ 100 lb'
    )
    // No promise about injury or a roster spot.
    expect(canvasElement.textContent ?? '').not.toMatch(/injur|roster|guarantee/i)
    assertAtMostOneFilledButton(canvasElement, sport, scheme)
  },
}

export const UnderstandingYourNumbersNoMax: Story = {
  name: 'Understanding your numbers · no max yet',
  render: () => <UnderstandingNumbersView oneRepMax={null} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)
    await expect(canvas.getByTestId('understanding-numbers-worked')).toHaveTextContent(
      'Say your back squat 1RM is 135 lb. A Build set at 75% of it is 100 lb, rounded down to the nearest 5 lb.'
    )
  },
}

export const Settings: Story = {
  parameters: figmaDesign('46:3742'),
  render: () => <SettingsView />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertNoForbiddenCopy(canvasElement)
    assertNoPlay(canvasElement)
    assertGround(canvas.getByTestId('settings'), theme.instrumentBackground.hex)

    for (const label of ['Privacy', 'Connect your AI assistant', 'Support & legal', 'Account']) {
      await expect(canvas.getByText(label)).toBeVisible()
    }
    await expect(canvas.getByTestId('settings-address')).toHaveTextContent(
      'https://example.convex.site/mcp'
    )
    // Analytics is a real switch named by its row label, with no On/Off text
    const analytics = canvas.getByRole('switch', { name: 'Share anonymous usage analytics' })
    await expect(analytics).toHaveAttribute('aria-checked', 'true')
    expect(canvas.queryByTestId('settings-analytics-value')).toBeNull()
    await expect(canvas.getByTestId('settings-copy-prompt')).toHaveTextContent('Copy setup prompt')
    // One copy action: the address has none of its own, and says how to copy it by hand
    expect(canvas.queryByTestId('settings-copy')).toBeNull()
    await expect(canvas.getByTestId('settings-address-hint')).toHaveTextContent(
      'Select the address to copy it.'
    )
    expect(canvasElement.textContent ?? '').not.toMatch(/claude\.ai|Claude desktop/)
    // Row labels sit flush left inside role="button" rows (RNW centres text there by default).
    expect(window.getComputedStyle(canvas.getByTestId('settings-privacy-label')).textAlign).toBe(
      'left'
    )
    expect(canvasElement.textContent ?? '').not.toMatch(/upgrade|% off|free trial/i)

    const del = canvas.getByTestId('settings-delete-account')
    await expect(del).toHaveTextContent('Delete account')
    expect(window.getComputedStyle(del).backgroundColor).not.toBe(hexToRgbString(theme.button.hex))
    // Settings carries no filled button at all.
    assertAtMostOneFilledButton(canvasElement, sport, scheme)
    expect(
      Array.from(canvasElement.querySelectorAll<HTMLElement>('[role="button"]')).filter(
        (el) => window.getComputedStyle(el).backgroundColor === hexToRgbString(theme.button.hex)
      )
    ).toHaveLength(0)
  },
}

// ---- Worst cases: hostile content and the largest text size ------------------
// Storybook can't set the phone's text size, so these draw the system type at
// the capped size (TextScalePreview). Nothing may break mid-word or run off the screen.

export const ProfileWorstCase: Story = {
  name: 'Profile · worst case',
  render: () => <ProfileWorstCaseView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertNoForbiddenCopy(canvasElement)
    await expect(canvas.getByTestId('profile-title')).toHaveTextContent(HOSTILE_PROFILE.name)
    await expect(canvas.getByTestId('profile-supporting')).toHaveTextContent(
      'Intermediate · Track and Field (Sprints, Hurdles and Jumps)'
    )
    await expect(canvas.getByTestId('profile-category-value')).toHaveTextContent(
      'Explosive power, speed and change of direction'
    )
    await expect(canvas.getByTestId('profile-max-back_squat-value')).toHaveTextContent('1995')
    // At the default size a four-digit max and its unit still fit a third of the card
    await expect(canvas.getByTestId('profile-maxes-tiles')).toBeVisible()
    assertNothingOverflows(canvas.getByTestId('profile'))
  },
}

export const ProfileWorstCaseLargeText: Story = {
  name: 'Profile · worst case, largest text',
  render: () => <ProfileWorstCaseView scale={LARGEST_TEXT} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('profile-maxes-rows')).toBeVisible()
    // The title is drawn at the Display cap, not the phone's 3.1
    const title = canvas.getByTestId('profile-title')
    expect(Number.parseFloat(window.getComputedStyle(title).fontSize)).toBeCloseTo(
      28 * MAX_FONT_SCALE.display
    )
    assertNothingOverflows(canvas.getByTestId('profile'))
  },
}

export const ProfileUnbrokenNameLargeText: Story = {
  name: 'Profile · unbroken name, largest text',
  render: () => <ProfileWorstCaseView name={UNBROKEN_NAME} scale={LARGEST_TEXT} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('profile-title')).toHaveTextContent(UNBROKEN_NAME)
    assertNothingOverflows(canvas.getByTestId('profile'))
  },
}

export const ProfileLargeText: Story = {
  name: 'Profile · largest text',
  render: () => <ProfileLargeTextView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('profile-maxes-rows')).toBeVisible()
    await expect(canvas.getByTestId('profile-max-back_squat-value')).toHaveTextContent('135')
    for (const tab of ['Today', 'Program', 'History', 'Profile']) {
      await expect(canvas.getByRole('tab', { name: tab })).toBeVisible()
    }
    assertNothingOverflows(canvas.getByTestId('profile'))
  },
}

export const ProfileNewAthleteLargeText: Story = {
  name: 'Profile · new athlete, largest text',
  render: () => (
    <LargeText>
      <ProfileNewAthleteView />
    </LargeText>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('profile-max-back_squat-value')).toHaveTextContent('Add max')
    assertNothingOverflows(canvas.getByTestId('profile'))
  },
}

export const MaxSheetLargeText: Story = {
  name: 'Max sheet · largest text',
  render: () => (
    <LargeText>
      <ProfileView initialSheetOpen />
    </LargeText>
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(
      () => expect(page.getByRole('dialog', { name: 'Back squat 1RM' })).toBeVisible(),
      {
        timeout: 3000,
      }
    )
    assertNothingOverflows(page.getByTestId('max-sheet-frame'))
  },
}

export const SettingsWorstCase: Story = {
  name: 'Settings · worst case',
  render: () => <SettingsWorstCaseView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('settings-address')).toHaveTextContent(HOSTILE_ADDRESS)
    await expect(canvas.getByTestId('settings-privacy-error')).toBeVisible()
    await expect(
      canvas.getByRole('switch', { name: 'Help test with masked screen replays' })
    ).toBeVisible()
    assertNothingOverflows(canvas.getByTestId('settings'))
    // The shot is the connector card: the address with no break opportunity wraps inside it
    showConnector(canvasElement)
  },
}

export const SettingsWorstCaseLargeText: Story = {
  name: 'Settings · worst case, largest text',
  render: () => <SettingsWorstCaseView scale={LARGEST_TEXT} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const title = canvas.getByTestId('settings-title')
    expect(Number.parseFloat(window.getComputedStyle(title).fontSize)).toBeCloseTo(
      28 * MAX_FONT_SCALE.display
    )
    // The switch and the row icon stay in view beside a tall row
    for (const id of ['settings-analytics-switch', 'settings-analytics-icon']) {
      const box = canvas.getByTestId(id).getBoundingClientRect()
      expect(box.width).toBeGreaterThan(0)
      expect(box.right).toBeLessThanOrEqual(
        canvas.getByTestId('settings').getBoundingClientRect().right
      )
    }
    assertNothingOverflows(canvas.getByTestId('settings'))
    showConnector(canvasElement)
  },
}

export const SettingsLargeText: Story = {
  name: 'Settings · largest text',
  render: () => <SettingsLargeTextView />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('settings-copy-prompt')).toHaveTextContent('Copy setup prompt')
    expect(canvas.queryByTestId('settings-copy')).toBeNull()
    assertNothingOverflows(canvas.getByTestId('settings'))
    showConnector(canvasElement)
  },
}

export const DisclaimerSheetLargeText: Story = {
  name: 'Health disclaimer sheet · largest text',
  render: () => <DisclaimerLargeTextView />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(
      () => expect(page.getByTestId('health-disclaimer-sheet-sheet-frame')).toBeVisible(),
      {
        timeout: 3000,
      }
    )
    assertNothingOverflows(page.getByTestId('health-disclaimer-sheet-sheet-frame'))
  },
}

function feedbackLargeTextStory(
  initial: ProfileFeedback,
  name: string,
  frameTestID: string
): Story {
  return {
    name,
    render: () => (
      <LargeText>
        <ProfileFeedbackView initial={initial} />
      </LargeText>
    ),
    play: async ({ canvasElement }) => {
      const page = within(canvasElement.ownerDocument.body)
      await waitFor(() => expect(page.getByTestId(frameTestID)).toBeVisible(), { timeout: 3000 })
      assertNothingOverflows(page.getByTestId(frameTestID))
    },
  }
}

export const FeedbackRateSheetLargeText = feedbackLargeTextStory(
  'rate',
  'Feedback: Rate AsraFit sheet · largest text',
  'rating-feedback-sheet-sheet-frame'
)
export const FeedbackBugSheetLargeText = feedbackLargeTextStory(
  'bug',
  'Feedback: Report a bug sheet · largest text',
  'bug-report-sheet-sheet-frame'
)
export const FeedbackFeatureSheetLargeText = feedbackLargeTextStory(
  'feature',
  'Feedback: Request a feature sheet · largest text',
  'feature-request-sheet-sheet-frame'
)
