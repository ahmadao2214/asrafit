import React, { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import {
  ExecutePauseScreen,
  ExecuteQueueScreen,
  ExecuteScreen,
  ExerciseDetailScreen,
  FinishStripScreen,
  ProgramMonthScreen,
  ProgramScreen,
  ProgramWeekScheduleScreen,
  SetEditScreen,
  TodayPausedScreen,
  TodayScreen,
  WarmupScreen,
  WorkoutDetailScreen,
  WorkoutReviewScreen,
} from '../../components/screens/training'
import {
  phaseMarker,
  resolveSportSlug,
  sportTheme,
  type Scheme,
  type SportSlug,
} from '../../lib/sportTokens'
import type { FinishData } from '../../lib/workoutScreens'
import { figmaDesign } from './frame/design'
import * as workout from './fixtures/workout'
import { useFrame } from './frame/StoryFrame'
import {
  MONTH,
  MONTH_MOVING,
  MONTH_MOVING_NO_FREE_DAY,
  PROGRAM,
  PROGRAM_FIRST_WEEK,
  PROGRAM_LOCKED_WEEK,
  PROGRAM_LONGEST_NAMES,
  TODAY,
  TODAY_CHECK_IN,
  TODAY_DONE,
  TODAY_LIVE,
  TODAY_LONGEST_NAME,
  TODAY_NO_PROGRAM,
  TODAY_PAUSED,
  TODAY_PAUSED_AT_START,
  TODAY_REAL_NAME,
  TODAY_REST_DAY,
  TODAY_WARMUP_SHEET,
  TODAY_WITH_WARMUP,
  WEEK_SCHEDULE,
  WEEK_SCHEDULE_EMPTY,
  WEEK_SCHEDULE_HELD_MOVE,
  WEEK_SCHEDULE_HELD_SWAP,
  WEEK_SCHEDULE_IN_PROGRESS,
  WEEK_SCHEDULE_MOVING,
  WEEK_SCHEDULE_REFUSED,
  weekAfterMove,
} from './fixtures/todayProgram'
import type {
  MonthScheduleData,
  ProgramData,
  TodayData,
  TodayPausedData,
  WeekScheduleData,
} from '../../lib/trainingScreens'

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

function resolveGlobals(globals: Record<string, unknown>): { sport: SportSlug; scheme: Scheme } {
  const sport = resolveSportSlug(typeof globals.sport === 'string' ? globals.sport : 'basketball')
  const scheme: Scheme = globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
  return { sport, scheme }
}

/** Every listed string is on screen. */
function assertCopy(root: HTMLElement, copy: readonly string[]) {
  const text = root.textContent ?? ''
  const missing = copy.filter((line) => !text.includes(line))
  expect(missing).toEqual([])
}

/** Today's scoreboard rises in under 600 ms: wait for it, so checks and screenshots see the resting state. */
async function settled() {
  await new Promise((resolve) => setTimeout(resolve, 700))
}

/** An instrument screen draws no board. */
function assertNoBoard(root: HTMLElement) {
  expect(root.querySelector('[data-testid$="-board"]')).toBeNull()
  expect(root.querySelector('[data-testid$="-strip"]')).toBeNull()
}

/** The screen's ground is the given colour. */
function assertGround(el: HTMLElement, hex: string) {
  expect(window.getComputedStyle(el).backgroundColor).toBe(hexToRgbString(hex))
}

const FIVE_LIFTS = ['Back Squat', 'Trap Bar Deadlift', 'Walking Lunge', 'Plank'] as const

function TodayStory({ data = TODAY }: { data?: TodayData }) {
  const { sport, scheme } = useFrame()
  return <TodayScreen sport={sport} scheme={scheme} onOpenWorkout={() => {}} {...data} />
}
/** Today with the warm-up row; the row opens the warm-up sheet over Today. */
function TodayWarmupStory() {
  const { sport, scheme } = useFrame()
  const [open, setOpen] = useState(false)
  return (
    <TodayScreen
      sport={sport}
      scheme={scheme}
      {...TODAY_WITH_WARMUP}
      onOpenWarmup={() => setOpen(true)}
      warmupSheet={{ open, data: TODAY_WARMUP_SHEET, onClose: () => setOpen(false) }}
    />
  )
}
function TodayPausedStory({
  data = TODAY_PAUSED,
  confirmingDiscard = false,
}: {
  data?: TodayPausedData
  confirmingDiscard?: boolean
}) {
  const { sport, scheme } = useFrame()
  return (
    <TodayPausedScreen
      sport={sport}
      scheme={scheme}
      {...data}
      confirmingDiscard={confirmingDiscard}
    />
  )
}
function ProgramStory({ data = PROGRAM, week }: { data?: ProgramData; week?: number }) {
  const { sport, scheme } = useFrame()
  // The slider's week is kept here, as the route keeps it.
  const [shown, setShown] = useState(week ?? data.season.currentWeek)
  return (
    <ProgramScreen sport={sport} scheme={scheme} {...data} week={shown} onShowWeek={setShown} />
  )
}

/** The season slider: role slider (react-native-web's adjustable), its spoken value in aria-valuetext. */
function seasonSlider(canvasElement: HTMLElement): HTMLElement {
  return within(canvasElement).getByRole('slider', { name: 'Season' })
}
/** The week schedule, live: drag a workout or tap Move, and it moves or swaps here. */
function WeekScheduleStory({
  data = WEEK_SCHEDULE,
  heldDrag,
}: {
  data?: WeekScheduleData
  heldDrag?: React.ComponentProps<typeof ProgramWeekScheduleScreen>['heldDrag']
}) {
  const { sport, scheme } = useFrame()
  const [week, setWeek] = useState<WeekScheduleData>(data)
  return (
    <ProgramWeekScheduleScreen
      sport={sport}
      scheme={scheme}
      {...week}
      heldDrag={heldDrag}
      onMoveWorkout={(day) =>
        setWeek((w) => ({ ...w, moving: true, movingKey: day.key, notice: null }))
      }
      onCancelMove={() => setWeek((w) => ({ ...w, moving: false, movingKey: null }))}
      onMoveTo={(source, target) => setWeek((w) => weekAfterMove(w, source, target))}
      onNotice={(notice) => setWeek((w) => ({ ...w, notice }))}
    />
  )
}
function MonthStory({ data = MONTH }: { data?: MonthScheduleData }) {
  const { sport, scheme } = useFrame()
  return <ProgramMonthScreen sport={sport} scheme={scheme} {...data} />
}
function WorkoutDetailStory() {
  const { sport, scheme } = useFrame()
  return (
    <WorkoutDetailScreen sport={sport} scheme={scheme} data={workout.WORKOUT_DETAIL} reorderable />
  )
}
function WorkoutReviewStory() {
  const { sport, scheme } = useFrame()
  return (
    <WorkoutReviewScreen
      sport={sport}
      scheme={scheme}
      data={workout.WORKOUT_REVIEW}
      onReport={() => {}}
      onDoAgain={() => {}}
    />
  )
}
function ExerciseDetailStory() {
  const { sport, scheme } = useFrame()
  return <ExerciseDetailScreen sport={sport} scheme={scheme} data={workout.EXERCISE_DETAIL} />
}
/** The lift's cues, opened from the arrow on Execute: no prescription, demo and cues first. */
function ExerciseCuesFromExecuteStory() {
  const { sport, scheme } = useFrame()
  return (
    <ExerciseDetailScreen
      sport={sport}
      scheme={scheme}
      data={{ ...workout.EXERCISE_DETAIL, primaryLabel: null }}
      showPrescription={false}
      onBack={() => {}}
      testID="execute-exercise-info"
    />
  )
}
function ExecuteStory() {
  const { sport, scheme } = useFrame()
  return (
    <ExecuteScreen
      sport={sport}
      scheme={scheme}
      data={workout.EXECUTE}
      clock={workout.EXECUTE_CLOCK}
      onOpenQueue={() => {}}
      onOpenLiftInfo={() => {}}
      onEditSet={() => {}}
    />
  )
}
function ExecuteQueueStory() {
  const { sport, scheme } = useFrame()
  return (
    <ExecuteQueueScreen
      sport={sport}
      scheme={scheme}
      execute={workout.EXECUTE}
      data={workout.EXECUTE_QUEUE}
      reorderable
    />
  )
}
function ExecutePauseStory() {
  const { sport, scheme } = useFrame()
  return <ExecutePauseScreen sport={sport} scheme={scheme} execute={workout.EXECUTE} />
}
function SetEditStory() {
  const { sport, scheme } = useFrame()
  const [open, setOpen] = useState(true)
  return (
    <SetEditScreen
      sport={sport}
      scheme={scheme}
      execute={workout.EXECUTE}
      data={workout.SET_EDIT}
      open={open}
      onOpenChange={setOpen}
      onSave={() => {}}
      onSaveWithoutLogging={() => {}}
    />
  )
}
const WARMUP_STEPS = [
  { exerciseId: 'w1', name: 'Foam Roll Quads', sets: 1, reps: '45s', warmupPhase: 'foam_rolling' },
  {
    exerciseId: 'w2',
    name: 'Foam Roll Upper Back',
    sets: 1,
    reps: '45s',
    warmupPhase: 'foam_rolling',
  },
  {
    exerciseId: 'w3',
    name: 'World Greatest Stretch',
    sets: 1,
    reps: '5 each side',
    warmupPhase: 'mobility',
  },
  { exerciseId: 'w4', name: 'Hip Circles', sets: 1, reps: '8 each way', warmupPhase: 'mobility' },
  { exerciseId: 'w5', name: 'Dead Bug', sets: 2, reps: '6 each side', warmupPhase: 'core_dynamic' },
  { exerciseId: 'w6', name: 'A-Skip', sets: 2, reps: '10 yd', warmupPhase: 'walking_drills' },
].map((step, orderIndex) => ({ ...step, restSeconds: 0, section: 'warmup' as const, orderIndex }))

function WarmupStory() {
  const { sport, scheme } = useFrame()
  return (
    <WarmupScreen
      sport={sport}
      scheme={scheme}
      steps={WARMUP_STEPS}
      minutes={8}
      onBack={() => {}}
      onComplete={() => {}}
    />
  )
}
function FinishStripStory({ data = workout.FINISH }: { data?: FinishData }) {
  const { sport, scheme } = useFrame()
  return <FinishStripScreen sport={sport} scheme={scheme} data={data} />
}

const meta = {
  title: 'Page 02 · Core/Training Loop',
  component: TodayStory,
  parameters: figmaDesign('72:7264'),
} satisfies Meta<typeof TodayStory>

export default meta
type Story = StoryObj<typeof meta>

export const Today: Story = {
  parameters: figmaDesign('61:3267'),
  render: () => <TodayStory />,
  play: async ({ canvasElement, globals }) => {
    await settled()
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertCopy(canvasElement, [
      'Today',
      'Wednesday, Nov 25',
      'Week 4',
      'Lower Body Foundation',
      'Start Workout',
      'Upper Push/Pull',
    ])
    // No scorebug: the week sits on the date row, one heading; the card has no week line or bars.
    expect(canvas.queryByTestId('today-scorebug')).toBeNull()
    await expect(canvas.getByTestId('today-week')).toHaveTextContent('Week 4')
    await expect(canvas.getByRole('heading', { name: 'Wednesday, Nov 25, week 4' })).toBeTruthy()
    const date = canvas.getByTestId('today-date').getBoundingClientRect()
    const week = canvas.getByTestId('today-week').getBoundingClientRect()
    expect(Math.abs(date.top - week.top)).toBeLessThan(2)
    expect(week.left).toBeGreaterThan(date.right)
    expect(canvas.getByTestId('today-workout-card').textContent).not.toMatch(/Week \d/)
    // The phase lives on Program's slider.
    expect(canvasElement.textContent).not.toContain('Build 1/3')
    expect(canvasElement.textContent).not.toMatch(/\bPHASE\b/)
    await expect(canvas.getByTestId('today-minutes')).toHaveTextContent('45')
    await expect(canvas.getByTestId('today-exercises')).toHaveTextContent('5')
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
    assertGround(canvas.getByTestId('today'), theme.instrumentBackground.hex)
    assertNeutralPrimaryCta(canvas.getByTestId('today-primary'), sport, scheme)
    await expect(canvas.getByTestId('tab-today')).toHaveAttribute('aria-selected', 'true')
  },
}

export const TodayPaused: Story = {
  parameters: figmaDesign('45:1812'),
  render: () => <TodayPausedStory />,
  play: async ({ canvasElement, globals }) => {
    await settled()
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertCopy(canvasElement, [
      'Paused',
      'Lower Body Foundation',
      'Single-Leg Romanian Deadlift',
      'Resume Workout',
      'Discard workout',
    ])
    // The scoreboard: the clock still at 18:42, on the third of five lifts.
    await expect(canvas.getByTestId('today-paused-clock')).toHaveTextContent('18:42')
    await expect(canvas.getByLabelText('Clock, 18 minutes 42 seconds')).toBeTruthy()
    await expect(canvas.getByLabelText('Exercise 3 of 5')).toBeTruthy()
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
    assertNeutralPrimaryCta(canvas.getByTestId('today-paused-primary'), sport, scheme)
    // The second action is text: no fill, no stroke.
    const discard = canvas.getByTestId('today-paused-discard')
    expect(window.getComputedStyle(discard).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    expect(window.getComputedStyle(discard).borderTopWidth).toBe('0px')
    expect(canvas.getAllByRole('button', { name: /Resume Workout/ })).toHaveLength(1)
  },
}

export const Program: Story = {
  parameters: figmaDesign('45:1927'),
  render: () => <ProgramStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertCopy(canvasElement, [
      'Program',
      'WEEK',
      'This week · Nov 23 – Nov 29',
      'Modify your schedule',
      'Lower Body Foundation',
      '45 min · 5 exercises · Done',
      'Upper Push/Pull',
      '40 min · 5 exercises · Today',
      'Power & Conditioning',
      '35 min · 4 exercises',
      'BUILD',
      'TRAIN',
      'SHARPEN',
    ])
    // No court, no phase sheet, no list of later weeks, no way back from where it already is.
    expect(canvas.queryByTestId('program-board')).toBeNull()
    expect(canvas.queryByRole('button', { name: /Show phase/ })).toBeNull()
    expect(canvas.queryByText(/^Week 5$/)).toBeNull()
    expect(canvas.queryByText('Back to this week')).toBeNull()
    expect(canvasElement.textContent).not.toMatch(/season/i)
    // The scorebug reads the week alone; the phase is on the slider (BUILD, TRAIN, SHARPEN).
    expect(canvasElement.textContent).not.toContain('Build 1/3')
    expect(canvasElement.textContent).not.toMatch(/\bPHASE\b/)
    // The strip ends with no finish word.
    expect(canvasElement.textContent).not.toMatch(/first (game|meet)/i)
    assertNoForbiddenCopy(canvasElement)
    assertGround(canvas.getByTestId('program'), theme.boardSurface.hex)
    const buildInk = phaseMarker(sport, scheme, 'Build').hex
    await expect(canvas.getByTestId('program-scorebug-week-value')).toHaveTextContent('4')
    expect(window.getComputedStyle(canvas.getByTestId('program-scorebug-week-value')).color).toBe(
      hexToRgbString(buildInk)
    )

    const slider = seasonSlider(canvasElement)
    await expect(slider).toHaveAttribute('aria-valuetext', 'Week 4, Build, this week')
    expect(slider.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    // Centered caret over the tape, and the Today dot in Build's phase ink.
    expect(canvas.getByTestId('program-season-thumb')).toBeTruthy()
    expect(window.getComputedStyle(canvas.getByTestId('program-season-here')).backgroundColor).toBe(
      hexToRgbString(buildInk)
    )
    // Board screen: the one action is text; no filled button.
    expect(canvas.queryByTestId('program-primary')).toBeNull()
    await expect(canvas.getByTestId('tab-program')).toHaveAttribute('aria-selected', 'true')
  },
}

/**
 * Scrubbed to a Sharpen week before the Train check-in: the lock (a button
 * whose tip says when and why), one line, muted rows, and the way home at the
 * end of the title row.
 */
export const ProgramLockedWeek: Story = {
  render: () => <ProgramStory week={PROGRAM_LOCKED_WEEK} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, [
      'Dec 28 – Jan 3',
      'Modify your schedule',
      'Unlocks after your Train check-in.',
      'Back to this week',
      'Lower Body Foundation',
    ])
    expect(canvasElement.textContent).not.toContain('This week ·')
    await expect(seasonSlider(canvasElement)).toHaveAttribute(
      'aria-valuetext',
      'Week 9, Sharpen, locked'
    )
    await expect(
      canvas.getByRole('heading', { name: 'Week 9 · Dec 28 – Jan 3, locked' })
    ).toBeTruthy()
    await expect(
      canvas.getByRole('button', {
        name: 'Mon, Dec 28, Lower Body Foundation, 45 min · 5 exercises, locked. Open workout.',
      })
    ).toBeTruthy()
    // "Back to this week" sits in the title row, before the sessions; Modify your schedule after them.
    const order = (id: string) => canvas.getByTestId(id)
    const before = (a: HTMLElement, b: HTMLElement) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(before(order('program-this-week'), order('program-sessions'))).toBe(true)
    expect(before(order('program-sessions'), order('program-view-week'))).toBe(true)
    // The lock is a 44pt button; its tip floats over the page (a portal) and closes on a tap outside.
    const lock = canvas.getByRole('button', { name: 'Why is this week locked?' })
    const box = lock.getBoundingClientRect()
    expect(box.width).toBeGreaterThanOrEqual(44)
    expect(box.height).toBeGreaterThanOrEqual(44)
    await userEvent.click(lock)
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(() =>
      expect(
        page.getByText(
          'Each phase builds on the one before, so Sharpen opens once you finish your Train check-in.'
        )
      ).toBeTruthy()
    )
    await userEvent.click(page.getByTestId('program-week-lock-tip-dismiss'))
    await waitFor(() => expect(page.queryByTestId('program-week-lock-tip')).toBeNull())
    assertNoForbiddenCopy(canvasElement)
  },
}

