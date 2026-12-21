import { FIRST_RUN_STEP_INDEX } from '../analytics'
import { FIRST_RUN_STEPS } from '../firstRunDraft'
import { gearCellValue } from '../firstRunScorebug'
import { FIRST_RUN_QUESTION_STEP, FIRST_RUN_TOTAL_STEPS } from '../firstRunScreens'

describe('gearCellValue', () => {
  it('stays empty until the equipment step is reached', () => {
    expect(gearCellValue('gym', 3)).toBe('—')
    expect(gearCellValue(null, 4)).toBe('—')
    expect(gearCellValue(undefined, 6)).toBe('—')
  })

  it('names the choice from the equipment step on', () => {
    expect(gearCellValue('gym', 4)).toBe('GYM')
    expect(gearCellValue('home', 5)).toBe('SOME')
    expect(gearCellValue('bodyweight', 6)).toBe('NONE')
  })
})

describe('First Run step counts', () => {
  it('numbers the questions in draft order and ends on the reveal', () => {
    const questions = FIRST_RUN_STEPS.filter((step) => step !== 'promise' && step !== 'reveal')
    expect(questions.map((step) => FIRST_RUN_QUESTION_STEP[step])).toEqual([1, 2, 3, 4, 5])
    expect(FIRST_RUN_TOTAL_STEPS).toBe(questions.length + 1)
  })

  it('reports the same order to analytics', () => {
    expect(FIRST_RUN_STEPS.map((step) => FIRST_RUN_STEP_INDEX[step])).toEqual([0, 1, 2, 3, 4, 5, 6])
  })
})
