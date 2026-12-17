import PostHog, { PostHogPersistedProperty } from 'posthog-react-native'
import { createTelemetryTransport } from '../../lib/telemetryTransport.native'

const config = { apiKey: 'phc_test_native_key', host: 'https://analytics.invalid' }

// Exercise the installed SDK, including its timers and automatic network requests.
// Only the normal Jest no-op guard is bypassed, after fetch has been intercepted.
function createTransport(defaultOptOut = false) {
  const workerId = process.env.JEST_WORKER_ID
  delete process.env.JEST_WORKER_ID
  try {
    const transport = createTelemetryTransport({ ...config, defaultOptOut })
    expect(transport.isActive).toBe(true)
    expect(transport.supportsSessionReplay).toBe(false)
    return transport
  } finally {
    if (workerId !== undefined) process.env.JEST_WORKER_ID = workerId
  }
}

describe('Native PostHog transport', () => {
  const fetchMock = jest.fn()
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.useFakeTimers()
    fetchMock.mockReset().mockResolvedValue({
      status: 200,
      json: async () => ({}),
      text: async () => '{}',
    })
    global.fetch = fetchMock
  })

  afterEach(() => {
    jest.clearAllTimers()
    jest.useRealTimers()
    jest.restoreAllMocks()
    global.fetch = originalFetch
  })

  it('makes no requests on opted-out init, identify, capture or reset', async () => {
    const transport = createTransport(true)
    transport.identify('syntheticA')
    transport.capture('workout_opened')
    transport.reset()
    transport.capture('workout_opened')
    expect(transport.getSessionId()).toBeUndefined()
    await jest.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends only consented events, with no flags, remote config, GeoIP or identity carryover', async () => {
    const transport = createTransport()
    await jest.advanceTimersByTimeAsync(1)
    expect(fetchMock).not.toHaveBeenCalled()
    transport.identify('syntheticA')
    transport.capture('workout_opened', {
      phase: 'GPP',
      email: 'synthetic@example.com',
      $session_entry_url: 'https://example.com/secret',
    })
    const firstSession = transport.getSessionId()
    expect(firstSession).toBeTruthy()
    await jest.advanceTimersByTimeAsync(15_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      config.host + '/batch/',
      expect.objectContaining({ method: 'POST' })
    )
    const first = JSON.parse(fetchMock.mock.calls[0][1].body).batch
    expect(first).toMatchObject([
      {
        event: '$identify',
        distinct_id: 'syntheticA',
        properties: { $session_id: firstSession, $geoip_disable: true },
      },
      {
        event: 'workout_opened',
        distinct_id: 'syntheticA',
        properties: { phase: 'GPP', $geoip_disable: true },
      },
    ])
    expect(JSON.stringify(first)).not.toContain('$set')
    expect(JSON.stringify(first)).not.toContain('example.com')

    transport.reset()
    transport.capture('first_run_step_viewed', { step: 'sport', step_index: 1 })
    transport.identify('syntheticB')
    await jest.advanceTimersByTimeAsync(15_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const second = JSON.parse(fetchMock.mock.calls[1][1].body).batch
    expect(second.map((item: { event: string }) => item.event)).toEqual([
      'first_run_step_viewed',
      '$identify',
    ])
    expect(second[0].distinct_id).toEqual(expect.any(String))
    expect(second[0].distinct_id).not.toBe(first[0].properties.$anon_distinct_id)
    expect(second[1].distinct_id).toBe('syntheticB')
    expect(second[1].properties.$anon_distinct_id).toBe(second[0].distinct_id)
    expect(JSON.stringify(second)).not.toContain('syntheticA')
    expect(JSON.stringify(second)).not.toContain(firstSession)
  })

  it('discards queued events on opt-out, even if reset and opt-in follow', async () => {
    const transport = createTransport()
    transport.identify('syntheticA')
    transport.capture('workout_opened')
    transport.optOut()
    transport.reset()
    transport.identify('syntheticB')
    await jest.advanceTimersByTimeAsync(15_000)
    transport.optIn()
    await jest.advanceTimersByTimeAsync(15_000)
    expect(fetchMock).not.toHaveBeenCalled()
    transport.capture('first_run_step_viewed')
    await jest.advanceTimersByTimeAsync(15_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const payload = fetchMock.mock.calls[0][1].body
    expect(JSON.parse(payload).batch).toMatchObject([{ event: 'first_run_step_viewed' }])
    expect(payload).not.toContain('syntheticA')
    expect(payload).not.toContain('syntheticB')
  })

  it('never hands oversized snapshots back to the native SDK for split retries', async () => {
    const transport = createTransport()
    fetchMock.mockResolvedValueOnce({ status: 413, text: async () => '' })
    transport.identify('earlier')
    transport.capture('workout_opened')
    await jest.advanceTimersByTimeAsync(30_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    transport.capture('workout_completed')
    await jest.advanceTimersByTimeAsync(15_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).batch).toMatchObject([
      { event: 'workout_completed' },
    ])
  })

  it('discards a late 413 before the SDK can retry an old batch after re-enabling', async () => {
    const transport = createTransport()
    let rejectBatch!: () => void
    fetchMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          rejectBatch = () => resolve({ status: 413, text: async () => '' })
        })
    )
    transport.identify('earlier')
    transport.capture('workout_opened')
    await jest.advanceTimersByTimeAsync(15_000)
    transport.optOut()
    transport.optIn()
    rejectBatch()
    await jest.advanceTimersByTimeAsync(15_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    transport.capture('workout_completed')
    await jest.advanceTimersByTimeAsync(15_000)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).batch).toMatchObject([
      { event: 'workout_completed' },
    ])
  })

  it('invalidates the remaining snapshot between batches of an active SDK flush', async () => {
    const transport = createTransport()
    const persist = PostHog.prototype.setPersistedProperty
    let discarded = false
    jest.spyOn(PostHog.prototype, 'setPersistedProperty').mockImplementation(function (
      this: PostHog,
      key,
      value
    ) {
      persist.call(this, key, value)
      // The SDK has written back the remaining 20 events but still holds
      // its own snapshot until the next batch dispatch.
      if (
        !discarded &&
        key === PostHogPersistedProperty.Queue &&
        Array.isArray(value) &&
        value.length === 20 &&
        fetchMock.mock.calls.length === 1
      ) {
        discarded = true
        transport.discardPending()
        transport.reset()
        transport.identify('next-athlete')
      }
    })
    transport.identify('deleted')
    for (let i = 1; i < 120; i++) transport.capture('workout_opened')
    await jest.advanceTimersByTimeAsync(60_000)
    expect(discarded).toBe(true)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).batch).toHaveLength(100)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).batch).toMatchObject([
      { event: '$identify', distinct_id: 'next-athlete' },
    ])
  })

  it('drops a threshold flush across deletion while preserving the next athlete', async () => {
    const transport = createTransport()
    transport.identify('deleted')
    for (let i = 1; i < 20; i++) transport.capture('workout_opened')
    transport.discardPending()
    transport.reset()
    transport.identify('next-athlete')
    await jest.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).batch).toMatchObject([
      { event: '$identify', distinct_id: 'next-athlete' },
    ])
  })

  it('drops a queued identification after account deletion, though consent stays on', async () => {
    const transport = createTransport()
    transport.identify('syntheticDeleted')
    transport.capture('workout_opened')
    // AnalyticsService.forgetDeletedAccount: discard, then the ordinary reset.
    transport.discardPending()
    transport.reset()
    await jest.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).not.toHaveBeenCalled()

    transport.capture('first_run_step_viewed')
    await jest.advanceTimersByTimeAsync(15_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][1].body).not.toContain('syntheticDeleted')
  })

  it.each([413, 503])('does not retry a failed batch after opt-out (HTTP %i)', async (status) => {
    const transport = createTransport()
    // The SDK logs the simulated HTTP error when it abandons the flush.
    jest.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockImplementationOnce(async () => {
      transport.optOut()
      return { status, text: async () => '' }
    })
    transport.identify('syntheticA')
    transport.capture('workout_opened')
    await jest.advanceTimersByTimeAsync(60_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(config.host + '/batch/')
  })
})
