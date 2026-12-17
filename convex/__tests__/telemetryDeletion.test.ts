import { convexTest } from 'convex-test'
import schema from '../schema'
import { internal } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { convexModules } from '../../jest/convexModules'
import {
  POSTHOG_DELETION_MAX_ATTEMPTS,
  POSTHOG_DELETION_REQUEST_BUDGET_MS,
  POSTHOG_DELETION_RECHECK_DELAY_MS,
  POSTHOG_DELETION_RETRY_DELAYS_MS,
  POSTHOG_LOOKUP_MAX_PAGES,
} from '../telemetry'

const modules = convexModules()

const API_KEY = 'phx_personal_key_secret'
const BASE = 'https://us.posthog.com/api/projects/12345'

type FakeResponse = { ok: boolean; status: number; json?: () => Promise<unknown> }

const respond = (status: number, body?: unknown): FakeResponse => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

let current: ReturnType<typeof convexTest> | null = null

async function setup() {
  const t = convexTest(schema, modules)
  current = t
  const userId = await t.run(async (ctx) =>
    ctx.db.insert('users', {
      email: 'delete-me@example.com',
      name: 'Delete Me',
      clerkId: 'clerk_delete_me',
      createdAt: Date.now(),
    })
  )
  return { t, userId }
}

async function scheduledJobs(t: ReturnType<typeof convexTest>) {
  const jobs = await t.run((ctx) => ctx.db.system.query('_scheduled_functions').collect())
  return jobs
    .filter((job) => job.state.kind === 'pending')
    .map((job) => ({ name: job.name, args: job.args[0] }))
}

function configure() {
  process.env.POSTHOG_PERSONAL_API_KEY = API_KEY
  process.env.POSTHOG_PROJECT_ID = '12345'
  process.env.POSTHOG_HOST = 'https://us.posthog.com/'
}

function mockFetch(...responses: Array<FakeResponse | Error>) {
  const fn = jest.fn()
  for (const response of responses) {
    if (response instanceof Error) fn.mockRejectedValueOnce(response)
    else fn.mockResolvedValueOnce(response)
  }
  global.fetch = fn as unknown as typeof fetch
  return fn
}

