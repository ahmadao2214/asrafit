import { useCallback, useEffect, useRef } from 'react'
import { Platform } from 'react-native'
import { useClerk } from '@clerk/clerk-expo'
import { useRouter } from 'expo-router'
import { Button } from 'tamagui'
import { LogOut } from '@tamagui/lucide-icons'
import { rememberAthleteSport } from '../lib/loadingMark'
import { SIGN_OUT_FAILED, SIGN_OUT_FAILED_TITLE } from '../lib/saveMessages'
import { createSignOutFollow, type SignOutNode } from '../lib/signOutScroll'
import { tellAthlete } from '../lib/tellAthlete'
import { useSystemRoles } from './system'

function toSignOutNode(element: HTMLElement): SignOutNode {
  return {
    get parent() {
      const parent = element.parentElement
      return parent instanceof HTMLElement ? toSignOutNode(parent) : null
    },
    get scrollHeight() {
      return element.scrollHeight
    },
    get clientHeight() {
      return element.clientHeight
    },
    get scrollTop() {
      return element.scrollTop
    },
    set scrollTop(value: number) {
      element.scrollTop = value
    },
    get overflowY() {
      return window.getComputedStyle(element).overflowY
    },
    get top() {
      return element.getBoundingClientRect().top
    },
    get height() {
      return element.offsetHeight
    },
  }
}

/**
 * Keeps the sign-out control in view for the `#sign-out` link the Maestro
 * sign-in flow opens (lib/signOutScroll.ts). Web only. `find` returns the
 * control's DOM node.
 */
export function useSignOutFollow(find: () => HTMLElement | null) {
  const findRef = useRef(find)
  findRef.current = find

  useEffect(() => {
    if (Platform.OS !== 'web') return
    const follow = createSignOutFollow({
      hash: () => window.location.hash,
      button: () => {
        const node = findRef.current()
        return node ? toSignOutNode(node) : null
      },
      viewportHeight: () => window.innerHeight,
      schedule: (fn, ms) => window.setInterval(fn, ms),
      cancel: (id) => window.clearInterval(id),
      later: (fn, ms) => window.setTimeout(fn, ms),
    })
    const onUserScroll = () => follow.noteUserScroll()
    const onKeyScroll = (event: KeyboardEvent) => {
      if (
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown' ||
        event.key === 'PageUp' ||
        event.key === 'PageDown' ||
        event.key === ' ' ||
        event.key === 'Home' ||
        event.key === 'End'
      ) {
        onUserScroll()
      }
    }
    follow.arm()
    window.addEventListener('hashchange', follow.arm)
    window.addEventListener('wheel', onUserScroll, {
      capture: true,
      passive: true,
    })
    window.addEventListener('touchstart', onUserScroll, { capture: true })
    window.addEventListener('keydown', onKeyScroll)
    return () => {
      window.removeEventListener('hashchange', follow.arm)
      window.removeEventListener('wheel', onUserScroll, { capture: true })
      window.removeEventListener('touchstart', onUserScroll, { capture: true })
      window.removeEventListener('keydown', onKeyScroll)
      follow.dispose()
    }
  }, [])
}

/** Signs out with Clerk, then opens the First Run. */
export function useSignOut() {
  // Use `useClerk()` to access the `signOut()` function
  const { signOut, session } = useClerk()
  const router = useRouter()

  return useCallback(async () => {
    try {
      // On a phone Clerk signs out here even when its server never hears it, and
      // the next launch would sign this athlete back in. Ask it something first.
      const heard = !session || (await session.getToken({ skipCache: true }).catch(() => true))
      if (!heard) {
        tellAthlete(SIGN_OUT_FAILED_TITLE, SIGN_OUT_FAILED)
        return
      }
      await signOut()
      // The next account, or the First Run, must not see this athlete's sport.
      rememberAthleteSport(null)
      // Signed out means the First Run, where "I have an account" leads back
      // to sign-in. Going straight there skips the root's loading state.
      router.replace('/(first-run)')
    } catch (err) {
      // See https://clerk.com/docs/custom-flows/error-handling
      // for more info on error handling
      console.error('Sign out error:', JSON.stringify(err, null, 2))
      tellAthlete(SIGN_OUT_FAILED_TITLE, SIGN_OUT_FAILED)
    }
  }, [signOut, session, router])
}

export const SignOutButton = () => {
  const handleSignOut = useSignOut()
  const roles = useSystemRoles()
  useSignOutFollow(() => document.getElementById('sign-out'))

  return (
    <Button
      testID="sign-out"
      nativeID="sign-out"
      size="$4"
      // A second action stays text: only the main action is a filled button
      chromeless
      color={roles.words}
      icon={LogOut}
      fontFamily="$body"
      fontWeight="600"
      rounded="$4"
      pressStyle={{ opacity: 0.7 }}
      onPress={handleSignOut}
    >
      Sign Out
    </Button>
  )
}
