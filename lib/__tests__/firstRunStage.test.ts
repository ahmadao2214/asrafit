import { questionRoom, scorebugHeight, scorebugRows, stageHeight } from '../firstRunStage'

it('gives the scorebug the room its text is drawn at, on two rows where one is too narrow', () => {
  const rows = (width: number, fontScale: number) => scorebugRows({ width, fontScale })
  expect([rows(360, 1), rows(320, 1), rows(390, 1.5), rows(820, 1.5)]).toEqual([1, 2, 2, 1])
  // A finger's height a row, inside the border.
  expect(scorebugHeight({ width: 390, fontScale: 1 })).toBeGreaterThanOrEqual(46)
  expect(scorebugHeight({ width: 390, fontScale: 1.5 })).toBeGreaterThan(2 * 46)
})

it('leaves most of a phone to the question, and more while a field is edited', () => {
  const phone = { width: 390, height: 844, fontScale: 1 }
  expect(questionRoom(phone, { top: 47, bottom: 34 })).toBeGreaterThan(844 * 0.5)
  expect(stageHeight(phone, true)).toBeLessThan(stageHeight(phone))
})