/** The slider steps by keyboard (arrows, Home, End) and "Back to this week" brings it home. */
export const ProgramSeasonSlider: Story = {
  render: () => <ProgramStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const slider = seasonSlider(canvasElement)
    slider.focus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(slider).toHaveAttribute('aria-valuetext', 'Week 5, Train, locked')
    await waitFor(() =>
      assertCopy(canvasElement, ['Nov 30 – Dec 6', 'Unlocks after your Build check-in.'])
    )
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}')
    await expect(slider).toHaveAttribute('aria-valuetext', 'Week 3, Build')
    await waitFor(() =>
      assertCopy(canvasElement, ['Nov 16 – Nov 22', '45 min · 5 exercises · Done'])
    )
    await userEvent.keyboard('{End}')
    await expect(slider).toHaveAttribute('aria-valuenow', '12')
    await userEvent.keyboard('{Home}')
    await expect(slider).toHaveAttribute('aria-valuenow', '1')
    await userEvent.click(canvas.getByRole('button', { name: 'Back to this week' }))
    await expect(slider).toHaveAttribute('aria-valuetext', 'Week 4, Build, this week')
    await waitFor(() => assertCopy(canvasElement, ['This week · Nov 23 – Nov 29']))
    expect(canvas.queryByRole('button', { name: 'Back to this week' })).toBeNull()
    assertNoForbiddenCopy(canvasElement)
  },
}

