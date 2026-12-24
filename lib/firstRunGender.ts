/**
 * The optional gender picked on the First Run's About step, until the plan is
 * saved. In memory only: never in the draft, device storage, a URL, analytics,
 * Sentry or a log. It has two readers: the finish's athlete
 * (`athleteForGender`) and the save, which puts it on the account.
 *
 * It belongs to one person, as the draft does (`lib/firstRunDraft.ts`): an
 * answer given signed out goes to the account made on Save your plan, and to
 * nobody else. Unlike the draft, it doesn't follow someone who leaves that
 * sheet by "Sign in instead": signing in to an account they already have clears
 * it, so it can't replace the gender on that profile (`useSavePlanSheet`).
 */
import { useSyncExternalStore } from 'react'
import type { GenderAnswer } from './gender'

let answer: GenderAnswer | undefined
/** Whose answer it is: null until an account is known to have given it. */
let owner: string | null = null
const listeners = new Set<() => void>()

/** Undefined when it was never answered. */
export function getFirstRunGender(): GenderAnswer | undefined {
  return answer
}

export function setFirstRunGender(next: GenderAnswer | undefined): void {
  if (next === answer) return
  answer = next
  for (const listener of listeners) listener()
}

/**
 * Forgets the answer. Given an account (null for someone signed out), it leaves
 * an answer that is already another account's: a save that ends late must not
 * wipe the next athlete's.
 */
export function clearFirstRunGender(account?: string | null): void {
  if (account !== undefined && owner !== null && owner !== account) return
  owner = null
  setFirstRunGender(undefined)
}

/** Says who is here now. Another account's answer goes, also when they only signed out. */
export function claimFirstRunGender(account: string | null): void {
  if (owner !== null && owner !== account) clearFirstRunGender()
  owner = account
}

export function subscribeFirstRunGender(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useFirstRunGender(): GenderAnswer | undefined {
  return useSyncExternalStore(subscribeFirstRunGender, getFirstRunGender, getFirstRunGender)
}
