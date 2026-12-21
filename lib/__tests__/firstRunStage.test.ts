import {
  SCOREBUG_FONT_CAP,
  STAGE_BACK_HEIGHT,
  scorebugHeight,
  stageDrawnHeight,
  stageLayout,
} from '../firstRunStage'
import type { TripStep } from '../sportBoards/trip'

const STEPS: TripStep[] = [1, 2, 3, 4, 5, 6]
const SMALL = { width: 360, height: 640, fontScale: 1 }
const PHONE = { width: 412, height: 892, fontScale: 1 }
const TABLET = { width: 820, height: 1180, fontScale: 1 }

describe('stageLayout', () => {
  it('gives the court less room on a small phone, and leaves most of it to the question', () => {
    for (const step of STEPS) {
      expect(stageLayout(SMALL, step).court).toBeLessThanOrEqual(stageLayout(PHONE, step).court)
      expect(stageLayout(SMALL, step).total).toBeLessThan(SMALL.height * 0.5)
    }
  })

  it('keeps the court clear of Back beside it', () => {
    for (const window of [SMALL, PHONE, TABLET]) {
      for (const step of STEPS) {
        const courtWidth = (stageLayout(window, step).court * 370) / 360
        expect((window.width - courtWidth) / 2 - 16).toBeGreaterThanOrEqual(48)
      }
    }
  })

  it('folds down to the Back row while a field is edited', () => {
    const open = stageLayout(PHONE, 1)
    const folded = stageLayout(PHONE, 1, true)
    expect(folded.court).toBe(0)
    expect(folded.total).toBe(open.total - open.court + STAGE_BACK_HEIGHT)
  })

  it('keeps room for the scorebug at the size its text is drawn', () => {
    expect(scorebugHeight(1)).toBe(44)
    expect(scorebugHeight(0.85)).toBe(44)
    // Both lines at the largest size they reach, and the room around them.
    expect(scorebugHeight(1.5)).toBe((14 + 18) * SCOREBUG_FONT_CAP + 12)
    expect(scorebugHeight(3)).toBe(scorebugHeight(1.5))
    for (const step of STEPS) {
      const large = stageLayout({ ...PHONE, fontScale: 1.5 }, step)
      const standard = stageLayout(PHONE, step)
      expect(large.court).toBe(standard.court)
      expect(large.total - standard.total).toBe(scorebugHeight(1.5) - 44)
    }
  })

  it('is drawn at its largest size, so it is only ever scaled down', () => {
    for (const window of [SMALL, PHONE, TABLET]) {
      const drawn = stageDrawnHeight(window)
      for (const step of STEPS) expect(stageLayout(window, step).court).toBeLessThanOrEqual(drawn)
    }
  })
})
