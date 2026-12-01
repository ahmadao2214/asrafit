import React from 'react'
import type { Meta, StoryObj } from '@storybook/react-native-web-vite'
import { expect, within } from 'storybook/test'
import {
  LAB_FIXTURES,
  LAB_LONG_NAME,
  LAB_NOW,
  TodayDirectionView,
  TodayLab,
  type TodayDirection,
} from '../../components/screens/training/todayLab'
import {
  POSTER_PRESETS,
  type PosterPresetId,
  type PosterSettings,
  type TodayLabModel,
  type TodayLabState,
} from '../../lib/todayLab'
import { useFrame } from './frame/StoryFrame'

// The Today lab (docs/design/today-directions.md): three directions for the
// Today screen, each in the same states on the same data. proto:check renders
// every story in both schemes. The toolbar's sport picks the board.

/** Pins the clock to the fixtures' today (as RealToday.stories.tsx does). Returns the undo. */
function pinClock(to: Date): () => void {
  const RealDate = Date
  const offset = to.getTime() - RealDate.now()
  class PinnedDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(RealDate.now() + offset)
      else super(...(args as [number]))
    }
    static override now() {
      return RealDate.now() + offset
    }
  }
  globalThis.Date = PinnedDate as DateConstructor
  return () => {
    globalThis.Date = RealDate
  }
}

function Lab({
  direction,
  model,
  settings,
  tune = false,
}: {
  direction: TodayDirection
  model: TodayLabModel
  /** The Poster's dials (the Tune panel's presets). */
  settings?: PosterSettings
  /** Render the whole lab with its Tune panel open. */
  tune?: boolean
}) {
  const { sport, scheme } = useFrame()
  if (tune) {
    return (
      <TodayLab
        real={model}
        realSport={sport}
        appScheme={scheme}
        initialState="ready"
        initialSettings={settings ?? POSTER_PRESETS.asBuilt}
      />
    )
  }
  return <TodayDirectionView direction={direction} model={model} sport={sport} scheme={scheme} actions={{}} settings={settings} />
}

const meta = {
  title: 'Workbench/Today lab',
  component: Lab,
  beforeEach: () => pinClock(LAB_NOW),
} satisfies Meta<typeof Lab>

export default meta
type Story = StoryObj<typeof meta>

/** Season length and price are undecided: no countdown in weeks, no price. */
const FORBIDDEN = [/1[23] weeks/i, /\$35/]

/** Waits out the entrance (≤ 600 ms) so the screenshot is the resting state. */
async function settle(canvasElement: HTMLElement, texts: readonly (string | RegExp)[]) {
  await new Promise((resolve) => setTimeout(resolve, 900))
  const canvas = within(canvasElement)
  for (const text of texts) {
    await expect((await canvas.findAllByText(text)).length).toBeGreaterThan(0)
  }
  for (const pattern of FORBIDDEN) {
    await expect(pattern.test(canvasElement.textContent ?? '')).toBe(false)
  }
}

const COPY: Record<TodayLabState, readonly (string | RegExp)[]> = {
  ready: ['Start Workout'],
  live: ['Resume Workout'],
  done: ['View Workout'],
  rest: [/Upper Push\/Pull/],
  locked: ['View Workout', 'Check in'],
  setup: ['Get Started'],
}

function story(direction: TodayDirection, state: TodayLabState): Story {
  return {
    args: { direction, model: LAB_FIXTURES[state] },
    play: ({ canvasElement }) => settle(canvasElement, COPY[state]),
  }
}

// A — Poster
export const PosterReady = story('poster', 'ready')
export const PosterLive = story('poster', 'live')
export const PosterDone = story('poster', 'done')
export const PosterRest = story('poster', 'rest')
export const PosterLocked = story('poster', 'locked')
export const PosterNoPlan = story('poster', 'setup')
export const PosterLongestName: Story = {
  args: { direction: 'poster', model: LAB_LONG_NAME },
  play: ({ canvasElement }) => settle(canvasElement, ['Start Workout']),
}

// B — Scoreboard
export const ScoreboardReady = story('scoreboard', 'ready')
export const ScoreboardLive = story('scoreboard', 'live')
export const ScoreboardDone = story('scoreboard', 'done')
export const ScoreboardRest = story('scoreboard', 'rest')
export const ScoreboardLocked = story('scoreboard', 'locked')
export const ScoreboardNoPlan = story('scoreboard', 'setup')
export const ScoreboardLongestName: Story = {
  args: { direction: 'scoreboard', model: LAB_LONG_NAME },
  play: ({ canvasElement }) => settle(canvasElement, ['Start Workout']),
}

// C — Play
export const PlayReady = story('play', 'ready')
export const PlayLive = story('play', 'live')
export const PlayDone = story('play', 'done')
export const PlayRest = story('play', 'rest')
export const PlayLocked = story('play', 'locked')
export const PlayNoPlan = story('play', 'setup')
export const PlayLongestName: Story = {
  args: { direction: 'play', model: LAB_LONG_NAME },
  play: ({ canvasElement }) => settle(canvasElement, ['Start Workout', 'Farmer Carry']),
}

// The Poster's Tune presets: Strict rules (every dial at what DESIGN.md allows),
// As built, and Boldest, on a workout day, mid-workout and a rest day.
function tuned(preset: PosterPresetId, state: TodayLabState): Story {
  return {
    args: { direction: 'poster', model: LAB_FIXTURES[state], settings: POSTER_PRESETS[preset] },
    play: ({ canvasElement }) => settle(canvasElement, COPY[state]),
  }
}

export const TuneStrictReady = tuned('strict', 'ready')
export const TuneStrictLive = tuned('strict', 'live')
export const TuneStrictRest = tuned('strict', 'rest')
export const TuneAsBuiltReady = tuned('asBuilt', 'ready')
export const TuneAsBuiltLive = tuned('asBuilt', 'live')
export const TuneAsBuiltRest = tuned('asBuilt', 'rest')
export const TuneBoldestReady = tuned('boldest', 'ready')
export const TuneBoldestLive = tuned('boldest', 'live')
export const TuneBoldestRest = tuned('boldest', 'rest')

/** The lab as the owner sees it: the Poster with the Tune panel open. */
export const TunePanelOpen: Story = {
  args: { direction: 'poster', model: LAB_FIXTURES.ready, tune: true },
  play: ({ canvasElement }) => settle(canvasElement, ['Tune the Poster', /^Breaks 5 rules/]),
}
