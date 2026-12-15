import React from 'react'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { expect, within } from 'storybook/test'
import { FirstRunRevealScreen } from '../../components/screens/onboarding/FirstRunRevealScreen'
import { ProgramScreen } from '../../components/screens/training'
import { boardAccessibilityLabel, boardSpecFor } from '../../lib/sportBoards'
import { phaseMarker, sportTheme, type Scheme, type SportSlug } from '../../lib/sportTokens'
import { figmaDesign } from './frame/design'
import { useFrame } from './frame/StoryFrame'
import { PROGRAM } from './fixtures/todayProgram'

/**
 * Page 04 · Multi-Sport Boards. The sport is fixed per story (soccer, track);
 * the scheme still comes from the toolbar.
 */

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

function schemeOf(globals: Record<string, unknown>): Scheme {
  return globals.scheme === 'whiteboard' ? 'whiteboard' : 'chalkboard'
}

const SOCCER: SportSlug = 'soccer'
const TRACK: SportSlug = 'track-sprints-jumps'

function RevealStory({ sport }: { sport: SportSlug }) {
  const { scheme } = useFrame()
  return (
    <FirstRunRevealScreen
      sport={sport}
      scheme={scheme}
      trainingDays={[1, 3, 5]}
      seasonStart="2027-05-15"
      firstSessionLabel="Tomorrow"
      onBack={() => {}}
      testID={`reveal-${sport}`}
    />
  )
}

function ProgramStory({ sport }: { sport: SportSlug }) {
  const { scheme } = useFrame()
  return <ProgramScreen sport={sport} scheme={scheme} testID={`program-${sport}`} {...PROGRAM} />
}

async function playReveal(canvasElement: HTMLElement, sport: SportSlug, scheme: Scheme) {
  const canvas = within(canvasElement)
  const theme = sportTheme(sport, scheme)
  const text = canvasElement.textContent ?? ''
  for (const line of [
    `${boardSpecFor(sport).name} plan`,
    'Build',
    'Train',
    'Sharpen',
    'Save my plan',
  ]) {
    expect(text).toContain(line)
  }
  assertNoForbiddenCopy(canvasElement)
  const board = canvas.getByTestId(`reveal-${sport}-board`)
  await expect(board).toHaveAttribute('aria-label', boardAccessibilityLabel(sport, 'reveal'))
  expect(window.getComputedStyle(canvas.getByTestId(`reveal-${sport}`)).backgroundColor).toBe(
    hexToRgbString(theme.boardSurface.hex)
  )
  assertNeutralPrimaryCta(canvas.getByTestId(`reveal-${sport}-save-plan`), sport, scheme)
}

async function playProgram(canvasElement: HTMLElement, sport: SportSlug, scheme: Scheme) {
  const canvas = within(canvasElement)
  const theme = sportTheme(sport, scheme)
  const buildInk = hexToRgbString(phaseMarker(sport, scheme, 'Build').hex)
  const text = canvasElement.textContent ?? ''
  for (const line of [
    'Program',
    'WEEK',
    'This week · ',
    'Modify your schedule',
    'BUILD',
    'SHARPEN',
  ]) {
    expect(text).toContain(line)
  }
  // The scorebug reads the week alone; the phase is on the slider.
  expect(text).not.toContain('Build 1/3')
  // The strip ends with no finish word: no "First game" or "First meet" on Program.
  expect(text.toUpperCase()).not.toContain(boardSpecFor(sport).firstEvent.toUpperCase())
  assertNoForbiddenCopy(canvasElement)
  // The season slider, not the court: the sport changes the strip's phase ink.
  const strip = canvas.getByRole('slider', { name: 'Season' })
  await expect(strip).toHaveAttribute('aria-valuetext', 'Week 4, Build, this week')
  expect(canvas.queryByTestId(`program-${sport}-board`)).toBeNull()
  expect(
    window.getComputedStyle(canvas.getByTestId(`program-${sport}-season-here`)).backgroundColor
  ).toBe(buildInk)
  expect(window.getComputedStyle(canvas.getByTestId(`program-${sport}`)).backgroundColor).toBe(
    hexToRgbString(theme.boardSurface.hex)
  )
  // The sport changes the marker: the scorebug week takes Build's phase ink and the active tab takes the sport marker.
  const marker = hexToRgbString(theme.marker.hex)
  expect(
    window.getComputedStyle(canvas.getByTestId(`program-${sport}-scorebug-week-value`)).color
  ).toBe(buildInk)
  expect(window.getComputedStyle(canvas.getByTestId('tab-program-label')).color).toBe(marker)
  // No filled button on the Program board.
  const face = hexToRgbString(theme.button.hex)
  expect(
    canvas
      .queryAllByRole('button')
      .filter((b) => window.getComputedStyle(b).backgroundColor === face)
  ).toEqual([])
}

const meta = {
  title: 'Page 04 · Multi-sport/Boards',
  component: RevealStory,
  args: { sport: SOCCER },
  parameters: figmaDesign('72:7271'),
} satisfies Meta<typeof RevealStory>

export default meta
type Story = StoryObj<typeof meta>

export const SoccerReveal: Story = {
  parameters: figmaDesign('66:1077'),
  render: () => <RevealStory sport={SOCCER} />,
  play: async ({ canvasElement, globals }) => playReveal(canvasElement, SOCCER, schemeOf(globals)),
}

export const SoccerProgram: Story = {
  parameters: figmaDesign('66:1345'),
  render: () => <ProgramStory sport={SOCCER} />,
  play: async ({ canvasElement, globals }) => playProgram(canvasElement, SOCCER, schemeOf(globals)),
}

export const TrackReveal: Story = {
  parameters: figmaDesign('66:1638'),
  render: () => <RevealStory sport={TRACK} />,
  play: async ({ canvasElement, globals }) => playReveal(canvasElement, TRACK, schemeOf(globals)),
}

export const TrackProgram: Story = {
  parameters: figmaDesign('66:1880'),
  render: () => <ProgramStory sport={TRACK} />,
  play: async ({ canvasElement, globals }) => playProgram(canvasElement, TRACK, schemeOf(globals)),
}
