import { FIRST_RUN_STEP_INDEX } from '../analytics'
import { FIRST_RUN_STEPS } from '../firstRunDraft'
import { countdownTo, gearCellValue, seasonCellValue } from '../firstRunScorebug'
import { FIRST_RUN_QUESTIONS, stepCount } from '../firstRunScreens'

it('counts to the first game in weeks, then in days over the last two weeks', () => {
  const now = new Date(2026, 11, 22, 23, 30)
  const cell = (date: string | null | undefined) => seasonCellValue(date, now)
  expect(countdownTo('2027-03-16', now)).toEqual({ count: 12, unit: 'week' })
  expect(cell('2027-03-16')).toBe('12 WKS')
  expect(cell('2027-01-06')).toBe('2 WKS')
  expect(cell('2027-01-05')).toBe('14 DAYS')
  expect(cell('2026-12-23')).toBe('1 DAY')
  // A draft from before the game.
  expect(cell('2026-12-22')).toBe('TODAY')
  expect(cell('2026-11-01')).toBe('PAST')
  expect(cell(null)).toBe('OPEN')
  expect(cell(undefined)).toBe('—')
})

it('names the equipment choice, and nothing before one', () => {
  expect(
    [undefined, null, 'gym', 'home', 'bodyweight'].map((p) => gearCellValue(p as never))
  ).toEqual(['—', '—', 'GYM', 'SOME', 'NONE'])
})

it('numbers the questions in draft order, on screen and in analytics', () => {
  expect(FIRST_RUN_STEPS).toEqual(['promise', ...FIRST_RUN_QUESTIONS, 'reveal'])
  const asked = FIRST_RUN_QUESTIONS.filter((question) => question !== 'position')
  expect(asked.map((question) => stepCount(question, false))).toEqual(
    asked.map((_, i) => ({ step: i + 1, total: 6 }))
  )
  expect(FIRST_RUN_QUESTIONS.map((question) => stepCount(question, true))).toEqual(
    FIRST_RUN_QUESTIONS.map((_, i) => ({ step: i + 1, total: 7 }))
  )
  // The older steps keep the numbers their history has
  expect(FIRST_RUN_STEPS.map((step) => FIRST_RUN_STEP_INDEX[step])).toEqual([
    0, 1, 1.5, 2, 3, 4, 5, 6,
  ])
})