export const ProgramWeekSchedule: Story = {
  parameters: figmaDesign('63:1458'),
  render: () => <WeekScheduleStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, [
      'Week',
      'Month',
      'Nov 22 – 28, 2026',
      'Week 4 of 4',
      'Drag a workout to another day, or tap Move.',
      'SUN',
      'Rest',
      'Power & Conditioning',
      '35 min',
      'Upper Push/Pull',
      '40 min',
      'Lower Body Foundation',
      '45 min · 5 exercises',
      'Today',
      'Move',
    ])
    for (const date of [22, 23, 24, 25, 26, 27, 28]) {
      await expect(canvas.getByTestId(`program-week-day-${date}`)).toBeVisible()
    }
    await expect(canvas.getByTestId('program-week-day-23-done')).toHaveTextContent('Done')
    await expect(canvas.getByTestId('program-week-day-24-done')).toHaveTextContent('Done')
    await expect(canvas.getByTestId('program-week-view-week')).toHaveAttribute(
      'aria-checked',
      'true'
    )
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
    expect(
      canvas
        .queryAllByRole('button')
        .filter((b) => window.getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)')
    ).toEqual([])
  },
}

export const ProgramMonthView: Story = {
  parameters: figmaDesign('63:1615'),
  render: () => <MonthStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, [
      'November 2026',
      'Build phase',
      'Week',
      'Month',
      'Lower Body Foundation',
      'Reschedule',
    ])
    const letters = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
    for (const [index, letter] of letters.entries()) {
      await expect(canvas.getByTestId(`program-month-weekday-${index}`)).toHaveTextContent(letter)
    }
    for (let date = 1; date <= 30; date++) {
      await expect(canvas.getByTestId(`program-month-date-${date}`)).toHaveTextContent(String(date))
    }
    await expect(canvas.getByTestId('program-month-view-month')).toHaveAttribute(
      'aria-checked',
      'true'
    )
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
  },
}

