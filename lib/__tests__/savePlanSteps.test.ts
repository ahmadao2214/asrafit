import { isForward, makesAccount, stepBefore, type SavePlanStep } from '../savePlanSteps'

describe('Save your plan steps', () => {
  it('goes back one step at a time, and nowhere once a code is out or the plan is saving', () => {
    const back = (step: SavePlanStep): SavePlanStep[] => {
      const before = stepBefore(step)
      return before ? [before, ...back(before)] : []
    }
    expect(back('name')).toEqual(['email', 'choose'])
    expect(back('account')).toEqual(['email', 'choose'])
    expect(back('choose')).toEqual([])
    expect(back('code')).toEqual([])
    expect(back('saving')).toEqual([])
  })

  it('enters from the left only on the way back', () => {
    expect(isForward('choose', 'email')).toBe(true)
    expect(isForward('choose', 'saving')).toBe(true)
    expect(isForward('email', 'choose')).toBe(false)
    expect(isForward('code', 'email')).toBe(false)
  })

  it('counts every step on the way to a new account, which the athlete agrees before', () => {
    const steps: SavePlanStep[] = ['choose', 'email', 'name', 'account', 'code', 'saving']
    expect(steps.filter(makesAccount)).toEqual(['email', 'name', 'account', 'code'])
  })
})
