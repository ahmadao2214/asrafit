/** The auth state behind `useAuth`, as pure functions so it can be tested. */

interface ConvexUser {
  _id: string
  role?: string
  intakeCompletedAt?: number
}

export interface AuthInputState<U extends ConvexUser = ConvexUser> {
  isClerkLoading: boolean
  clerkUser: { id: string } | null | undefined
  convexUser: U | null | undefined
}

export interface ComputedAuthState<U extends ConvexUser = ConvexUser> {
  isLoading: boolean
  isAuthenticated: boolean
  user: U | null
  role: string | null
  needsSetup: boolean
  needsIntake: boolean
}

/**
 * States:
 * 1. Clerk loading → isLoading: true
 * 2. No Clerk user → not authenticated
 * 3. Clerk user, Convex undefined → isLoading: true (still fetching)
 * 4. Clerk user, Convex null → needsSetup: true
 * 5. Both exist → fully authenticated
 *
 * State 3 also covers a Clerk user whose token Convex hasn't accepted. Right
 * after sign-in, Convex reports "not loading, not authenticated" until the
 * backend accepts the token, so that state must read as loading, not as
 * signed out, or every sign-in would flash the sign-in screen.
 */
export function computeAuthState<U extends ConvexUser>(
  input: AuthInputState<U>
): ComputedAuthState<U> {
  const { isClerkLoading, clerkUser, convexUser } = input

  if (isClerkLoading) {
    return {
      isLoading: true,
      isAuthenticated: false,
      user: null,
      role: null,
      needsSetup: false,
      needsIntake: false,
    }
  }

  if (!clerkUser) {
    return {
      isLoading: false,
      isAuthenticated: false,
      user: null,
      role: null,
      needsSetup: false,
      needsIntake: false,
    }
  }

  if (convexUser === undefined) {
    return {
      isLoading: true,
      isAuthenticated: false,
      user: null,
      role: null,
      needsSetup: false,
      needsIntake: false,
    }
  }

  if (convexUser === null) {
    return {
      isLoading: false,
      isAuthenticated: true,
      user: null,
      role: null,
      needsSetup: true,
      needsIntake: false,
    }
  }

  // 'client' is an athlete
  const role = convexUser.role || 'client'

  const needsIntake = role === 'client' && !convexUser.intakeCompletedAt

  return {
    isLoading: false,
    isAuthenticated: true,
    user: convexUser,
    role,
    needsSetup: false,
    needsIntake,
  }
}

export function isTrainer(role: string | null): boolean {
  return role === 'trainer'
}

export function isAthlete(role: string | null): boolean {
  return role === 'client'
}

export function hasCompletedIntake(user: { intakeCompletedAt?: number } | null): boolean {
  return !!user?.intakeCompletedAt
}