export const ProgramMonthMoving: Story = {
  render: () => <MonthStory data={MONTH_MOVING} />,
  play: async ({ canvasElement }) => {
    assertCopy(canvasElement, ['Tap a free day this week (Sun–Sat) to move it.', 'Cancel'])
  },
}

export const ProgramMonthMovingNoFreeDay: Story = {
  render: () => <MonthStory data={MONTH_MOVING_NO_FREE_DAY} />,
  play: async ({ canvasElement }) => {
    assertCopy(canvasElement, ['No free day this week in November.', 'Use the Week view', 'Cancel'])
  },
}

export const TodayLongestName: Story = {
  render: () => <TodayStory data={TODAY_LONGEST_NAME} />,
  play: async ({ canvasElement }) => {
    await settled()
    assertCopy(canvasElement, [
      'Total Body Power, Conditioning & Single-Leg Stability',
      'Start Workout',
    ])
    assertNoForbiddenCopy(canvasElement)
  },
}

/** Option C: the card lists no lifts. The warm-up row opens its sheet over Today. */
export const TodayWarmupSheet: Story = {
  render: () => <TodayWarmupStory />,
  play: async ({ canvasElement }) => {
    await settled()
    const canvas = within(canvasElement)
    assertCopy(canvasElement, [
      'Lower Body Foundation',
      'Warm-up',
      '~8 min · 6 exercises',
      'Start Workout',
    ])
    // The board names the first lift in its ticker and lists no others.
    await expect(canvas.getByTestId('today-ticker')).toHaveTextContent('Back Squat first')
    expect(canvasElement.textContent).not.toContain('Trap Bar Deadlift')
    await userEvent.click(canvas.getByTestId('today-warmup'))
    const body = within(canvasElement.ownerDocument.body)
    await expect(await body.findByText('Foam Roll Quads')).toBeTruthy()
    assertNoForbiddenCopy(canvasElement)
  },
}

