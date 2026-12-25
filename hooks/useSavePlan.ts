import { useCallback, useEffect, useRef } from 'react'
import { useConvex, useConvexAuth, useMutation } from 'convex/react'
import { useClerk } from '@clerk/clerk-expo'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { useAuth } from './useAuth'
import { useFirstRunDraft } from './useFirstRunDraft'
import { isAccountMismatch } from '../lib/accountMismatch'
import { intakeArgs, isComplete } from '../lib/firstRun'
import { genderToSave, type GenderAnswer } from '../lib/gender'
import { TERMS_VERSION } from '../lib/legal'
import { waitFor } from '../lib/waitFor'
import { localDayArgs } from '../lib/weeksOnPlan'

export interface SavePlanResult {
  /** The account already had a program; it was kept and the answers dropped. */
  keptExistingProgram: boolean
}

/** Another account became active during the save. Nothing more is written, and the draft stays. */
export class AccountChangedError extends Error {
  constructor() {
    super('The account changed during the save.')
    this.name = 'AccountChangedError'
  }
}

/**
 * Saves the First Run draft to the signed-in account: creates the Convex
 * user if this is a new account (recording the athlete's terms acceptance),
 * and saves the program with `firstLaunchAt`. The caller runs it only after
 * the athlete ticks the acceptance checkbox.
 * Call it once the Clerk session is active. The caller navigates on, then
 * clears the draft, so the reveal never flashes empty.
 *
 * `clerkId` is the account the athlete chose. Every write takes its caller
 * from the live session, and another tab can change that between two of them,
 * so the session is compared with it before each one. A write can also wait
 * offline and go out as someone else, so each one names the account and the
 * server refuses it for any other. A server too old to know the name refuses
 * it too: the save fails and the draft stays, never a save without the check.
 */
