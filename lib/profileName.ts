/**
 * The athlete's display name on Profile (#386). Convex `users.name` is the
 * source of truth; sign-in never rewrites it after the account exists. Pure,
 * so the client and the `users.setName` mutation share one rule.
 */
export const PROFILE_NAME_MAX = 50

/** The name to save, or null when it is empty or too long after trimming. */
export function normalizeProfileName(raw: string): string | null {
  const name = raw.trim()
  if (!name || name.length > PROFILE_NAME_MAX) return null
  return name
}