export const TodayRestDay: Story = {
  render: () => <TodayStory data={TODAY_REST_DAY} />,
  play: async ({ canvasElement }) => {
    await settled()
    const canvas = within(canvasElement)
    assertCopy(canvasElement, [
      'Today',
      'Thursday, Nov 26',
      'Rest day',
      // The next session sits on the board; the list starts at the one after it
      'Upper Push/Pull',
      'After that',
    ])
    expect(canvasElement.textContent).not.toContain('Up next')
    expect(canvasElement.textContent?.split('Upper Push/Pull')).toHaveLength(2)
    expect(canvas.queryByTestId('today-primary')).toBeNull()
    assertNoForbiddenCopy(canvasElement)
  },
}

export const TodayDone: Story = {
  render: () => <TodayStory data={TODAY_DONE} />,
  play: async ({ canvasElement }) => {
    await settled()
    const canvas = within(canvasElement)
    assertCopy(canvasElement, ['Lower Body Foundation', 'View Workout'])
    // No Done word on the board (owner, 2026-12-02): the readouts show it, the title's label says it
    expect(canvas.queryByTestId('today-workout-done')).toBeNull()
    expect(canvas.getByTestId('today-workout-card').textContent).not.toContain('Done')
    await expect(
      canvas.getByRole('button', { name: 'Lower Body Foundation, Done. Open workout.' })
    ).toBeTruthy()
    expect(canvasElement.textContent).not.toContain('Start Workout')
  },
}

export const TodayCheckIn: Story = {
  render: () => <TodayStory data={TODAY_CHECK_IN} />,
  play: async ({ canvasElement, globals }) => {
    await settled()
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertCopy(canvasElement, ['Your Build phase is over', 'Start check-in', 'Start Workout'])
    // Check in is text; Start Workout stays the one filled button.
    assertNeutralPrimaryCta(canvas.getByTestId('today-primary'), sport, scheme)
  },
}

export const TodayNoProgram: Story = {
  render: () => <TodayStory data={TODAY_NO_PROGRAM} />,
  play: async ({ canvasElement }) => {
    await settled()
    const canvas = within(canvasElement)
    assertCopy(canvasElement, ['Today', 'Complete your setup', 'Get Started'])
    expect(canvas.queryByTestId('today-scorebug')).toBeNull()
    // No program, no week: the date row keeps its place.
    expect(canvas.queryByTestId('today-week')).toBeNull()
    await expect(canvas.getByTestId('today-date')).toBeVisible()
  },
}

export const TodayPausedAtStart: Story = {
  render: () => <TodayPausedStory data={TODAY_PAUSED_AT_START} />,
  play: async ({ canvasElement }) => {
    await settled()
    assertCopy(canvasElement, [
      'Total Body Power, Conditioning & Single-Leg Stability',
      'Back Squat',
      'Resume Workout',
    ])
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('today-paused-clock')).toHaveTextContent('0:00')
    await expect(canvas.getByLabelText('Exercise 1 of 5')).toBeTruthy()
  },
}

export const TodayPausedDiscard: Story = {
  render: () => <TodayPausedStory confirmingDiscard />,
  play: async ({ canvasElement, globals }) => {
    await settled()
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertCopy(canvasElement, ['Discard this workout?', 'Discard', 'Keep it'])
    assertNeutralPrimaryCta(canvas.getByTestId('today-paused-discard-confirm'), sport, scheme)
  },
}

/** A session under way that was never paused: LIVE, the one filled tag, and the clock running. */
export const TodayLive: Story = {
  render: () => <TodayPausedStory data={TODAY_LIVE} />,
  play: async ({ canvasElement, globals }) => {
    await settled()
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertCopy(canvasElement, ['Live', 'Now', 'Single-Leg Romanian Deadlift', 'Resume Workout'])
    const tag = canvas.getByTestId('today-paused-status')
    expect(window.getComputedStyle(tag).backgroundColor).toBe(
      hexToRgbString(sportTheme(sport, scheme).marker.hex)
    )
    await expect(canvas.getByLabelText(/^Clock, \d+ minutes$/)).toBeTruthy()
    assertNoForbiddenCopy(canvasElement)
  },
}

/** A workout in a phase that isn't open yet: PREVIEW, the reason on the ticker, View Workout. */
export const TodayLocked: Story = {
  render: () => {
    const { sport, scheme } = useFrame()
    return (
      <TodayScreen
        sport={sport}
        scheme={scheme}
        {...TODAY}
        locked={{
          text: 'Complete your reassessment to unlock Train workouts',
          actionLabel: 'Take Assessment',
        }}
        onOpenCheckIn={() => {}}
      />
    )
  },
  play: async ({ canvasElement }) => {
    await settled()
    assertCopy(canvasElement, [
      'Preview',
      'Complete your reassessment to unlock Train workouts',
      'View Workout',
      'Take Assessment',
    ])
    expect(canvasElement.textContent).not.toContain('Start Workout')
  },
}

/** The real template names run long: the title wraps by word and the button stays on screen. */
export const TodayRealName: Story = {
  render: () => <TodayStory data={TODAY_REAL_NAME} />,
  play: async ({ canvasElement }) => {
    await settled()
    const canvas = within(canvasElement)
    assertCopy(canvasElement, ['Power & Conditioning - Foundation', 'Start Workout'])
    const button = canvas.getByTestId('today-primary').getBoundingClientRect()
    expect(button.bottom).toBeLessThan(window.innerHeight)
  },
}

/** The first visit after the First Run: the welcome line, nothing done, a week that starts tomorrow and runs into December (named Week 1 until it starts). */
export const ProgramFirstWeek: Story = {
  render: () => <ProgramStory data={PROGRAM_FIRST_WEEK} />,
  play: async ({ canvasElement }) => {
    assertCopy(canvasElement, [
      'Up next · Tomorrow · Lower Body Foundation',
      'Nov 26 – Dec 2',
      'Lower Body Foundation',
      'Upper Push/Pull',
      'Power & Conditioning',
    ])
    expect(canvasElement.textContent).not.toContain('Done')
    // Today (Wed Nov 25) is before the week's first day, so it isn't "this week" yet.
    expect(canvasElement.textContent).not.toContain('This week ·')
    await expect(seasonSlider(canvasElement)).toHaveAttribute('aria-valuetext', 'Week 1, Build')
    assertNoForbiddenCopy(canvasElement)
  },
}

