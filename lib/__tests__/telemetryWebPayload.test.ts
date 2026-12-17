import type { CaptureResult, PostHog } from 'posthog-js'
import { AnalyticsService } from '../analytics'
import { sanitizePostHogProperties } from '../telemetryPayload'
import { scrubWebPostHogPayload } from '../telemetryWebPayload'

const syntheticDynamicUrl =
  'https://app.wanderfit.app/workout/execute/jh7123456789abcdef0123456789abcd?email=kid@example.com&token=secret-token&utm_campaign=secret-campaign&gclid=secret-click#secret-fragment'
const syntheticReferrer = 'https://mail.example.com/invite?email=parent@example.com'

describe('Web PostHog transport & payload scrubbing (S1, S2, S4)', () => {
  const localStorageWrites: Array<[string, string]> = []
  const memoryStore = new Map<string, string>()

  const fakeLocalStorage = {
    getItem: (k: string) => memoryStore.get(k) ?? null,
    setItem: (k: string, v: string) => {
      localStorageWrites.push([k, v])
      memoryStore.set(k, v)
    },
    removeItem: (k: string) => {
      memoryStore.delete(k)
    },
    clear: () => {
      memoryStore.clear()
    },
    key: () => null,
    length: 0,
  }

  let client: PostHog | undefined
  const mockFetch = jest.fn()
  const sendBeacon = jest.fn(() => true)
  const events = new EventTarget()
  const location = new URL(syntheticDynamicUrl)
  const browser = {
    location,
    document: {
      URL: location.href,
      location,
      referrer: syntheticReferrer,
      cookie: '',
      title: 'WanderFit',
      addEventListener: () => {},
      removeEventListener: () => {},
      createElement: () => new URL(location.href),
    },
    screen: { width: 1280, height: 720 },
    navigator: {
      userAgent: 'Mozilla/5.0 TestBrowser',
      language: 'en-US',
      onLine: false,
      sendBeacon,
    },
    localStorage: fakeLocalStorage,
    sessionStorage: fakeLocalStorage,
    fetch: mockFetch,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  }
  const globals = { window: browser, ...browser }
  const previous = Object.getOwnPropertyDescriptors(globalThis)
  const config = { apiKey: 'phc_test_web_key', host: 'https://analytics.invalid' }

  beforeEach(() => {
    jest.useFakeTimers()
    memoryStore.clear()
    localStorageWrites.length = 0
    sendBeacon.mockClear()
    mockFetch.mockReset().mockImplementation(async () => new Response('{}', { status: 200 }))
    for (const [key, value] of Object.entries(globals)) {
      Object.defineProperty(globalThis, key, { configurable: true, value, writable: true })
    }
  })

  afterEach(async () => {
    // PostHog stores in-memory identity at module scope, keyed by project.
    // Shutdown alone leaves it available to the next instance in this process.
    client?.reset({ resetDeviceID: true })
    await client?.shutdown()
    client = undefined
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key])
      else Reflect.deleteProperty(globalThis, key)
    }
    jest.restoreAllMocks()
    jest.clearAllTimers()
    jest.useRealTimers()
    expect(sendBeacon).not.toHaveBeenCalled()
  })

  async function setup() {
    // PostHog caches location, document and fetch when its module is evaluated.
    const { PostHog } = await import('posthog-js')
    const { createWebPostHogTransport } = await import('../telemetryTransport.web')
    client = new PostHog()
    const transport = createWebPostHogTransport(client, config)
    return { sdk: client, transport }
  }

  function sentEvents(): CaptureResult[] {
    return mockFetch.mock.calls.map(([url, options]) => {
      expect(url).toBe(config.host + '/e/')
      expect(options).toMatchObject({
        method: 'POST',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      const body = JSON.parse(options.body)
      expect(body.api_key).toBe(config.apiKey)
      expect(body.batch).toHaveLength(1)
      return body.batch[0]
    })
  }

  it('filters real SDK session entry data and rotates identity across account changes', async () => {
    const { sdk, transport } = await setup()
    // Observe both sides of the production filter. A missing browser environment
    // used to let this test pass without the SDK adding any session entry fields.
    const rawSessionEntries: unknown[] = []
    const filter = sdk.config.before_send
    if (typeof filter !== 'function') throw new Error('Missing PostHog payload filter')
    sdk.set_config({
      before_send: (event) => {
        rawSessionEntries.push(event?.properties?.$session_entry_url)
        return filter(event)
      },
    })

    transport.optOut()
    transport.capture('workout_opened', { phase: 'GPP' })
    transport.optIn()
    transport.identify('k17athlete123')
    transport.capture('workout_opened', { phase: 'GPP', week: 1, day: 1 })
    transport.reset()
    transport.capture('$screen', { screen_name: '/(first-run)/sport' })
    transport.identify('syntheticB')

    // The SDK briefly writes fixed storage support probes, even in memory mode.
    // No identity, event or consent data may ever be written.
    expect(
      localStorageWrites.filter(
        ([key, value]) =>
          !(key === '__mplssupport__' && value === '"xyz"') && !(key === 'test' && value === 'test')
      )
    ).toEqual([])
    expect(mockFetch).toHaveBeenCalledTimes(4)
    const observedPayloads = sentEvents()
    expect(rawSessionEntries).toHaveLength(4)
    for (const url of rawSessionEntries) expect(url).toContain('secret-token')
    expect(memoryStore.size).toBe(0)

    const eventNames = observedPayloads.map((p) => p.event)
    expect(eventNames).toEqual(['$identify', 'workout_opened', '$screen', '$identify'])
    expect(observedPayloads[0].properties).toMatchObject({
      distinct_id: 'k17athlete123',
      token: 'phc_test_web_key',
      $anon_distinct_id: expect.any(String),
      $session_id: expect.any(String),
      $geoip_disable: true,
    })
    expect(observedPayloads[1].properties).toMatchObject({
      distinct_id: 'k17athlete123',
      phase: 'GPP',
      week: 1,
      day: 1,
      $geoip_disable: true,
    })

    const [first, , anonymous, second] = observedPayloads.map((item) => item.properties)
    expect(anonymous.screen_name).toBe('/(first-run)/sport')
    expect(anonymous.distinct_id).toEqual(expect.any(String))
    expect(anonymous.distinct_id).not.toBe(first.distinct_id)
    expect(anonymous.$session_id).not.toBe(first.$session_id)
    expect(anonymous.$device_id).not.toBe(first.$device_id)
    expect(anonymous.$window_id).not.toBe(first.$window_id)
    expect(second.distinct_id).toBe('syntheticB')
    expect(second.$anon_distinct_id).toBe(anonymous.distinct_id)
    expect(second.$session_id).toBe(anonymous.$session_id)

    // S1: Final outgoing payloads contain ZERO raw IDs, query strings, referrers, or $set_once
    const serialized = JSON.stringify(observedPayloads)
    expect(serialized).not.toContain('jh7123456789abcdef0123456789abcd')
    expect(serialized).not.toContain('kid@example.com')
    expect(serialized).not.toContain('parent@example.com')
    expect(serialized).not.toContain('mail.example.com')
    expect(serialized).not.toContain('secret-')
    expect(serialized).not.toContain('$session_entry_')
    expect(serialized).not.toContain('$set')
    expect(serialized).not.toContain('$current_url')
    expect(serialized).not.toContain('$pathname')
    expect(serialized).not.toContain('$referrer')

    expect(sdk.config).toMatchObject({
      persistence: 'memory',
      disable_session_recording: true,
      disable_external_dependency_loading: true,
      advanced_disable_flags: true,
      advanced_disable_feature_flags: true,
      capture_performance: false,
      enable_recording_console_log: false,
      save_referrer: false,
      save_campaign_params: false,
      disable_capture_url_hashes: true,
    })
    expect(sdk.config.get_current_url?.(syntheticDynamicUrl)).toBe(
      'https://app.wanderfit.app/workout/execute/[id]'
    )
  })

  it.each([false, true])(
    'discards HTTP 503 retries on withdrawal (opted back in: %p)',
    async (resume) => {
      const { transport } = await setup()
      mockFetch.mockResolvedValueOnce(new Response('{}', { status: 503 }))
      transport.capture('workout_opened', { phase: 'GPP' })
      // Let the SDK process the error while consent is still granted.
      await new Promise<void>((resolve) => setImmediate(resolve))
      expect(mockFetch).toHaveBeenCalledTimes(1)
      const [failed] = sentEvents()
      expect(failed.uuid).toEqual(expect.any(String))
      transport.reset()
      transport.optOut()
      transport.capture('workout_opened')
      expect(mockFetch.mock.calls[0][1].signal.aborted).toBe(true)
      if (resume) transport.optIn()
      // Reconnect well past the SDK's jittered retry deadline.
      jest.setSystemTime(Date.now() + 60_000)
      events.dispatchEvent(new Event('online'))
      await new Promise<void>((resolve) => setImmediate(resolve))
      expect(mockFetch).toHaveBeenCalledTimes(1)
      if (resume) {
        transport.capture('workout_completed')
        const sent = sentEvents()
        expect(sent.map((item) => item.event)).toEqual(['workout_opened', 'workout_completed'])
        expect(sent[1].uuid).not.toBe(failed.uuid)
        expect(mockFetch.mock.calls[1][1].signal.aborted).toBe(false)
      }
    }
  )

  it('aborts pending dispatch and ignores late failures after consent is restored', async () => {
    const { transport, sdk } = await setup()
    let fail!: (response: Response) => void
    mockFetch.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        fail = resolve
      })
    )
    transport.capture('workout_opened')
    transport.reset()
    transport.optOut()
    sdk.capture('workout_opened')
    transport.optIn()
    fail(new Response('{}', { status: 503 }))
    await new Promise<void>((resolve) => setImmediate(resolve))
    jest.setSystemTime(Date.now() + 60_000)
    events.dispatchEvent(new Event('online'))
    await new Promise<void>((resolve) => setImmediate(resolve))
    expect(mockFetch).toHaveBeenCalledTimes(1)
    expect(mockFetch.mock.calls[0][1].signal.aborted).toBe(true)
  })

  it('keeps setup events with their own account without ever sending Clerk IDs', async () => {
    const { transport } = await setup()
    const analytics = new AnalyticsService({
      getApiKey: () => config.apiKey,
      transportFactory: () => transport,
    })
    analytics.syncIdentity(null, false, 'clerk-A')
    analytics.trackFirstRunStepAdvanced({ step: 'about', step_index: 4, age_group: '14-17' })
    analytics.syncIdentity(null, false, null)
    analytics.syncIdentity(null, false, 'clerk-B')
    analytics.trackFirstRunStepViewed({ step: 'sport', step_index: 1 })
    analytics.syncIdentity('syntheticB', false, 'clerk-B')
    await new Promise<void>((resolve) => setImmediate(resolve))
    const sent = sentEvents()
    expect(sent.map((item) => item.event)).toEqual([
      'first_run_step_advanced',
      'first_run_step_viewed',
      '$identify',
    ])
    const [first, second, identified] = sent.map((item) => item.properties)
    expect(first.age_group).toBe('14-17')
    expect(first.distinct_id).not.toBe(second.distinct_id)
    expect(first.$device_id).not.toBe(second.$device_id)
    expect(first.$session_id).not.toBe(second.$session_id)
    expect(identified.distinct_id).toBe('syntheticB')
    expect(identified.$anon_distinct_id).toBe(second.distinct_id)
    expect(identified.$session_id).toBe(second.$session_id)
    expect(JSON.stringify(mockFetch.mock.calls)).not.toContain('clerk-')
  })

  it('cannot start recording or emit snapshots through the SDK', async () => {
    const { sdk, transport } = await setup()
    const record = jest.spyOn(sdk, 'startSessionRecording')
    transport.startSessionRecording()
    sdk.capture('$snapshot', {
      $snapshot_data: [{ data: { node: { attributes: { src: syntheticDynamicUrl } } } }],
    })
    expect(record).not.toHaveBeenCalled()
    expect(transport.supportsSessionReplay).toBe(false)
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('keeps only the transport fields and approved product properties, even on $identify', () => {
    const state = { optedOut: false }
    const event: CaptureResult = {
      uuid: 'synthetic-event',
      event: '$identify',
      $set: { email: 'synthetic@example.com' },
      $set_once: { $initial_current_url: syntheticDynamicUrl },
      properties: {
        distinct_id: 'syntheticA',
        $session_entry_custom: syntheticDynamicUrl,
        utm_source: 'secret-campaign',
        gclid: 'secret-click',
        token: 'secret-token',
        $set: { name: 'synthetic' },
        $set_once: { $initial_referrer: syntheticReferrer },
        $snapshot_data: [{ href: syntheticDynamicUrl }],
        $geoip_disable: false,
      },
    }
    expect(scrubWebPostHogPayload(event, state)).toEqual({
      uuid: 'synthetic-event',
      event: '$identify',
      properties: { distinct_id: 'syntheticA', $geoip_disable: true },
    })
    expect(scrubWebPostHogPayload(event, { ...state, optedOut: true })).toBeNull()
    for (const name of ['$opt_in', '$opt_out', '$exception', '$autocapture']) {
      expect(scrubWebPostHogPayload({ ...event, event: name }, state)).toBeNull()
    }
  })

  it('rejects all snapshots, including deeply nested URLs, even with a stale replay grant', () => {
    const state = { optedOut: false, recordingAllowed: true }
    const properties = {
      $snapshot_data: [
        { data: { node: { childNodes: [{ attributes: { href: syntheticDynamicUrl } }] } } },
      ],
      $snapshot_bytes: 10,
    }
    expect(sanitizePostHogProperties('$snapshot', properties)).toBeNull()
    expect(
      scrubWebPostHogPayload({ uuid: 'synthetic-event', event: '$snapshot', properties }, state)
    ).toBeNull()
  })
})
