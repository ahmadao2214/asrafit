import { SIGN_OUT_FAILED, SIGN_OUT_FAILED_TITLE } from './saveMessages'
import { tellAthlete } from './tellAthlete'

/** How long to wait for the sign-in server before saying it can't be reached. */
export const SIGN_OUT_CHECK_MS = 5000

type SignOutClerk = {
  signOut: () => Promise<unknown>
  session?: { getToken: (options: { skipCache: boolean }) => Promise<string | null> } | null
}

/**
 * On a phone Clerk signs out here even when its server never hears it, and the
 * next launch would sign this athlete back in. So ask it something first: null,
 * or no answer in time, means it isn't there. Clerk itself keeps trying for
 * minutes, so a late answer must not sign anyone out.
 */
async function isReachable(session: SignOutClerk['session']): Promise<boolean> {
  if (!session) return true
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooLate = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), SIGN_OUT_CHECK_MS)
  })
  const answer = session.getToken({ skipCache: true }).then(
    (token) => token !== null,
    // Refused, or Clerk throws when offline (the web): signing out decides
    () => true
  )
  try {
    return await Promise.race([answer, tooLate])
  } finally {
    clearTimeout(timer)
  }
}

async function run(clerk: SignOutClerk): Promise<boolean> {
  try {
    if (await isReachable(clerk.session)) {
      await clerk.signOut()
      return true
    }
  } catch (error) {
    console.error('Sign out error:', error)
  }
  tellAthlete(SIGN_OUT_FAILED_TITLE, SIGN_OUT_FAILED)
  return false
}

let running: Promise<boolean> | null = null

/** Sign out, or tell the athlete they are still signed in. True once signed out. One at a time. */
export function signOutOrSay(clerk: SignOutClerk): Promise<boolean> {
  running ??= run(clerk).finally(() => {
    running = null
  })
  return running
}