/** The longest names the templates carry wrap to two lines inside their rows. */
export const ProgramLongestNames: Story = {
  render: () => <ProgramStory data={PROGRAM_LONGEST_NAMES} />,
  play: async ({ canvasElement }) => {
    assertCopy(canvasElement, [
      'Total Body Power, Conditioning & Single-Leg Stability',
      'Upper Body Push/Pull Strength & Anti-Rotation Core',
    ])
    const card = within(canvasElement).getByTestId('program-sessions')
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth)
    assertNoForbiddenCopy(canvasElement)
  },
}

/** Move tapped on today's workout: a free day says Move to, each movable workout says Swap with. */
export const ProgramWeekScheduleMoving: Story = {
  render: () => <WeekScheduleStory data={WEEK_SCHEDULE_MOVING} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, [
      'Drag it, or tap a day to move or swap.',
      'Move to Thu, Nov 26',
      'Swap with Upper Push/Pull',
      'Swap with Power & Conditioning',
      'Cancel',
    ])
    expect(canvasElement.textContent ?? '').not.toMatch(/drop/i)
    // Each target is a button that names what moves where, 44pt or taller
    const swap = canvas.getByRole('button', {
      name: 'Swap Lower Body Foundation with Power & Conditioning, on Sat, Nov 28',
    })
    expect(swap.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    // A tap on a free day moves it there, and the mode ends
    await userEvent.click(
      canvas.getByRole('button', { name: 'Move Lower Body Foundation to Thu, Nov 26' })
    )
    await waitFor(() =>
      expect(canvas.getByTestId('program-week-helper')).toHaveTextContent(
        'Drag a workout to another day, or tap Move.'
      )
    )
    await expect(canvas.getByTestId('program-week-day-26')).toHaveTextContent(
      /Lower Body Foundation/
    )
    await expect(canvas.getByTestId('program-week-day-25')).toHaveTextContent(/Rest/)
    assertNoForbiddenCopy(canvasElement)
  },
}

/** Held mid-drag over the free Thursday: lifted, every target showing, the one under it in the marker. */
export const ProgramWeekScheduleHeldMove: Story = {
  render: () => <WeekScheduleStory heldDrag={WEEK_SCHEDULE_HELD_MOVE} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, [
      'Move to Thu, Nov 26',
      'Swap with Upper Push/Pull',
      'Swap with Power & Conditioning',
    ])
    await expect(canvas.getByTestId('program-week-day-25-origin')).toBeInTheDocument()
    expect(canvasElement.textContent ?? '').not.toMatch(/drop/i)
  },
}

/** Held mid-drag over Saturday's workout: "Swap with Power & Conditioning" in the marker. */
export const ProgramWeekScheduleHeldSwap: Story = {
  render: () => <WeekScheduleStory heldDrag={WEEK_SCHEDULE_HELD_SWAP} />,
  play: async ({ canvasElement, globals }) => {
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    const over = within(canvasElement).getByTestId('program-week-day-28-target-box')
    expect(window.getComputedStyle(over).borderTopStyle).toBe('solid')
    expect(window.getComputedStyle(over).borderTopColor).toBe(hexToRgbString(theme.marker.hex))
    assertCopy(canvasElement, ['Swap with Power & Conditioning', 'Move to Thu, Nov 26'])
    // The held card covers Saturday's box, so it says what letting go does
    await expect(
      within(canvasElement).getByTestId('program-week-day-25-lift-note')
    ).toHaveTextContent('Swap with Power & Conditioning')
  },
}

/** A drop that didn't take: the reason sits under the helper, in Supporting. */
export const ProgramWeekScheduleRefused: Story = {
  render: () => <WeekScheduleStory data={WEEK_SCHEDULE_REFUSED} />,
  play: async ({ canvasElement }) => {
    assertCopy(canvasElement, ['Upper Push/Pull is done, so it stays on its day.'])
  },
}

/** Today's workout under way: no grip, no Move, "In progress" under it. */
export const ProgramWeekScheduleInProgress: Story = {
  render: () => <WeekScheduleStory data={WEEK_SCHEDULE_IN_PROGRESS} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, ['In progress'])
    expect(canvas.queryByTestId('program-week-day-25-move')).toBeNull()
    expect(canvas.queryByTestId('program-week-day-25-grip')).toBeNull()
  },
}

export const ProgramWeekScheduleEmpty: Story = {
  render: () => <WeekScheduleStory data={WEEK_SCHEDULE_EMPTY} />,
  play: async ({ canvasElement }) => {
    assertCopy(canvasElement, ['Nov 8 – 14, 2026', 'No sessions this week', 'Rest'])
  },
}

export const WorkoutDetail: Story = {
  parameters: figmaDesign('61:3095'),
  render: () => <WorkoutDetailStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertCopy(canvasElement, [
      'Lower Body Foundation',
      'Build · Week 4 of 4',
      ...FIVE_LIFTS,
      'Single-Leg Romanian Deadlift',
      '4 × 6',
      '3 × 5',
      '3 × 8',
      '3 × 10',
      '3 × 30s',
      '135 lb',
      '185 lb',
      '30 lb',
      '25 lb',
      'Start Workout',
    ])
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
    assertNeutralPrimaryCta(canvas.getByTestId('workout-detail-primary'), sport, scheme)
  },
}

