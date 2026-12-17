import { internalAction } from './_generated/server'
import { internal } from './_generated/api'
import { v } from 'convex/values'

const DEFAULT_POSTHOG_API_HOST = 'https://us.posthog.com'

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

/** Shared by all pages, response bodies and DELETEs, leaving time to schedule the retry. */
export const POSTHOG_DELETION_REQUEST_BUDGET_MS = 30_000

/**
 * Wait before each follow-up run, indexed by the attempt that just ran.
 * Ten runs over about three days, so a missing secret or a PostHog outage
 * can be fixed before the job gives up and asks an operator.
 */
export const POSTHOG_DELETION_RETRY_DELAYS_MS = [
  1 * MINUTE,
  5 * MINUTE,
  30 * MINUTE,
  2 * HOUR,
  6 * HOUR,
  12 * HOUR,
  24 * HOUR,
  24 * HOUR,
  24 * HOUR,
] as const

/** Total runs, the first one included. */
export const POSTHOG_DELETION_MAX_ATTEMPTS = POSTHOG_DELETION_RETRY_DELAYS_MS.length + 1

/**
 * How long after the first empty lookup the job looks again before it
 * confirms. A device can still send a queued `$identify` for the athlete
 * after the account is gone (the app drops its queue, but a request already
 * in flight, or another signed-in device, can land late), which would create
 * the person again. One empty lookup is never enough on its own.
 */
export const POSTHOG_DELETION_RECHECK_DELAY_MS = 1 * HOUR

/** Result pages one lookup follows before it calls the answer malformed. */
export const POSTHOG_LOOKUP_MAX_PAGES = 10

export type PostHogDeletionRetryReason =
  /** POSTHOG_PERSONAL_API_KEY or POSTHOG_PROJECT_ID is missing on this deployment. */
  | 'unconfigured'
  /** The persons endpoint answered 404: wrong host or project, not an empty result. */
  | 'lookup_endpoint_missing'
  /** The persons endpoint answered another non-2xx status (401, 403, 429, 5xx...). */
  | 'lookup_failed'
  /**
   * The persons endpoint answered 2xx with a body we cannot trust to say who
   * owns the distinct_id: no `results` array, a person without a usable id or
   * readable `distinct_ids`, an unusable `next`, or more pages than we follow.
   */
  | 'lookup_malformed'
  /** A DELETE answered a non-2xx status other than 404. */
  | 'delete_failed'
  /** Every DELETE was accepted; the next run checks the person is really gone. */
  | 'awaiting_confirmation'
  /** One lookup found no person; a later run must find none again before confirming. */
  | 'awaiting_recheck'
  /** fetch threw (DNS, TLS, timeout...). */
  | 'network_error'

export type PostHogDeletionTerminalReason = PostHogDeletionRetryReason | 'invalid_id'

export type DeletePostHogPersonResult =
  | {
      /**
       * A successful lookup found no person owning the distinct_id. When
       * `deleteRequested` is true this run's lookup followed our own accepted
       * DELETE; PostHog removes the person's events asynchronously after that.
       */
      status: 'confirmed'
      deleteRequested: boolean
      attempt: number
    }
  | {
      status: 'retry_scheduled'
      reason: PostHogDeletionRetryReason
      attempt: number
      nextAttempt: number
      delayMs: number
      httpStatus?: number
    }
  | {
      /** Gave up. An operator must finish the deletion by hand (see the log line). */
      status: 'terminal'
      reason: PostHogDeletionTerminalReason
      attempt: number
      httpStatus?: number
    }

type Failure = { reason: PostHogDeletionRetryReason; httpStatus?: number }

type LookupOutcome = { ok: true; personIds: string[] } | ({ ok: false } & Failure)

const MALFORMED = (httpStatus: number): LookupOutcome => ({
  ok: false,
  reason: 'lookup_malformed',
  httpStatus,
})

function personId(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() ? value : null
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

// Aborting fetch alone may leave a stalled response stream pending. Race
// each wait against the same timer so no later page gets a fresh budget.
function postHogRequests(headers: Record<string, string>) {
  const controller = new AbortController()
  const { signal } = controller
  let timer: ReturnType<typeof setTimeout>
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('PostHog request deadline exceeded'))
      controller.abort()
    }, POSTHOG_DELETION_REQUEST_BUDGET_MS)
  })
  return {
    signal,
    request(url: string, method: 'GET' | 'DELETE') {
      return Promise.race([fetch(url, { method, headers, redirect: 'error', signal }), expired])
    },
    json(response: Response) {
      return Promise.race([response.json(), expired])
    },
    close() {
      clearTimeout(timer)
    },
  }
}