export function useSavePlan() {
  const { draft, ageCheckMatches } = useFirstRunDraft()
  const { user } = useAuth()
  // The live Clerk object, so the id is right straight after setActive.
  const clerk = useClerk()
  const convex = useConvex()
  const createUser = useMutation(api.users.createUser)
  const recordTermsAcceptance = useMutation(api.users.recordTermsAcceptance)
  const completeIntake = useMutation(api.userPrograms.completeIntake)
  const setGender = useMutation(api.users.setGender)
  const saveStrengthTrainingExperience = useMutation(
    api.userPrograms.saveStrengthTrainingExperience
  )

  // Convex checks the caller's identity, so wait for the new session's token.
  const { isAuthenticated } = useConvexAuth()
  const authed = useRef(isAuthenticated)
  useEffect(() => {
    authed.current = isAuthenticated
  }, [isAuthenticated])

  return useCallback(
    async (account: {
      clerkId: string
      email?: string
      name?: string
      /** Left out when the athlete skipped the question, so a saved value stays. */
      gender?: GenderAnswer
    }): Promise<SavePlanResult> => {
      if (!draft || !isComplete(draft.answers)) throw new Error('Your answers are incomplete.')
      const expectedClerkId = account.clerkId
      if (!(await waitFor(() => authed.current)))
        throw new Error('Sign-in is taking too long. Try again.')

      // Each server round trip can outlive an account switch or a pause in
      // another tab, or a youth check's calendar month. Validate before each
      // new write.
      const isSameAccount = () => clerk.user?.id === account.clerkId
      const requireReady = () => {
        if (!isSameAccount()) throw new AccountChangedError()
        if (!ageCheckMatches(draft) || !isComplete(draft.answers))
          throw new Error('Your answers are incomplete.')
      }
      requireReady()
      const clerkUser = clerk.user!

      // Only the age group goes with the acceptance, never a birth date.
      const termsAcceptance = { termsVersion: TERMS_VERSION, ageGroup: draft.answers.ageGroup }
      let created = false
      if (!user) {
        try {
          await createUser({
            clerkId: account.clerkId,
            email: clerkUser.primaryEmailAddress?.emailAddress || account.email || '',
            name: account.name || clerkUser.fullName || clerkUser.firstName || 'Athlete',
            role: 'client',
            termsAcceptance,
          })
          created = true
        } catch (error) {
          // A retry after a dropped connection finds the user already there.
          if (!String((error as Error)?.message).includes('User already exists')) rethrow(error)
        }
      }
      // An account made before this save (or on a retry) records it here.
      if (!created) {
        requireReady()
        await recordTermsAcceptance({ termsAcceptance, expectedClerkId }).catch(rethrow)
      }

      requireReady()

      const now = new Date()
      const { targetDate, ...args } = intakeArgs(draft.answers, now)
      const base = {
        ...args,
        sportId: args.sportId as Id<'sports'>,
        firstLaunchAt: draft.firstLaunchAt,
        expectedClerkId,
      }
      // The plan starts on the athlete's day, as the reveal shows it.
      const today = { ...base, ...localDayArgs(now) }
      const saveWithDate = async () => {
        try {
          return await completeIntake(targetDate ? { ...today, targetDate } : today)
        } catch (error) {
          // A server without the date still saves the plan, as it did before.
          if (!rejectsArgs(error, ['targetDate'])) throw error
          requireReady()
          return await completeIntake(today)
        }
      }
      let result
      try {
        result = await saveWithDate()
      } catch (error) {
        // The app ships before the server (docs/BUILDS.md): an older
        // completeIntake rejects the day fields, so save without them.
        if (!rejectsLocalDayArgs(error)) rethrow(error)
        requireReady()
        result = await completeIntake(base).catch(rethrow)
        // An old server can keep a half-saved program without repairing it.
        // State requires the completion marker, the calendar requires the intake.
        if (result.keptExistingProgram) {
          requireReady()
          const state = await convex.query(api.userPrograms.getCurrentProgramState, {})
          if (!state || !(await convex.query(api.workoutCalendar.getFullProgramCalendar, {}))) {
            throw new Error('The existing program is incomplete.', { cause: error })
          }
        }
      }
      // The plan is saved. The optional gender never holds it up or fails it,
      // even on a server without setGender; Profile can set it later.
      // An account that changed during the save gets no one else's answer.
      if (account.gender && isSameAccount() && ageCheckMatches(draft)) {
        setGender({ gender: genderToSave(account.gender), expectedClerkId }).catch(() =>
          console.error('Saving the optional profile answer failed')
        )
      }
      // Same rule for the strength answer: recorded beside the new intake, and
      // nothing in the plan waits for it. A kept program keeps its own intake.
      const { strengthTrainingExperience } = draft.answers
      if (strengthTrainingExperience && !result.keptExistingProgram && isSameAccount()) {
        saveStrengthTrainingExperience({
          intakeResponseId: result.intakeResponseId,
          strengthTrainingExperience,
        }).catch(() => console.error('Saving the strength training answer failed'))
      }
      return { keptExistingProgram: result.keptExistingProgram }
    },
    [
      draft,
      ageCheckMatches,
      user,
      clerk,
      convex,
      createUser,
      recordTermsAcceptance,
      completeIntake,
      setGender,
      saveStrengthTrainingExperience,
    ]
  )
}

/** The server's own refusal, as the error the sheet explains. */
function rethrow(error: unknown): never {
  throw isAccountMismatch(error) ? new AccountChangedError() : error
}

/** True only for an older server's validator refusing `today` or `timezoneOffsetMinutes`. */
export function rejectsLocalDayArgs(error: unknown): boolean {
  return rejectsArgs(error, ['today', 'timezoneOffsetMinutes'])
}

function rejectsArgs(error: unknown, names: readonly string[]): boolean {
  const message = String((error as Error)?.message ?? '')
  return (
    message.includes('ArgumentValidationError') &&
    names.some((name) => message.includes(`extra field \`${name}\``))
  )
}