export const WorkoutDetailCompletedReview: Story = {
  parameters: figmaDesign('64:1843'),
  render: () => <WorkoutReviewStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    const words = scheme === 'chalkboard' ? theme.chalk.hex : theme.ink.hex
    assertCopy(canvasElement, [
      'Lower Body Foundation',
      'Wed, Nov 25 · Done',
      '45 min · 15 sets logged',
      'Back Squat',
      'Single-Leg Romanian Deadlift',
      '135 lb × 6, 6, 6, 6 · RPE 7',
      'Plan 4 × 6 · 135 lb',
      '2 of 3 sets',
      'Do workout again',
    ])
    await expect(
      canvas.getByRole('button', { name: 'Report a problem with this workout' })
    ).toBeVisible()
    // One list: no Review | Preview tabs, and no "4/4 sets" count beside the plan
    expect(canvas.queryByText('Preview')).toBeNull()
    expect(canvas.queryByText('4/4 sets')).toBeNull()
    for (const id of [
      'back-squat',
      'trap-bar-deadlift',
      'single-leg-rdl',
      'walking-lunge',
      'plank',
    ]) {
      if (id === 'single-leg-rdl') {
        const status = canvas.getByTestId(`workout-review-lift-${id}-status`)
        await expect(status).toHaveTextContent('Partial')
        expect(window.getComputedStyle(status).color).toBe(hexToRgbString(words))
      } else {
        await expect(canvas.getByTestId(`workout-review-lift-${id}-done`)).toBeVisible()
      }
    }
    expect(canvas.queryByText('Done')).toBeNull()
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
    // Figma uses a text action only here; no filled button.
    const buttonFace = hexToRgbString(theme.button.hex)
    expect(
      canvas
        .queryAllByRole('button')
        .filter((b) => window.getComputedStyle(b).backgroundColor === buttonFace)
    ).toEqual([])
    expect(
      window.getComputedStyle(canvas.getByTestId('workout-review-again')).backgroundColor
    ).toBe('rgba(0, 0, 0, 0)')
  },
}

export const ExerciseDetail: Story = {
  parameters: figmaDesign('46:1297'),
  render: () => <ExerciseDetailStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertCopy(canvasElement, ['Back Squat', 'Prescription', 'Coaching cues', 'Start Back Squat'])
    await expect(canvas.getByTestId('exercise-detail-prescription-value')).toHaveTextContent(
      '4 × 6 @ 135 lb'
    )
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
    assertNeutralPrimaryCta(canvas.getByTestId('exercise-detail-primary'), sport, scheme)
  },
}

export const Execute: Story = {
  parameters: figmaDesign('46:1353'),
  render: () => <ExecuteStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertCopy(canvasElement, ['Back Squat', 'reps', 'lb', 'Log Set', 'Trap Bar Deadlift', '1/5'])
    // No "Set 2 of 4" under the lift: the highlighted set row is the set in hand
    expect(canvas.queryByText('Set 2 of 4')).toBeNull()
    // The header is Exit and the workout clock: the drawer opens from the edge tab only
    await expect(canvas.getByTestId('execute-clock')).toHaveTextContent('24:31')
    await expect(canvas.getByLabelText('Workout time 24 minutes')).toBeVisible()
    expect(canvas.queryByTestId('execute-queue')).toBeNull()
    expect(canvas.queryByText(/1 of 5/)).toBeNull()
    // No reps or load cards: the set in hand is the large row, the one place they show
    expect(canvas.queryByTestId('execute-reps')).toBeNull()
    expect(canvas.queryByTestId('execute-load')).toBeNull()
    await expect(canvas.getByTestId('execute-set-2-reps')).toHaveTextContent('6 reps')
    await expect(canvas.getByTestId('execute-set-2-load')).toHaveTextContent('135 lb')
    const heroSize = parseFloat(
      window.getComputedStyle(canvas.getByTestId('execute-set-2-reps')).fontSize
    )
    const rowSize = parseFloat(
      window.getComputedStyle(canvas.getByTestId('execute-set-3-reps')).fontSize
    )
    expect(heroSize).toBeGreaterThan(rowSize)
    expect(
      canvas.getByTestId('execute-set-2-edit').getBoundingClientRect().height
    ).toBeGreaterThanOrEqual(44)
    // The arrow opens the lift's cues
    await expect(canvas.getByRole('button', { name: 'Back Squat. Coaching cues.' })).toBeVisible()
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
    assertGround(canvas.getByTestId('execute'), theme.instrumentBackground.hex)
    assertNeutralPrimaryCta(canvas.getByTestId('execute-primary'), sport, scheme)
    expect(canvas.queryAllByRole('img')).toEqual([])
  },
}

export const ExecuteExerciseQueueDrawer: Story = {
  parameters: figmaDesign('61:3153'),
  render: () => <ExecuteQueueStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const drawer = canvas.getByRole('dialog', { name: 'Exercises' })
    await expect(drawer).toBeVisible()
    assertCopy(drawer, [
      'Exercises',
      '1 of 5 done',
      'Warm-up',
      'Back Squat',
      'Current · Set 2 of 4 · 4 × 6',
      'Trap Bar Deadlift',
      '3 × 5 · 185 lb',
      'Single-Leg RDL',
      'Walking Lunge',
      'Plank',
      'Close',
    ])
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
    // The drawer holds no filled button; Log Set beneath stays the neutral face.
    assertNeutralPrimaryCta(canvas.getByTestId('execute-queue-primary'), sport, scheme)
  },
}

export const ExecutePauseAndExitDialog: Story = {
  parameters: figmaDesign('61:3210'),
  render: () => <ExecutePauseStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const dialog = canvas.getByRole('alertdialog', { name: 'Pause this workout?' })
    await expect(dialog).toBeVisible()
    assertCopy(dialog, [
      'Pause this workout?',
      'Your logged sets are saved. Pick up where you left off from Today.',
      'Pause and exit',
      'Keep going',
    ])
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
    assertNeutralPrimaryCta(canvas.getByTestId('execute-pause-primary'), sport, scheme)
    expect(
      window.getComputedStyle(canvas.getByTestId('execute-pause-keep-going')).backgroundColor
    ).toBe('rgba(0, 0, 0, 0)')
  },
}

