import React, { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { expect, waitFor, within } from 'storybook/test'
import {
  ExecuteQueueScreen,
  ExecuteScreen,
  ExerciseDetailScreen,
  FinishStripScreen,
  SetEditScreen,
  WorkoutDetailScreen,
  WorkoutReviewScreen,
} from '../../components/screens/training'
import { resolveSportSlug, sportTheme, type Scheme, type SportSlug } from '../../lib/sportTokens'
import * as workout from './fixtures/workout'
import { useFrame } from './frame/StoryFrame'

// The workout screens of Page 02 with worst-case data: a locked phase, a
// paused session, the longest exercise name, a set with no weight, a one-set
// exercise, and a workout finished with sets left unlogged. The approved
// picture of each screen is in Page02Core.stories.tsx.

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

/** An instrument screen draws no board. */
function assertNoBoard(root: HTMLElement) {
  expect(root.querySelector('[data-testid$="-board"]')).toBeNull()
  expect(root.querySelector('[data-testid$="-strip"]')).toBeNull()
}

function WorkoutDetailLockedStory() {
  const { sport, scheme } = useFrame()
  return <WorkoutDetailScreen sport={sport} scheme={scheme} data={workout.WORKOUT_DETAIL_LOCKED} />
}
function WorkoutDetailPausedStory() {
  const { sport, scheme } = useFrame()
  return <WorkoutDetailScreen sport={sport} scheme={scheme} data={workout.WORKOUT_DETAIL_PAUSED} />
}
function WorkoutReviewPartialStory() {
  const { sport, scheme } = useFrame()
  return <WorkoutReviewScreen sport={sport} scheme={scheme} data={workout.WORKOUT_REVIEW_PARTIAL} />
}
function ExerciseDetailWorstStory() {
  const { sport, scheme } = useFrame()
  return <ExerciseDetailScreen sport={sport} scheme={scheme} data={workout.EXERCISE_DETAIL_WORST} />
}
function ExecuteNoWeightStory() {
  const { sport, scheme } = useFrame()
  return (
    <ExecuteScreen
      sport={sport}
      scheme={scheme}
      data={workout.EXECUTE_NO_WEIGHT}
      clock={workout.EXECUTE_CLOCK_PAST_HOUR}
      onEditSet={() => {}}
    />
  )
}
function ExecuteBodyweightStory() {
  const { sport, scheme } = useFrame()
  return (
    <ExecuteScreen
      sport={sport}
      scheme={scheme}
      data={workout.EXECUTE_BODYWEIGHT}
      onEditSet={() => {}}
      onOpenQueue={() => {}}
    />
  )
}
function ExecuteBodyweightRepsStory() {
  const { sport, scheme } = useFrame()
  return (
    <ExecuteScreen
      sport={sport}
      scheme={scheme}
      data={workout.EXECUTE_BODYWEIGHT_REPS}
      onEditSet={() => {}}
      onOpenLiftInfo={() => {}}
    />
  )
}
function ExecuteTimedStory() {
  const { sport, scheme } = useFrame()
  return (
    <ExecuteScreen
      sport={sport}
      scheme={scheme}
      data={workout.EXECUTE_TIMED}
      onEditSet={() => {}}
      onSkipRest={() => {}}
    />
  )
}
function ExecuteOneSetStory() {
  const { sport, scheme } = useFrame()
  return <ExecuteScreen sport={sport} scheme={scheme} data={workout.EXECUTE_ONE_SET} />
}
function ExecutePausedSessionStory() {
  const { sport, scheme } = useFrame()
  return <ExecuteScreen sport={sport} scheme={scheme} data={workout.EXECUTE_PAUSED_SESSION} />
}
function ExecuteLastLiftDoneStory() {
  const { sport, scheme } = useFrame()
  return <ExecuteScreen sport={sport} scheme={scheme} data={workout.EXECUTE_LAST_LIFT_DONE} />
}
function ExecuteQueueWorstStory() {
  const { sport, scheme } = useFrame()
  return (
    <ExecuteQueueScreen
      sport={sport}
      scheme={scheme}
      execute={workout.EXECUTE_PAUSED_SESSION}
      data={workout.EXECUTE_QUEUE_WORST}
    />
  )
}
function SetEditNoWeightStory() {
  const { sport, scheme } = useFrame()
  const [open, setOpen] = useState(true)
  return (
    <SetEditScreen
      sport={sport}
      scheme={scheme}
      execute={workout.EXECUTE_NO_WEIGHT}
      data={workout.SET_EDIT_NO_WEIGHT}
      open={open}
      onOpenChange={setOpen}
    />
  )
}
function FinishStripPartialStory() {
  const { sport, scheme } = useFrame()
  return <FinishStripScreen sport={sport} scheme={scheme} data={workout.FINISH_PARTIAL} />
}
function FinishStripCheckInStory() {
  const { sport, scheme } = useFrame()
  return (
    <FinishStripScreen
      sport={sport}
      scheme={scheme}
      data={workout.FINISH}
      prompt={workout.FINISH_CHECK_IN_PROMPT}
    />
  )
}

const meta = {
  title: 'Page 02 · Core/Workout worst cases',
  component: WorkoutDetailLockedStory,
} satisfies Meta<typeof WorkoutDetailLockedStory>

export default meta
type Story = StoryObj<typeof meta>

export const WorkoutDetailLocked: Story = {
  render: () => <WorkoutDetailLockedStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, [
      workout.LONGEST_NAME,
      'Complete your check-in to unlock Sharpen workouts.',
    ])
    // Nothing to start, so no filled button
    expect(canvas.queryByTestId('workout-detail-primary')).toBeNull()
    assertNoForbiddenCopy(canvasElement)
    assertNoBoard(canvasElement)
  },
}

