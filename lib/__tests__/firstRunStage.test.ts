import {
  SCOREBUG_FONT_CAP,
  STAGE_BACK_HEIGHT,
  scorebugHeight,
  scorebugRows,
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
    const row = (14 + 18) * SCOREBUG_FONT_CAP + 10
    for (const window of [SMALL, PHONE, TABLET]) {
      expect(scorebugHeight(window)).toBe(44)
      expect(scorebugHeight({ ...window, fontScale: 0.85 })).toBe(44)
      const large = { ...window, fontScale: 1.5 }
      expect(scorebugHeight(large)).toBe(row * scorebugRows(large) + 2)
      expect(scorebugHeight({ ...window, fontScale: 3 })).toBe(scorebugHeight(large))
    }
  })

  it('gives the answers a second row where they no longer fit on one', () => {
    const rows = (width: number, fontScale: number) => scorebugRows({ width, fontScale })
    for (const { width } of [SMALL, PHONE, TABLET]) expect(rows(width, 1)).toBe(1)
    // The narrowest phones have no room for one line at any size.
    expect(rows(320, 1)).toBe(2)
    // 360 wide is already full at standard text; 412 has a little to spare.
    expect(rows(360, 1.1)).toBe(2)
    expect(rows(412, 1.1)).toBe(1)
    expect(rows(412, 1.5)).toBe(2)
    expect(rows(820, 1.5)).toBe(1)
  })

  it('takes a taller scorebug out of the court first, never below its smallest', () => {
    for (const window of [SMALL, PHONE]) {
      const extra = scorebugHeight({ ...window, fontScale: 1.5 }) - 44
      for (const step of STEPS) {
        const standard = stageLayout(window, step)
        const large = stageLayout({ ...window, fontScale: 1.5 }, step)
        expect(large.total - large.court).toBe(standard.total - standard.court + extra)
        expect(large.court).toBeGreaterThanOrEqual(124)
        expect(large.court).toBeLessThanOrEqual(standard.court)
      }
    }
  })

  it('is drawn at its largest size, so it is only ever scaled down', () => {
    for (const window of [SMALL, PHONE, TABLET]) {
      const drawn = stageDrawnHeight(window)
      for (const step of STEPS) expect(stageLayout(window, step).court).toBeLessThanOrEqual(drawn)
    }
  })
})