/** The arrow beside the lift's name on Execute: cues (and demo), no prescription. */
export const ExecuteCoachingCues: Story = {
  render: () => <ExerciseCuesFromExecuteStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, ['Back Squat', 'Coaching cues', 'Brace core before descending'])
    expect(canvas.queryByTestId('execute-exercise-info-prescription')).toBeNull()
    expect(canvas.queryByText('Prescription')).toBeNull()
    expect(canvas.queryByTestId('execute-exercise-info-primary')).toBeNull()
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
  },
}

export const SetEdit: Story = {
  parameters: figmaDesign('46:1429'),
  render: () => <SetEditStory />,
  play: async ({ canvasElement, globals }) => {
    const { sport, scheme } = resolveGlobals(globals)
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(
      () => expect(page.getByRole('dialog', { name: 'Set 2 · Back Squat' })).toBeVisible(),
      {
        timeout: 3000,
      }
    )
    const dialog = page.getByRole('dialog', { name: 'Set 2 · Back Squat' })
    assertCopy(dialog, [
      'Set 2 · Back Squat',
      'reps',
      'load',
      'lb',
      'RPE',
      '3 reps left',
      'Log Set',
      'Save without logging',
    ])
    expect(dialog.textContent ?? '').not.toMatch(/skip set/i)
    assertNoForbiddenCopy(canvasElement.ownerDocument.body)
    assertNoBoard(canvasElement.ownerDocument.body)

    const reps = page.getByTestId('set-edit-reps-value')
    await expect(reps).toHaveTextContent('6')
    await userEvent.click(page.getByTestId('set-edit-reps-increment'))
    await waitFor(() => expect(reps).toHaveTextContent('7'))
    await userEvent.click(page.getByTestId('set-edit-reps-decrement'))
    await waitFor(() => expect(reps).toHaveTextContent('6'))

    for (const id of ['set-edit-reps-increment', 'set-edit-reps-decrement']) {
      const step = page.getByTestId(id)
      expect(step.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
      expect(window.getComputedStyle(step).backgroundColor).toBe('rgba(0, 0, 0, 0)')
    }
    assertNeutralPrimaryCta(page.getByTestId('set-edit-primary'), sport, scheme)
    // Leave no pressed stepper focused, so the screenshot shows the resting sheet.
    const active = canvasElement.ownerDocument.activeElement
    if (active instanceof HTMLElement) active.blur()
  },
}

export const FinishStrip: Story = {
  parameters: figmaDesign('46:1562'),
  render: () => <FinishStripStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertCopy(canvasElement, [
      'Session complete',
      'Lower Body Foundation · Wed, Nov 25',
      'min',
      'sets',
      'top set',
      'Every planned set logged. Next up: Power & Conditioning on Fri.',
      'Logged',
      ...FIVE_LIFTS,
      'Done',
    ])
    assertNoForbiddenCopy(canvasElement)
    // Summary ground is instrumentBackground; the strip is a Pure Board on boardSurface,
    // where the Coach Seal closes around the day's best number.
    assertGround(canvas.getByTestId('finish-strip'), theme.instrumentBackground.hex)
    const strip = canvas.getByTestId('finish-strip-strip')
    assertGround(strip, theme.boardSurface.hex)
    // Everyday mid-week: the deck opens on volume, and the board says nothing about how to play
    await expect(strip).toHaveAttribute('aria-label', 'Total volume, 7,485 lb moved.')
    await expect(strip).toHaveAttribute('role', 'button')
    expect(strip.textContent ?? '').toBe('')
    expect(Math.round(strip.getBoundingClientRect().height)).toBe(232)
    // Keyboard: Enter flips the seal to the next card, ArrowLeft flips it back
    strip.focus()
    await userEvent.keyboard('{Enter}')
    await waitFor(() =>
      expect(strip).toHaveAttribute('aria-label', 'Lower Body Foundation, 16 sets logged.')
    )
    await userEvent.keyboard('{ArrowLeft}')
    await waitFor(() =>
      expect(strip).toHaveAttribute('aria-label', 'Total volume, 7,485 lb moved.')
    )
    assertNeutralPrimaryCta(canvas.getByTestId('finish-strip-primary'), sport, scheme)
  },
}

export const FinishStripWeekComplete: Story = {
  render: () => <FinishStripStory data={workout.FINISH_WEEK_COMPLETE} />,
  play: async ({ canvasElement }) => {
    const strip = within(canvasElement).getByTestId('finish-strip-strip')
    await expect(strip).toHaveAttribute('aria-label', 'Week 4 complete, 3 of 3 sessions.')
    assertNoForbiddenCopy(canvasElement)
  },
}

export const FinishStripPR: Story = {
  render: () => <FinishStripStory data={workout.FINISH_PR} />,
  play: async ({ canvasElement }) => {
    const strip = within(canvasElement).getByTestId('finish-strip-strip')
    await expect(strip).toHaveAttribute('aria-label', 'New estimated 1RM, Back Squat, 240 lb.')
    assertNoForbiddenCopy(canvasElement)
  },
}

export const Warmup: Story = {
  render: () => <WarmupStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    const theme = sportTheme(sport, scheme)
    assertCopy(canvasElement, [
      'Warm-up',
      'Prep sequence',
      '0 of 4 done',
      'Foam Rolling',
      'Mobility',
      'Start Workout',
    ])
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
    assertGround(canvas.getByTestId('warmup-screen'), theme.instrumentBackground.hex)
    assertNeutralPrimaryCta(canvas.getByTestId('warmup-complete'), sport, scheme)

    // Tick Mobility: it collapses to its name, and a second tap undoes it.
    await userEvent.click(canvas.getByTestId('warmup-screen-phase-1-toggle'))
    await waitFor(() => expect(canvas.getByText('1 of 4 done')).toBeVisible())
    await expect(canvas.queryByText('Hip Circles')).toBeNull()
    await userEvent.click(canvas.getByTestId('warmup-screen-phase-1-toggle'))
    await waitFor(() => expect(canvas.getByText('Hip Circles')).toBeVisible())
  },
}