/**
 * Reads every page of the persons lookup. Anything we cannot read with
 * certainty is malformed, never "no match": a person whose id or
 * distinct_ids we cannot read might be the athlete, and an unread page
 * might list them.
 */
async function lookupPersonIds(
  base: string,
  requests: ReturnType<typeof postHogRequests>,
  distinctId: string,
  onMatch: () => void
): Promise<LookupOutcome> {
  let url: string | null = `${base}/persons/?distinct_id=${encodeURIComponent(distinctId)}`
  const personIds: string[] = []

  for (let page = 0; url !== null; page++) {
    if (page >= POSTHOG_LOOKUP_MAX_PAGES) return MALFORMED(200)
    const response = await requests.request(url, 'GET')

    // An empty lookup is a 200 with `results: []`. A 404 means the endpoint
    // itself is missing (wrong host or project id), which says nothing about
    // whether the person still exists.
    if (response.status === 404) {
      return { ok: false, reason: 'lookup_endpoint_missing', httpStatus: 404 }
    }
    if (!response.ok) {
      return { ok: false, reason: 'lookup_failed', httpStatus: response.status }
    }

    let payload: unknown
    try {
      payload = await requests.json(response)
    } catch (error) {
      if (requests.signal.aborted) throw error
      return MALFORMED(response.status)
    }
    if (typeof payload !== 'object' || payload === null) return MALFORMED(response.status)
    const { results, next } = payload as { results?: unknown; next?: unknown }
    if (!Array.isArray(results)) return MALFORMED(response.status)

    // A positive match cancels earlier evidence of absence even when this
    // page has a malformed row or fetching a later page fails.
    if (
      results.some(
        (person) => Array.isArray(person?.distinct_ids) && person.distinct_ids.includes(distinctId)
      )
    )
      onMatch()

    for (const person of results as unknown[]) {
      if (typeof person !== 'object' || person === null) return MALFORMED(response.status)
      const { id, distinct_ids: ids } = person as { id?: unknown; distinct_ids?: unknown }
      const cleanId = personId(id)
      if (cleanId === null) return MALFORMED(response.status)
      if (!Array.isArray(ids) || !ids.every((entry) => typeof entry === 'string')) {
        return MALFORMED(response.status)
      }
      // Only act on persons that explicitly own this distinct_id.
      if (ids.includes(distinctId) && !personIds.includes(cleanId)) personIds.push(cleanId)
    }

    // The API key and absence check are scoped to this project and person.
    if (next === undefined || next === null) {
      url = null
    } else if (typeof next === 'string' && next.startsWith(`${base}/persons/?`)) {
      const filters = new URL(next).searchParams.getAll('distinct_id')
      if (filters.length !== 1 || filters[0] !== distinctId) return MALFORMED(response.status)
      url = next
    } else {
      return MALFORMED(response.status)
    }
  }

  return { ok: true, personIds }
}

/**
 * Deletes a PostHog person and their events by distinct_id (Convex users._id).
 *
 * Scheduled from the account deletion purge (`purgeAthleteRecords`) after the
 * users row is gone, so it never throws back into the purge. Each run looks
 * the person up, DELETEs any match with `delete_events=true`, and schedules
 * itself again. Deletion counts as confirmed only when two successful
 * lookups, at least `POSTHOG_DELETION_RECHECK_DELAY_MS` apart with no match
 * found in between, find no matching person: a 202 from DELETE means PostHog
 * accepted the request, not that it is done, and a late `$identify` from a
 * device can create the person again after a first empty lookup. Every failure, missing secrets included, is
 * retried on `POSTHOG_DELETION_RETRY_DELAYS_MS`; once those run out the job
 * stops and logs one `[Telemetry] PostHog deletion needs operator action`
 * line with the distinct_id and the reason, and nothing from PostHog's
 * responses or the request headers.
 */
