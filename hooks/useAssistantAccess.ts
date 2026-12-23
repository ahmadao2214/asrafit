import { useState } from 'react'
import { useMutation, useQueries } from 'convex/react'
import { ConvexError } from 'convex/values'
import { api } from '../convex/_generated/api'
import { APP_NAME } from '../lib/appName'
import { ASSISTANT_ACCESS_VERSION, type AssistantAccess } from '../lib/assistantAccess'

// useQueries hands back an error instead of throwing it, so App settings still
// opens on a server from before this query existed.
const STATUS = { status: { query: api.assistantAccess.status, args: {} } }

/**
 * The athlete's assistant permission. `on` is what the server has saved, never
 * a guess: a failed or pending turn-off still reads as on.
 *
 * `eligible` says whether the server can offer access: true or false, and
 * undefined while it loads or when the server can't say. Only true may offer it.
 */
export function useAssistantAccess(access: AssistantAccess | undefined) {
  const allowAccess = useMutation(api.assistantAccess.allow)
  const revokeAccess = useMutation(api.assistantAccess.revoke)
  const { status } = useQueries(STATUS)
  const result = status instanceof Error ? undefined : status
  const eligible = result?.eligible
  // While status is unavailable, a saved grant can only be withdrawn.
  const on = result?.granted ?? (access != null && access.revokedAt === undefined)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (write: () => Promise<unknown>, failed: string) => {
    if (saving) return false
    setSaving(true)
    setError(null)
    try {
      await write()
      return true
    } catch (err) {
      console.error('Failed to update assistant access:', err)
      setError(
        err instanceof ConvexError && err.data === 'assistant_disclosure_outdated'
          ? `What’s shared has changed. Update ${APP_NAME}, then try again.`
          : failed
      )
      return false
    } finally {
      setSaving(false)
    }
  }

  return {
    eligible,
    on,
    saving,
    error,
    clearError: () => setError(null),
    /** Resolves true once the yes is saved. */
    allow: () =>
      save(
        () => allowAccess({ version: ASSISTANT_ACCESS_VERSION }),
        'Access is still off. Check your connection and try again.'
      ),
    revoke: () =>
      save(
        () => revokeAccess({}),
        'We couldn’t confirm that permission was withdrawn. Check your connection and try again.'
      ),
  }
}