describe('telemetry.deletePostHogPerson', () => {
  const savedEnv = { ...process.env }
  const originalFetch = global.fetch
  let warn: jest.SpyInstance
  let error: jest.SpyInstance

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] })
    delete process.env.POSTHOG_PERSONAL_API_KEY
    delete process.env.POSTHOG_PROJECT_ID
    delete process.env.POSTHOG_HOST
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    error = jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(async () => {
    // Finish every job inside the test: a timer left for a later file would
    // write to _scheduled_functions outside any transaction. Each remaining
    // run fails fast and the job ends terminal.
    global.fetch = jest.fn(async () => {
      throw new TypeError('offline')
    }) as unknown as typeof fetch
    if (current) await current.finishAllScheduledFunctions(jest.runAllTimers)
    current = null
    jest.useRealTimers()
    jest.restoreAllMocks()
    process.env = { ...savedEnv }
    global.fetch = originalFetch
  })

  it('keeps a retry job when PostHog is unconfigured instead of silently finishing', async () => {
    const fetch = mockFetch()
    const { t, userId } = await setup()

    const result = await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })

    expect(result).toEqual({
      status: 'retry_scheduled',
      reason: 'unconfigured',
      attempt: 1,
      nextAttempt: 2,
      delayMs: POSTHOG_DELETION_RETRY_DELAYS_MS[0],
    })
    expect(fetch).not.toHaveBeenCalled()
    expect(await scheduledJobs(t)).toEqual([
      {
        name: 'telemetry:deletePostHogPerson',
        args: { distinctId: userId, attempt: 2, deleteRequested: false },
      },
    ])
  })

  it('finishes once the secrets are set before the retry runs', async () => {
    const { t, userId } = await setup()
    await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })

    configure()
    const fetch = mockFetch(respond(200, { results: [] }), respond(200, { results: [] }))
    await t.finishAllScheduledFunctions(jest.runAllTimers)

    expect(fetch).toHaveBeenCalledTimes(2)
    expect(await scheduledJobs(t)).toEqual([])
    expect(error).not.toHaveBeenCalled()
  })

  it('stops after the bounded backoff and logs one sanitized operator line', async () => {
    const { t, userId } = await setup()
    const fetch = mockFetch()

    await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })
    await t.finishAllScheduledFunctions(jest.runAllTimers)

    expect(fetch).not.toHaveBeenCalled()
    expect(await scheduledJobs(t)).toEqual([])
    expect(warn).toHaveBeenCalledTimes(POSTHOG_DELETION_MAX_ATTEMPTS - 1)
    expect(error.mock.calls).toEqual([
      [
        '[Telemetry] PostHog deletion needs operator action',
        {
          distinctId: String(userId),
          reason: 'unconfigured',
          attempts: POSTHOG_DELETION_MAX_ATTEMPTS,
          deleteRequested: false,
        },
      ],
    ])
  })

  it('returns terminal on the last attempt without scheduling more', async () => {
    configure()
    mockFetch(respond(503, { detail: 'down', email: 'leak@example.com' }))
    const { t, userId } = await setup()

    const result = await t.action(internal.telemetry.deletePostHogPerson, {
      distinctId: userId,
      attempt: POSTHOG_DELETION_MAX_ATTEMPTS,
    })

    expect(result).toEqual({
      status: 'terminal',
      reason: 'lookup_failed',
      httpStatus: 503,
      attempt: POSTHOG_DELETION_MAX_ATTEMPTS,
    })
    expect(await scheduledJobs(t)).toEqual([])
    const logged = JSON.stringify(error.mock.calls)
    expect(logged).not.toContain(API_KEY)
    expect(logged).not.toContain('leak@example.com')
    expect(logged).not.toContain('posthog.com')
  })

  it('treats a 404 from the lookup endpoint as a missing endpoint, not an absent person', async () => {
    configure()
    const fetch = mockFetch(respond(404, { detail: 'Not found.' }))
    const { t, userId } = await setup()

    const result = await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })

    expect(result).toMatchObject({
      status: 'retry_scheduled',
      reason: 'lookup_endpoint_missing',
      httpStatus: 404,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(await scheduledJobs(t)).toHaveLength(1)
  })

  it('retries a 2xx lookup without a results array', async () => {
    configure()
    mockFetch(respond(200, { detail: 'unexpected' }))
    const { t, userId } = await setup()

    const result = await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })

    expect(result).toMatchObject({ status: 'retry_scheduled', reason: 'lookup_malformed' })
  })

  it('does not confirm on the first empty lookup: it rechecks after the grace period', async () => {
    configure()
    const fetch = mockFetch(
      respond(200, { results: [{ id: 9999, distinct_ids: ['unrelated_person'] }] })
    )
    const { t, userId } = await setup()

    const result = await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })

    expect(result).toEqual({
      status: 'retry_scheduled',
      reason: 'awaiting_recheck',
      attempt: 1,
      nextAttempt: 2,
      delayMs: POSTHOG_DELETION_RECHECK_DELAY_MS,
    })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(await scheduledJobs(t)).toEqual([
      {
        name: 'telemetry:deletePostHogPerson',
        args: { distinctId: userId, attempt: 2, deleteRequested: false, absentOnce: true },
      },
    ])
    expect(warn).not.toHaveBeenCalled()
  })

  it('confirms when the recheck is empty too', async () => {
    configure()
    const { t, userId } = await setup()
    const fetch = mockFetch(respond(200, { results: [] }), respond(200, { results: [] }))

    await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })
    jest.advanceTimersByTime(POSTHOG_DELETION_RECHECK_DELAY_MS - 1)
    expect(fetch).toHaveBeenCalledTimes(1)
    await t.finishAllScheduledFunctions(jest.runAllTimers)

    expect(fetch).toHaveBeenCalledTimes(2)
    expect(await scheduledJobs(t)).toEqual([])
    expect(error).not.toHaveBeenCalled()
  })

  it('deletes a person that a late identification created after the first empty lookup', async () => {
    configure()
    const { t, userId } = await setup()
    const listed = respond(200, { results: [{ id: 'late-uuid', distinct_ids: [String(userId)] }] })
    const fetch = mockFetch(
      respond(200, { results: [] }),
      // The device's queued $identify lands before the recheck.
      listed,
      respond(202),
      respond(200, { results: [] }),
      respond(200, { results: [] })
    )

    await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })
    const second = await t.action(internal.telemetry.deletePostHogPerson, {
      distinctId: userId,
      attempt: 2,
      deleteRequested: false,
      absentOnce: true,
    })
    expect(second).toMatchObject({ status: 'retry_scheduled', reason: 'awaiting_confirmation' })
    expect(fetch.mock.calls[2][0]).toBe(`${BASE}/persons/late-uuid/?delete_events=true`)

    // The scheduled follow-up must find the person absent twice again.
    const queued = await scheduledJobs(t)
    expect(queued.map((job) => job.args)).toContainEqual({
      distinctId: userId,
      attempt: 3,
      deleteRequested: true,
    })
    const third = await t.action(internal.telemetry.deletePostHogPerson, queued[1].args)
    expect(third).toMatchObject({ status: 'retry_scheduled', reason: 'awaiting_recheck' })
    const fourth = await t.action(internal.telemetry.deletePostHogPerson, {
      distinctId: userId,
      attempt: 4,
      deleteRequested: true,
      absentOnce: true,
    })
    expect(fourth).toEqual({ status: 'confirmed', deleteRequested: true, attempt: 4 })
  })

  it.each([
    ['a person without an id', { results: [{ distinct_ids: ['x'] }] }],
    ['a null person id', { results: [{ id: null, distinct_ids: ['x'] }] }],
    ['an empty person id', { results: [{ id: '  ', distinct_ids: ['x'] }] }],
    ['an object person id', { results: [{ id: { v: 1 }, distinct_ids: ['x'] }] }],
    ['a non-finite person id', { results: [{ id: Number.NaN, distinct_ids: ['x'] }] }],
    ['missing distinct_ids', { results: [{ id: 1 }] }],
    ['distinct_ids that is not an array', { results: [{ id: 1, distinct_ids: 'x' }] }],
    ['distinct_ids with a non-string', { results: [{ id: 1, distinct_ids: [7] }] }],
    ['a null person', { results: [null] }],
    ['a non-object body', 'not json'],
    ['a null body', null],
    ['a next page on another host', { results: [], next: 'https://evil.example/persons/' }],
    ['a next that is not a string', { results: [], next: 42 }],
  ])('never confirms a 200 lookup with %s: it retries as malformed', async (_case, body) => {
    configure()
    const { t, userId } = await setup()
    const fetch = mockFetch(respond(200, body), respond(200, body))

    for (const absentOnce of [false, true]) {
      const result = await t.action(internal.telemetry.deletePostHogPerson, {
        distinctId: userId,
        absentOnce,
      })
      expect(result).toMatchObject({ status: 'retry_scheduled', reason: 'lookup_malformed' })
    }
    // Same-origin rule: the evil host is never fetched with our key.
    expect(fetch.mock.calls.every(([url]) => String(url).startsWith(BASE))).toBe(true)
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'DELETE')).toEqual([])
  })

  it('retries when the body cannot be parsed', async () => {
    configure()
    const { t, userId } = await setup()
    mockFetch({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('bad json')
      },
    })

    const result = await t.action(internal.telemetry.deletePostHogPerson, {
      distinctId: userId,
      absentOnce: true,
    })

    expect(result).toMatchObject({ status: 'retry_scheduled', reason: 'lookup_malformed' })
  })

  it('reads every page before it calls the athlete absent, and deletes a match on a later page', async () => {
    configure()
    const { t, userId } = await setup()
    const nextUrl = `${BASE}/persons/?distinct_id=${String(userId)}&offset=100`
    const fetch = mockFetch(
      respond(200, { results: [{ id: 1, distinct_ids: ['someone_else'] }], next: nextUrl }),
      respond(200, { results: [{ id: 2, distinct_ids: [String(userId)] }], next: null }),
      respond(202)
    )

    const result = await t.action(internal.telemetry.deletePostHogPerson, {
      distinctId: userId,
      absentOnce: true,
    })

    expect(result).toMatchObject({ status: 'retry_scheduled', reason: 'awaiting_confirmation' })
    expect(fetch.mock.calls[1][0]).toBe(nextUrl)
    expect(fetch.mock.calls[2][0]).toBe(`${BASE}/persons/2/?delete_events=true`)
  })

  it.each(['project', 'path', 'missing', 'wrong', 'duplicate'])(
    'refuses a changed pagination target (%s)',
    async (problem) => {
      configure()
      const { t, userId } = await setup()
      const next = new URL(`${BASE}/persons/?distinct_id=${userId}&offset=100`)
      if (problem === 'project') next.pathname = '/api/projects/54321/persons/'
      if (problem === 'path') next.pathname = '/api/projects/12345/events/'
      if (problem === 'missing') next.searchParams.delete('distinct_id')
      if (problem === 'wrong') next.searchParams.set('distinct_id', 'other')
      if (problem === 'duplicate') next.searchParams.append('distinct_id', 'other')
      const fetch = mockFetch(respond(200, { results: [], next: next.href }))
      const result = await t.action(internal.telemetry.deletePostHogPerson, {
        distinctId: userId,
        absentOnce: true,
      })
      expect(result).toMatchObject({ status: 'retry_scheduled', reason: 'lookup_malformed' })
      expect(fetch).toHaveBeenCalledTimes(1)
    }
  )

  it.each(['503', 'network', 'malformed'])(
    'requires two fresh empty lookups after a partial match (%s)',
    async (failure) => {
      configure()
      const { t, userId } = await setup()
      const next = `${BASE}/persons/?distinct_id=${userId}&offset=100`
      const results = [{ id: failure === 'malformed' ? null : 1, distinct_ids: [String(userId)] }]
      mockFetch(
        respond(200, { results, next }),
        failure === 'network' ? new Error('offline') : respond(503)
      )
      await t.action(internal.telemetry.deletePostHogPerson, {
        distinctId: userId,
        attempt: 2,
        absentOnce: true,
      })
      const [job] = await scheduledJobs(t)
      expect(job.args).toEqual({ distinctId: userId, attempt: 3, deleteRequested: false })
      mockFetch(respond(200, { results: [] }))
      const firstEmpty = await t.action(internal.telemetry.deletePostHogPerson, job.args)
      expect(firstEmpty).toMatchObject({
        status: 'retry_scheduled',
        reason: 'awaiting_recheck',
        delayMs: POSTHOG_DELETION_RECHECK_DELAY_MS,
      })
    }
  )

  it('does not confirm when a later page fails', async () => {
    configure()
    const { t, userId } = await setup()
    mockFetch(
      respond(200, { results: [], next: `${BASE}/persons/?distinct_id=${userId}&offset=100` }),
      respond(503)
    )

    const result = await t.action(internal.telemetry.deletePostHogPerson, {
      distinctId: userId,
      absentOnce: true,
    })

    expect(result).toMatchObject({ status: 'retry_scheduled', reason: 'lookup_failed' })
  })

  it('calls the lookup malformed past the page cap instead of confirming', async () => {
    configure()
    const { t, userId } = await setup()
    const page = respond(200, {
      results: [],
      next: `${BASE}/persons/?distinct_id=${userId}&offset=100`,
    })
    const fetch = jest.fn(async () => page)
    global.fetch = fetch as unknown as typeof globalThis.fetch

    const result = await t.action(internal.telemetry.deletePostHogPerson, {
      distinctId: userId,
      absentOnce: true,
    })

    expect(result).toMatchObject({ status: 'retry_scheduled', reason: 'lookup_malformed' })
    expect(fetch).toHaveBeenCalledTimes(POSTHOG_LOOKUP_MAX_PAGES)
  })

  it('keeps absentOnce across a failed recheck, so a later empty lookup confirms', async () => {
    configure()
    const { t, userId } = await setup()
    mockFetch(respond(503))

    await t.action(internal.telemetry.deletePostHogPerson, {
      distinctId: userId,
      attempt: 2,
      absentOnce: true,
    })

    expect(await scheduledJobs(t)).toEqual([
      {
        name: 'telemetry:deletePostHogPerson',
        args: { distinctId: userId, attempt: 3, deleteRequested: false, absentOnce: true },
      },
    ])
  })

  it('treats a 202 DELETE as accepted and confirms only after a later lookup', async () => {
    configure()
    const { t, userId } = await setup()
    const fetch = mockFetch(
      respond(200, {
        results: [
          { id: 9876, distinct_ids: [String(userId)] },
          { id: 9999, distinct_ids: ['unrelated_person'] },
        ],
      }),
      respond(202)
    )

    const first = await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })

    expect(first).toEqual({
      status: 'retry_scheduled',
      reason: 'awaiting_confirmation',
      attempt: 1,
      nextAttempt: 2,
      delayMs: POSTHOG_DELETION_RETRY_DELAYS_MS[0],
    })
    expect(fetch.mock.calls[0][0]).toBe(
      `${BASE}/persons/?distinct_id=${encodeURIComponent(String(userId))}`
    )
    expect(fetch.mock.calls[1][0]).toBe(`${BASE}/persons/9876/?delete_events=true`)
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: 'DELETE' })
    expect(await scheduledJobs(t)).toEqual([
      {
        name: 'telemetry:deletePostHogPerson',
        args: { distinctId: userId, attempt: 2, deleteRequested: true },
      },
    ])
    expect(warn).not.toHaveBeenCalled()
  })

  it('confirms with deleteRequested only after two empty lookups', async () => {
    configure()
    const { t, userId } = await setup()
    mockFetch(
      respond(200, { results: [{ id: 9876, distinct_ids: [String(userId)] }] }),
      respond(202)
    )
    await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })

    mockFetch(respond(200, { results: [] }))
    const verify = await t.action(internal.telemetry.deletePostHogPerson, {
      distinctId: userId,
      attempt: 2,
      deleteRequested: true,
    })
    expect(verify).toMatchObject({ status: 'retry_scheduled', reason: 'awaiting_recheck' })

    mockFetch(respond(200, { results: [] }))
    const recheck = await t.action(internal.telemetry.deletePostHogPerson, {
      distinctId: userId,
      attempt: 3,
      deleteRequested: true,
      absentOnce: true,
    })

    expect(recheck).toEqual({ status: 'confirmed', deleteRequested: true, attempt: 3 })
  })

  it('reissues the DELETE while the person is still listed, then gives up as unconfirmed', async () => {
    configure()
    const { t, userId } = await setup()
    const listed = respond(200, { results: [{ id: 9876, distinct_ids: [String(userId)] }] })
    const fetchMock = jest.fn(async (_url: string, init?: { method?: string }) =>
      init?.method === 'DELETE' ? respond(202) : listed
    )
    global.fetch = fetchMock as unknown as typeof globalThis.fetch

    await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })
    await t.finishAllScheduledFunctions(jest.runAllTimers)

    const deletes = fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE')
    expect(deletes).toHaveLength(POSTHOG_DELETION_MAX_ATTEMPTS)
    expect(error.mock.calls).toEqual([
      [
        '[Telemetry] PostHog deletion needs operator action',
        {
          distinctId: String(userId),
          reason: 'awaiting_confirmation',
          attempts: POSTHOG_DELETION_MAX_ATTEMPTS,
          deleteRequested: true,
        },
      ],
    ])
  })

  it('retries a failed DELETE', async () => {
    configure()
    const { t, userId } = await setup()
    mockFetch(
      respond(200, { results: [{ id: 9876, distinct_ids: [String(userId)] }] }),
      respond(500)
    )

    const result = await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })

    expect(result).toMatchObject({
      status: 'retry_scheduled',
      reason: 'delete_failed',
      httpStatus: 500,
    })
    expect(await scheduledJobs(t)).toEqual([
      {
        name: 'telemetry:deletePostHogPerson',
        args: { distinctId: userId, attempt: 2, deleteRequested: false },
      },
    ])
  })

  it.each(['lookup', 'body', 'delete', 'last attempt'])(
    'bounds stalled requests with one deadline per attempt (%s)',
    async (stage) => {
      configure()
      const { t, userId } = await setup()
      let started!: () => void
      const waiting = new Promise<void>((resolve) => {
        started = resolve
      })
      // Ignore cancellation to exercise the deadline even when a body or
      // transport doesn't reject on abort.
      const stall = () => {
        started()
        return new Promise<never>(() => {})
      }
      const fetch = mockFetch()
      if (stage === 'body') {
        fetch.mockResolvedValueOnce({ ok: true, status: 200, json: stall })
      } else if (stage === 'delete') {
        fetch.mockImplementationOnce(async () => {
          jest.advanceTimersByTime(10_000)
          return respond(200, { results: [{ id: 1, distinct_ids: [String(userId)] }] })
        })
        fetch.mockImplementationOnce(stall)
      } else {
        fetch.mockImplementationOnce(stall)
      }
      const last = stage === 'last attempt'
      const result = t.action(internal.telemetry.deletePostHogPerson, {
        distinctId: userId,
        attempt: last ? POSTHOG_DELETION_MAX_ATTEMPTS : 1,
      })
      await waiting
      const signal = fetch.mock.calls[0][1].signal
      expect(signal).toBeDefined()
      expect(fetch.mock.calls.at(-1)?.[1].signal).toBe(signal)
      jest.advanceTimersByTime(
        POSTHOG_DELETION_REQUEST_BUDGET_MS - (stage === 'delete' ? 10_000 : 0) - 1
      )
      expect(signal.aborted).toBe(false)
      jest.advanceTimersByTime(1)
      expect(signal.aborted).toBe(true)
      expect(await result).toMatchObject({
        status: last ? 'terminal' : 'retry_scheduled',
        reason: 'network_error',
      })
      expect(await scheduledJobs(t)).toHaveLength(last ? 0 : 1)
      expect(error).toHaveBeenCalledTimes(last ? 1 : 0)
    }
  )

  it('retries when fetch throws and logs only the error class', async () => {
    configure()
    const { t, userId } = await setup()
    mockFetch(new TypeError(`fetch failed for ${BASE} with ${API_KEY}`))

    const result = await t.action(internal.telemetry.deletePostHogPerson, { distinctId: userId })

    expect(result).toMatchObject({ status: 'retry_scheduled', reason: 'network_error' })
    const logged = JSON.stringify(warn.mock.calls)
    expect(logged).toContain('TypeError')
    expect(logged).not.toContain(API_KEY)
    expect(logged).not.toContain('posthog.com')
  })

  it('rejects empty or non-users IDs with zero HTTP requests (S6)', async () => {
    configure()
    const fetch = mockFetch()
    const { t } = await setup()

    await expect(
      t.action(internal.telemetry.deletePostHogPerson, { distinctId: '' as Id<'users'> })
    ).rejects.toThrow()
    expect(fetch).not.toHaveBeenCalled()
  })
})
