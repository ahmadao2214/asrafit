/**
 * Where the Save your plan sheet is. `choose` is its first face: Google, Apple or email, and
 * the agreement. An email sign-up goes `email`, `name`, `code`. A Clerk instance that still
 * requires a password asks for the name and password together (`account`) in place of `name`.
 * `saving` holds while the program saves.
 */
export type SavePlanStep = 'choose' | 'email' | 'name' | 'account' | 'code' | 'saving'

/** The step Back goes to. `null`: there is no going back, so Back closes the sheet. */
const STEP_BEFORE: Record<SavePlanStep, SavePlanStep | null> = {
  choose: null,
  email: 'choose',
  name: 'email',
  account: 'email',
  // The code is out and still works, so the sheet offers Change email instead.
  code: null,
  saving: null,
}

export const stepBefore = (step: SavePlanStep) => STEP_BEFORE[step]

const ORDER: readonly SavePlanStep[] = ['choose', 'email', 'name', 'account', 'code', 'saving']

/** Whether `to` comes after `from`, for which side its content enters from. */
export const isForward = (from: SavePlanStep, to: SavePlanStep) =>
  ORDER.indexOf(to) > ORDER.indexOf(from)

/** The steps that make a new account, which the athlete must have agreed before reaching. */
export const makesAccount = (step: SavePlanStep) => step !== 'choose' && step !== 'saving'
