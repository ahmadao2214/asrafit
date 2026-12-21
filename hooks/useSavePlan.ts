import { useCallback, useEffect, useRef } from 'react'
import { useConvex, useConvexAuth, useMutation } from 'convex/react'
import { useClerk } from '@clerk/clerk-expo'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { useAuth } from './useAuth'
import { useFirstRunDraft } from './useFirstRunDraft'
import { intakeArgs, isComplete } from '../lib/firstRun'
import { genderToSave, type GenderAnswer } from '../lib/gender'
import { TERMS_VERSION } from '../lib/legal'
import { waitFor } from '../lib/waitFor'
import { localDayArgs } from '../lib/weeksOnPlan'

export interface SavePlanResult {
  /** The account already had a program; it was kept and the answers dropped. */
  keptExistingProgram: boolean
}

/**
 * Saves the First Run draft to the signed-in account: creates the Convex
 * user if this is a new account (recording the athlete's terms acceptance),
 * and saves the program with `firstLaunchAt`. The caller runs it only after
 * the athlete ticks the acceptance checkbox.
 * Call it once the Clerk session is active. The caller navigates on, then
 * clears the draft, so the reveal never flashes empty.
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
      email?: string
      name?: string
      /** Left out when the athlete skipped the question, so a saved value stays. */
      gender?: GenderAnswer
    }): Promise<SavePlanResult> => {
      if (!draft || !isComplete(draft.answers)) throw new Error('Your answers are incomplete.')
      if (!(await waitFor(() => authed.current)))
        throw new Error('Sign-in is taking too long. Try again.')

      // Each server round trip can outlive a pause in another tab or a
      // youth check's calendar month. Validate before each new write.
      const requireCurrentCheck = () => {
        if (!ageCheckMatches(draft) || !isComplete(draft.answers))
          throw new Error('Your answers are incomplete.')
      }
      requireCurrentCheck()
      const clerkUser = clerk.user
      if (!clerkUser) throw new Error('Not signed in.')

      // Only the age group goes with the acceptance, never a birth date.
      const termsAcceptance = { termsVersion: TERMS_VERSION, ageGroup: draft.answers.ageGroup }
      let created = false
      if (!user) {
        try {
          await createUser({
            clerkId: clerkUser.id,
            email: clerkUser.primaryEmailAddress?.emailAddress || account.email || '',
            name: account.name || clerkUser.fullName || clerkUser.firstName || 'Athlete',
            role: 'client',
            termsAcceptance,
          })
          created = true
        } catch (error) {
          // A retry after a dropped connection finds the user already there.
          if (!String((error as Error)?.message).includes('User already exists')) throw error
        }
      }
      // An account made before this save (or on a retry) records it here.
      if (!created) {
        requireCurrentCheck()
        await recordTermsAcceptance({ termsAcceptance })
      }

      requireCurrentCheck()

      const now = new Date()
      const args = intakeArgs(draft.answers, now)
      const base = {
        ...args,
        sportId: args.sportId as Id<'sports'>,
        firstLaunchAt: draft.firstLaunchAt,
      }
      let result
      try {
        // The plan starts on the athlete's day, as the reveal shows it.
        result = await completeIntake({ ...base, ...localDayArgs(now) })
      } catch (error) {
        // The app ships before the server (docs/BUILDS.md): an older
        // completeIntake rejects the day fields, so save without them.
        if (!rejectsLocalDayArgs(error)) throw error
        requireCurrentCheck()
        result = await completeIntake(base)
        // An old server can keep a half-saved program without repairing it.
        // State requires the completion marker, the calendar requires the intake.
        if (result.keptExistingProgram) {
          const state = await convex.query(api.userPrograms.getCurrentProgramState, {})
          if (!state || !(await convex.query(api.workoutCalendar.getFullProgramCalendar, {}))) {
            throw new Error('The existing program is incomplete.', { cause: error })
          }
        }
      }
      // The plan is saved. The optional gender never holds it up or fails it,
      // even on a server without setGender; Profile can set it later.
      // An account that changed during the save gets no one else's answer.
      if (account.gender && clerk.user?.id === clerkUser.id && ageCheckMatches(draft)) {
        setGender({ gender: genderToSave(account.gender) }).catch(() =>
          console.error('Saving the optional profile answer failed')
        )
      }
      // Same rule for the strength answer: recorded beside the new intake, and
      // nothing in the plan waits for it. A kept program keeps its own intake.
      const { strengthTrainingExperience } = draft.answers
      if (
        strengthTrainingExperience &&
        !result.keptExistingProgram &&
        clerk.user?.id === clerkUser.id
      ) {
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

/** True only for an older server's validator refusing `today` or `timezoneOffsetMinutes`. */
export function rejectsLocalDayArgs(error: unknown): boolean {
  const message = String((error as Error)?.message ?? '')
  return (
    message.includes('ArgumentValidationError') &&
    /extra field `(today|timezoneOffsetMinutes)`/.test(message)
  )
}