export const WorkoutDetailPaused: Story = {
  render: () => <WorkoutDetailPausedStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    expect(canvas.getAllByRole('button', { name: 'Resume Workout' })).toHaveLength(1)
    assertNoBoard(canvasElement)
  },
}

export const WorkoutDetailCompletedReviewPartial: Story = {
  render: () => <WorkoutReviewPartialStory />,
  play: async ({ canvasElement }) => {
    assertCopy(canvasElement, [workout.LONGEST_NAME, 'Skipped', 'Partial', 'Not logged'])
    assertNoBoard(canvasElement)
  },
}

export const ExerciseDetailLongestName: Story = {
  render: () => <ExerciseDetailWorstStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByTestId('exercise-detail-prescription-value')).toHaveTextContent(
      '3 × 8-10'
    )
    assertNoBoard(canvasElement)
  },
}

export const ExecuteNoWeight: Story = {
  render: () => <ExecuteNoWeightStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, [workout.LONGEST_NAME, '8-10 reps', 'Add load', 'Log Set'])
    // No load yet: only the set in hand carries the single trailing "Add load" disclosure
    await expect(canvas.getByTestId('execute-set-1-add-load')).toHaveTextContent('Add load')
    expect(canvas.queryByTestId('execute-set-2-add-load')).toBeNull()
    expect(canvas.queryByTestId('execute-set-1-load')).toBeNull()
    await expect(
      canvas.getByRole('button', { name: 'Set 1, 8-10 reps, no load, Current. Edit set.' })
    ).toBeTruthy()
    // Past an hour the clock reads h:mm:ss, the widest the header gets
    await expect(canvas.getByTestId('execute-clock')).toHaveTextContent('1:02:09')
    await expect(canvas.getByLabelText('Workout time 1 hour 2 minutes')).toBeVisible()
    assertNoBoard(canvasElement)
  },
}

/** A bodyweight hold: "30s · Bodyweight", the exercise tab on the edge. */
export const ExecuteBodyweight: Story = {
  render: () => <ExecuteBodyweightStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, ['Copenhagen Plank', '30s', 'Bodyweight', '3/3'])
    await expect(canvas.getByTestId('execute-set-1-reps')).toHaveTextContent('30s')
    await expect(canvas.getByTestId('execute-set-1-load')).toHaveTextContent('Bodyweight')
    expect(canvas.queryByTestId('execute-set-1-add-load')).toBeNull()
    // No cues for this lift: no arrow, and the name isn't a button
    expect(canvas.queryByTestId('execute-title-button')).toBeNull()
    await expect(
      canvas.getByRole('button', { name: 'Exercises, 3 of 3. Open list to reorder.' })
    ).toBeTruthy()
    assertNoBoard(canvasElement)
  },
}

/** A bodyweight lift by reps: "8 reps · Bodyweight" in hand, set 1 logged. */
export const ExecuteBodyweightReps: Story = {
  render: () => <ExecuteBodyweightRepsStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, ['Pull-Up'])
    await expect(canvas.getByTestId('execute-set-2-reps')).toHaveTextContent('8 reps')
    await expect(canvas.getByTestId('execute-set-2-load')).toHaveTextContent('Bodyweight')
    await expect(canvas.getByTestId('execute-set-1-load')).toHaveTextContent('Bodyweight')
    // A logged set shows the check alone; its button's label says Done
    await expect(canvas.getByTestId('execute-set-1-done')).toBeVisible()
    expect(canvas.getByTestId('execute-set-1').textContent).not.toContain('Done')
    await expect(
      canvas.getByRole('button', { name: 'Set 1, 8 reps, Bodyweight, Done. Edit set.' })
    ).toBeTruthy()
    assertNoBoard(canvasElement)
  },
}