export const deletePostHogPerson = internalAction({
  args: {
    distinctId: v.id('users'),
    /** 1-based run number; omitted on the first run. */
    attempt: v.optional(v.number()),
    /** True once an earlier run had a DELETE accepted. */
    deleteRequested: v.optional(v.boolean()),
    /**
     * True when an earlier run's lookup found no person and no later lookup
     * found one. The next empty lookup confirms.
     */
    absentOnce: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<DeletePostHogPersonResult> => {
    const attempt = args.attempt ?? 1
    let deleteRequested = args.deleteRequested ?? false
    let absentOnce = args.absentOnce ?? false
    const distinctId = String(args.distinctId).trim()

    const terminal = (
      failure: { reason: PostHogDeletionTerminalReason; httpStatus?: number },
      logged: string = distinctId
    ): DeletePostHogPersonResult => {
      console.error('[Telemetry] PostHog deletion needs operator action', {
        distinctId: logged,
        reason: failure.reason,
        attempts: attempt,
        deleteRequested,
        ...(failure.httpStatus !== undefined && { httpStatus: failure.httpStatus }),
      })
      return { status: 'terminal', attempt, ...failure }
    }

    const retry = async (failure: Failure): Promise<DeletePostHogPersonResult> => {
      if (attempt >= POSTHOG_DELETION_MAX_ATTEMPTS) return terminal(failure)
      const backoff = POSTHOG_DELETION_RETRY_DELAYS_MS[attempt - 1]
      // A recheck waits long enough for a late identification to land.
      const delayMs =
        failure.reason === 'awaiting_recheck'
          ? Math.max(backoff, POSTHOG_DELETION_RECHECK_DELAY_MS)
          : backoff
      const nextAttempt = attempt + 1
      await ctx.scheduler.runAfter(delayMs, internal.telemetry.deletePostHogPerson, {
        distinctId: args.distinctId,
        attempt: nextAttempt,
        deleteRequested,
        ...(absentOnce && { absentOnce }),
      })
      if (failure.reason !== 'awaiting_confirmation' && failure.reason !== 'awaiting_recheck') {
        console.warn('[Telemetry] PostHog deletion retry scheduled', {
          reason: failure.reason,
          attempt,
          nextAttempt,
          delayMs,
          ...(failure.httpStatus !== undefined && { httpStatus: failure.httpStatus }),
        })
      }
      return { status: 'retry_scheduled', attempt, nextAttempt, delayMs, ...failure }
    }

    if (!distinctId) {
      return terminal({ reason: 'invalid_id' }, '(empty)')
    }

    const apiKey = process.env.POSTHOG_PERSONAL_API_KEY?.trim()
    const projectId = process.env.POSTHOG_PROJECT_ID?.trim()
    const host = (process.env.POSTHOG_HOST?.trim() || DEFAULT_POSTHOG_API_HOST).replace(/\/+$/, '')

    // Missing secrets are a deployment problem, not proof that nothing was
    // collected: keep the job alive so setting them finishes the deletion.
    if (!apiKey || !projectId) {
      return retry({ reason: 'unconfigured' })
    }

    const base = `${host}/api/projects/${encodeURIComponent(projectId)}`
    const headers = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    }

    const requests = postHogRequests(headers)
    try {
      const lookup = await lookupPersonIds(base, requests, distinctId, () => {
        absentOnce = false
      })
      if (!lookup.ok) {
        return retry({ reason: lookup.reason, httpStatus: lookup.httpStatus })
      }
      if (lookup.personIds.length === 0) {
        if (absentOnce) return { status: 'confirmed', deleteRequested, attempt }
        absentOnce = true
        return retry({ reason: 'awaiting_recheck' })
      }

      for (const personId of lookup.personIds) {
        const response = await requests.request(
          `${base}/persons/${encodeURIComponent(personId)}/?delete_events=true`,
          'DELETE'
        )
        // 404: the person went between lookup and DELETE. The next lookup
        // decides; it is not confirmation on its own.
        if (!response.ok && response.status !== 404) {
          return retry({ reason: 'delete_failed', httpStatus: response.status })
        }
        if (response.ok) deleteRequested = true
      }

      // 200, 202 and 204 all mean "accepted" until a lookup shows the person gone.
      return retry({ reason: 'awaiting_confirmation' })
    } catch (error) {
      // Log only the error class: messages can carry the request URL.
      console.warn('[Telemetry] PostHog deletion request threw', {
        error: error instanceof Error ? error.name : typeof error,
      })
      return retry({ reason: 'network_error' })
    } finally {
      requests.close()
    }
  },
})
