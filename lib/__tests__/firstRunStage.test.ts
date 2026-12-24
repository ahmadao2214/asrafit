import {
  SCOREBUG_SHARE,
  questionRoom,
  scorebugHeight,
  scorebugRows,
  scorebugScale,
  scorebugTile,
} from '../firstRunStage'

it('gives the scorebug the room its text is drawn at, on two rows where one is too narrow', () => {
  const rows = (width: number, fontScale: number) => scorebugRows({ width, fontScale })
  expect([rows(360, 1), rows(320, 1), rows(390, 1.5), rows(820, 1.5)]).toEqual([1, 2, 2, 1])
  // A finger's height a row, inside the border.
  expect(scorebugHeight({ width: 390, fontScale: 1 })).toBeGreaterThanOrEqual(46)
  expect(scorebugHeight({ width: 390, fontScale: 1.5 })).toBeGreaterThan(2 * 46)
})

it('leaves most of a phone to the question', () => {
  const phone = { width: 390, height: 844, fontScale: 1 }
  expect(questionRoom(phone, { top: 47, bottom: 34 })).toBeGreaterThan(844 * 0.5)
})

it('gives every scorebug cell room for its widest words, on any phone', () => {
  // Barlow Condensed Bold at 15pt: BASKETBALL, 14 DAYS, 4/WK, NONE and 18-35.
  const widest = { sport: 72, season: 44.8, days: 32.4, equipment: 30.3, about: 30.5 }
  type Cell = keyof typeof widest
  const cut: string[] = []
  for (let width = 320; width <= 820; width += 5)
    for (const fontScale of [1, 1.05, 1.1, 1.15, 1.2, 1.25, 2]) {
      const line = Math.min(width, 640) - 32 - 2 - scorebugTile(fontScale)
      const rows: Cell[][] =
        scorebugRows({ width, fontScale }) === 1
          ? [['sport', 'season', 'days', 'equipment', 'about']]
          : [
              ['sport', 'season'],
              ['days', 'equipment', 'about'],
            ]
      for (const row of rows) {
        const all = row.reduce((sum, key) => sum + SCOREBUG_SHARE[key], 0)
        for (const key of row)
          if ((line * SCOREBUG_SHARE[key]) / all < widest[key] * scorebugScale(fontScale) + 10)
            cut.push(`${key} at ${width}, ${fontScale}×`)
      }
    }
  expect(cut).toEqual([])
})