/** A timed lift with a load, resting after set 1: "40s · 70 lb" in hand. */
export const ExecuteTimed: Story = {
  render: () => <ExecuteTimedStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, ["Farmer's Hold", 'Rest'])
    await expect(canvas.getByTestId('execute-set-2-reps')).toHaveTextContent('40s')
    await expect(canvas.getByTestId('execute-set-2-load')).toHaveTextContent('70 lb')
    await expect(canvas.getByTestId('execute-set-1-reps')).toHaveTextContent('40s')
    await expect(canvas.getByTestId('execute-set-3-load')).toHaveTextContent('70 lb')
    assertNoBoard(canvasElement)
  },
}

export const ExecuteOneSet: Story = {
  render: () => <ExecuteOneSetStory />,
  play: async ({ canvasElement }) => {
    assertCopy(canvasElement, ['Trap Bar Deadlift', '225', 'Copenhagen Plank'])
    assertNoBoard(canvasElement)
  },
}

export const ExecutePausedSession: Story = {
  render: () => <ExecutePausedSessionStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    assertCopy(canvasElement, ['45 lb', '50 lb'])
    // A logged set shows the check alone; the set's label says Done
    await expect(canvas.getByTestId('execute-set-2-done')).toBeVisible()
    expect(canvas.getByTestId('execute-set-2').textContent).not.toContain('Done')
    await expect(canvas.getByLabelText('Set 2, 8 reps, 50 lb, Done')).toBeTruthy()
    assertNoBoard(canvasElement)
  },
}

export const ExecuteLastLiftDone: Story = {
  render: () => <ExecuteLastLiftDoneStory />,
  play: async ({ canvasElement, globals }) => {
    const canvas = within(canvasElement)
    const { sport, scheme } = resolveGlobals(globals)
    assertCopy(canvasElement, ['Copenhagen Plank', 'Bodyweight', 'Finish Workout'])
    assertNeutralPrimaryCta(canvas.getByTestId('execute-primary'), sport, scheme)
    assertNoBoard(canvasElement)
  },
}

export const ExecuteExerciseQueueDrawerLongestName: Story = {
  render: () => <ExecuteQueueWorstStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const drawer = canvas.getByRole('dialog', { name: 'Exercises' })
    assertCopy(drawer, [
      '0 of 3 done',
      workout.LONGEST_NAME,
      'Current · Set 3 of 3 · 3 × 8-10',
      'Tap to jump',
    ])
    assertNoBoard(canvasElement)
  },
}

export const SetEditNoWeight: Story = {
  render: () => <SetEditNoWeightStory />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body)
    await waitFor(() => expect(page.getByTestId('set-edit-load-value')).toHaveValue('0'), {
      timeout: 3000,
    })
    expect(page.getByTestId('set-edit-load-decrement')).toHaveAttribute('aria-disabled', 'true')
    assertNoBoard(canvasElement.ownerDocument.body)
  },
}

export const FinishStripPartial: Story = {
  render: () => <FinishStripPartialStory />,
  play: async ({ canvasElement }) => {
    assertCopy(canvasElement, [
      'Session complete',
      '4 of 6 planned sets logged.',
      'Not logged',
      '50 lb',
      'top set',
    ])
    assertNoForbiddenCopy(canvasElement)
    // The board is a button named for the deck's opening card, with nothing written on it
    const strip = within(canvasElement).getByTestId('finish-strip-strip')
    await expect(strip).toHaveAttribute('role', 'button')
    await expect(strip).toHaveAttribute(
      'aria-label',
      workout.FINISH_PARTIAL.clapDeck?.[0]?.accessibilityLabel ?? ''
    )
    expect(strip.textContent ?? '').toBe('')
  },
}

export const FinishStripCheckIn: Story = {
  render: () => <FinishStripCheckInStory />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const dialog = canvas.getByRole('alertdialog', { name: 'Your Build phase is over' })
    assertCopy(dialog, ['Start check-in', "I'll do it later"])
    assertNoForbiddenCopy(canvasElement)
    // The board stays under the dialog, on its opening card
    await expect(canvas.getByTestId('finish-strip-strip')).toHaveAttribute(
      'aria-label',
      workout.FINISH.clapDeck?.[0]?.accessibilityLabel ?? ''
    )
  },
}
