import { AnalyticsService } from '../analytics'
import type { TelemetryTransport } from '../telemetryTypes'

function createMockTransport(overrides?: Partial<TelemetryTransport>) {
  const calls = {
    capture: [] as Array<{ event: string; properties?: Record<string, unknown> }>,
    identify: [] as string[],
    reset: 0,
    discardPending: 0,
    optOut: 0,
    optIn: 0,
    startSessionRecording: 0,
    stopSessionRecording: 0,
  }

  const transport: TelemetryTransport = {
    isActive: true,
    supportsSessionReplay: true,
    capture: (event, properties) => {
      calls.capture.push({ event, properties })
    },
    identify: (distinctId) => {
      calls.identify.push(distinctId)
    },
    reset: () => {
      calls.reset += 1
    },
    discardPending: () => {
      calls.discardPending += 1
    },
    optOut: () => {
      calls.optOut += 1
    },
    optIn: () => {
      calls.optIn += 1
    },
    getSessionId: () => 'sess_test_123',
    startSessionRecording: () => {
      calls.startSessionRecording += 1
    },
    stopSessionRecording: () => {
      calls.stopSessionRecording += 1
    },
    ...overrides,
  }

  return { transport, calls }
}

describe('AnalyticsService', () => {
  it('stays completely off when EXPO_PUBLIC_POSTHOG_API_KEY is unset', () => {
    const factory = jest.fn()
    const svc = new AnalyticsService({
      transportFactory: factory,
      getApiKey: () => undefined,
    })

    svc.init()
    svc.identify('user_123')
    svc.trackWorkoutOpened({
      phase: 'GPP',
      week: 1,
      day: 1,
      intensity: 'Moderate',
      is_redo: false,
      has_custom_order: false,
    })

    expect(factory).not.toHaveBeenCalled()
    expect(svc.isActive()).toBe(false)
    expect(svc.getSessionId()).toBeUndefined()
  })

  it('identifies strictly by opaque Convex userId with zero traits and respects opt-out', () => {
    const { transport, calls } = createMockTransport()
    const svc = new AnalyticsService({
      transportFactory: () => transport,
      getApiKey: () => 'phc_test_key',
    })

    svc.setRuntimeContext({ platform: 'ios', app_version: '1.0.0' })
    svc.init()
    svc.identify('k17abc123')
    svc.identify('k17abc123') // deduped

    expect(calls.identify).toEqual(['k17abc123'])
    expect(svc.getSessionId()).toBe('sess_test_123')

    // Opt out stops events and hides session ID
    svc.setOptOut(true)
    expect(calls.optOut).toBe(1)
    expect(svc.getSessionId()).toBeUndefined()

    svc.trackFeedbackSubmitted({ kind: 'rating', stars: 5 })
    expect(calls.capture).toEqual([])
  })

  it('drops unsent events before it forgets a deleted account, keeping consent as it was', () => {
    const order: string[] = []
    const { transport, calls } = createMockTransport({
      discardPending: () => order.push('discardPending'),
      reset: () => order.push('reset'),
    })
    const svc = new AnalyticsService({
      transportFactory: () => transport,
      getApiKey: () => 'phc_test_key',
    })
    svc.syncIdentity('k17deleted', false, 'clerk_deleted')
    expect(calls.identify).toEqual(['k17deleted'])

    svc.forgetDeletedAccount()

    expect(order).toEqual(['discardPending', 'reset'])
    expect(calls.optOut).toBe(0)
    // A new account on the same device is identified afresh.
    svc.syncIdentity('k17next', false, 'clerk_next')
    expect(calls.identify).toEqual(['k17deleted', 'k17next'])
  })

  it('defers explicit initialization while opted out and discards anonymous sessions on withdrawal', () => {
    const { transport, calls } = createMockTransport()
    const factory = jest.fn(() => transport)
    const svc = new AnalyticsService({
      transportFactory: factory,
      getApiKey: () => 'phc_test_key',
    })

    svc.setOptOut(true)
    svc.init()
    expect(factory).not.toHaveBeenCalled()
    svc.syncIdentity(null, false, 'clerk-A')
    expect(factory).toHaveBeenCalledTimes(1)
    svc.track('first_run_step_viewed')
    svc.setOptOut(true)
    svc.setOptOut(true)
    expect(calls.reset).toBe(1)
    expect(calls.optOut).toBe(1)
    expect(svc.getSessionId()).toBeUndefined()

    svc.syncIdentity('syntheticB', false, 'clerk-B')
    expect(calls.optIn).toBe(1)
    expect(calls.identify).toEqual(['syntheticB'])
  })

  it('re-applies opt-out immediately after reset() on sign-out', () => {
    const { transport, calls } = createMockTransport()
    const order: string[] = []
    transport.reset = () => {
      calls.reset += 1
      order.push('reset')
    }
    transport.optOut = () => {
      calls.optOut += 1
      order.push('optOut')
    }

    const svc = new AnalyticsService({
      transportFactory: () => transport,
      getApiKey: () => 'phc_test_key',
    })

    svc.init()
    svc.setOptOut(true)
    order.length = 0

    svc.reset({ keepOptOut: true })

    expect(order).toEqual(['reset', 'optOut'])
    expect(svc.isOptedOut()).toBe(true)
  })

  it('dedupes screen views on normalized route patterns and never leaks raw IDs', () => {
    const { transport, calls } = createMockTransport()
    const svc = new AnalyticsService({
      transportFactory: () => transport,
      getApiKey: () => 'phc_test_key',
    })

    svc.setRuntimeContext({ platform: 'web', app_version: '1.0.0' })
    svc.init()

    svc.trackScreen(['(athlete)', 'workout', 'execute', 'jh7123456789abcdef0123456789abcd'])
    svc.trackScreen(['(athlete)', 'workout', 'execute', 'jh7999999999abcdef0123456789abcd'])
    svc.trackScreen(['(athlete)', 'program'])

    expect(calls.capture).toEqual([
      {
        event: '$screen',
        properties: {
          platform: 'web',
          app_version: '1.0.0',
          screen_name: '/(athlete)/workout/execute/[id]',
        },
      },
      {
        event: '$screen',
        properties: {
          platform: 'web',
          app_version: '1.0.0',
          screen_name: '/(athlete)/program',
        },
      },
    ])
  })

  it('rotates only on exit or switch from an authenticated setup account', () => {
    const { transport, calls } = createMockTransport()
    const svc = new AnalyticsService({
      transportFactory: () => transport,
      getApiKey: () => 'phc_test_key',
    })
    svc.syncIdentity(null, false, null)
    svc.syncIdentity(null, false, 'clerk-A')
    svc.setCaptureReady(false)
    svc.syncIdentity(null, false, 'clerk-A')
    expect(calls.reset).toBe(0)
    const beforeSwitch = svc.capturePeriod
    svc.syncIdentity(null, false, 'clerk-B')
    expect(svc.capturePeriod).not.toBe(beforeSwitch)
    expect(calls.reset).toBe(1)
    svc.syncIdentity(null, false, null)
    expect(calls.reset).toBe(2)
    svc.syncIdentity(null, false, 'clerk-C')
    svc.syncIdentity('syntheticC', false, 'clerk-C')
    expect(calls.reset).toBe(2)
    expect(calls.identify).toEqual(['syntheticC'])
    const beforeWithdrawal = svc.capturePeriod
    svc.setOptOut(true)
    expect(svc.capturePeriod).toBeNull()
    svc.setOptOut(false)
    expect(svc.capturePeriod).not.toBe(beforeWithdrawal)
    expect(calls.startSessionRecording).toBe(0)
  })

  it('restores the same identity only after all pending opt-outs fail', () => {
    const { transport, calls } = createMockTransport()
    const svc = new AnalyticsService({ transportFactory: () => transport, getApiKey: () => 'test' })
    svc.syncIdentity('A', false, 'clerk-A')
    const before = svc.capturePeriod
    const fail = svc.pauseForOptOut()
    svc.syncIdentity('A', false, 'clerk-A')
    const failAgain = svc.pauseForOptOut()
    fail('failed')
    expect(svc.capturePeriod).toBeNull()
    failAgain('failed')
    expect(svc.capturePeriod).not.toBeNull()
    expect(svc.capturePeriod).not.toBe(before)
    expect(calls.identify).toEqual(['A', 'A'])
  })

  it.each([
    ['A', true, 'clerk-A'],
    ['B', true, 'clerk-B'],
    ['B', false, 'clerk-B'],
    [null, true, null],
  ] as const)('ignores a late failure after sync to %s with opt-out %s', (id, out, account) => {
    const { transport, calls } = createMockTransport()
    const svc = new AnalyticsService({ transportFactory: () => transport, getApiKey: () => 'test' })
    svc.syncIdentity('A', false, 'clerk-A')
    const fail = svc.pauseForOptOut()
    svc.syncIdentity(id, out, account)
    fail('failed')
    expect(svc.isOptedOut()).toBe(out)
    expect(calls.identify).toEqual(out ? ['A'] : ['A', 'B'])
  })

  it('settles a successful pause even when the next sync skips straight to opt-in', () => {
    const { transport } = createMockTransport()
    const svc = new AnalyticsService({ transportFactory: () => transport, getApiKey: () => 'test' })
    svc.syncIdentity('A', false, 'clerk-A')
    const finish = svc.pauseForOptOut()
    finish('saved')
    expect(svc.capturePeriod).toBeNull()
    svc.syncIdentity('A', false, 'clerk-A')
    expect(svc.capturePeriod).not.toBeNull()
    svc.pauseForOptOut()('superseded')
    expect(svc.capturePeriod).not.toBeNull()
    svc.pauseForOptOut()('failed')
    expect(svc.capturePeriod).not.toBeNull()
  })

  it('keeps a successful opt-out if an overlapping save fails', () => {
    const { transport } = createMockTransport()
    const svc = new AnalyticsService({ transportFactory: () => transport, getApiKey: () => 'test' })
    svc.syncIdentity('A', false, 'clerk-A')
    const finish = svc.pauseForOptOut()
    const fail = svc.pauseForOptOut()
    finish('saved')
    fail('failed')
    expect(svc.capturePeriod).toBeNull()
  })

  it.each([true, false])(
    'uses the latest subscribed opt-out (%s) when the last save fails',
    (out) => {
      const { transport } = createMockTransport()
      const svc = new AnalyticsService({
        transportFactory: () => transport,
        getApiKey: () => 'test',
      })
      svc.syncIdentity('A', false, 'clerk-A')
      const finish = svc.pauseForOptOut()
      const fail = svc.pauseForOptOut()
      finish('saved')
      svc.syncIdentity('A', false, 'clerk-A')
      expect(svc.capturePeriod).toBeNull()
      if (out) svc.syncIdentity('A', true, 'clerk-A')
      fail('failed')
      expect(svc.isOptedOut()).toBe(out)
    }
  )

  it('emits zero-PII feedback_submitted for Thread B3 contract', () => {
    const { transport, calls } = createMockTransport()
    const svc = new AnalyticsService({
      transportFactory: () => transport,
      getApiKey: () => 'phc_test_key',
    })
    svc.setRuntimeContext({ platform: 'ios', app_version: '1.0.0' })
    svc.init()

    svc.trackFeedbackSubmitted({
      kind: 'bug_report',
      severity: 'blocking',
      source: 'workout_execute',
    })

    expect(calls.capture).toEqual([
      {
        event: 'feedback_submitted',
        properties: {
          platform: 'ios',
          app_version: '1.0.0',
          kind: 'bug_report',
          severity: 'blocking',
          source: 'workout_execute',
        },
      },
    ])
  })

  it('suppresses cold-launch screen and identify events while captureReady is false until opt-out resolves (S3)', () => {
    const { transport, calls } = createMockTransport()
    const svc = new AnalyticsService({
      transportFactory: () => transport,
      getApiKey: () => 'phc_test_key',
    })

    svc.setCaptureReady(false)
    svc.init()

    // Cold launch screen view while auth/opt-out is loading must NOT fire
    svc.trackScreen(['(athlete)', 'index'])
    expect(calls.capture).toEqual([])
    expect(svc.getSessionId()).toBeUndefined()

    // Opted-out athlete resolves: still zero events emitted
    svc.setOptOut(true)
    svc.setCaptureReady(true)
    svc.identify('user_opted_out')
    svc.trackScreen(['(athlete)', 'index'])
    expect(calls.identify).toEqual([])
    expect(calls.capture).toEqual([])

    // Signed-out / opted-in athlete resolves: capture now works
    svc.setOptOut(false)
    svc.trackScreen(['(first-run)', 'index'])
    expect(calls.capture).toEqual([
      {
        event: '$screen',
        properties: {
          screen_name: '/(first-run)/index',
        },
      },
    ])
  })

  describe('first_run_completed across sign-in (#287)', () => {
    const props = { auth_method: 'email' as const, kept_existing_program: false }
    const completions = (calls: ReturnType<typeof createMockTransport>['calls']) =>
      calls.capture.filter(({ event }) => event === 'first_run_completed')
    function signingUp() {
      const order: string[] = []
      const mock = createMockTransport({
        capture: (event) => {
          order.push(event)
          mock.calls.capture.push({ event })
        },
        identify: (id) => {
          order.push('$identify')
          mock.calls.identify.push(id)
        },
      })
      const svc = new AnalyticsService({
        transportFactory: () => mock.transport,
        getApiKey: () => 'test',
      })
      // Anonymous First Run, then the new session: auth loads and capture pauses.
      svc.syncIdentity(null, false, null)
      const period = svc.consentPeriod
      svc.setCaptureReady(false)
      return { svc, period, order, ...mock }
    }

    it('keeps the anonymous period readable while capture waits for the account', () => {
      const { svc, period } = signingUp()
      expect(svc.capturePeriod).toBeNull()
      expect(period).not.toBeNull()
      expect(svc.consentPeriod).toBe(period)
    })

    it('sends a save that finished during the pause once, when capture resumes', () => {
      const { svc, period, calls, order } = signingUp()
      svc.trackFirstRunCompleted(props, period)
      expect(completions(calls)).toEqual([])
      // needsSetup: the Clerk account is known, the Convex row is not made yet.
      svc.syncIdentity(null, false, 'clerk-new')
      svc.syncIdentity('athlete-new', false, 'clerk-new')
      svc.setCaptureReady(false)
      svc.setCaptureReady(true)
      // Sent once, on the anonymous First Run ID that $identify then merges.
      expect(order).toEqual(['first_run_completed', '$identify'])
      expect(calls.reset).toBe(0)
    })

    it('sends straight away when capture is already ready', () => {
      const { transport, calls } = createMockTransport()
      const svc = new AnalyticsService({
        transportFactory: () => transport,
        getApiKey: () => 'test',
      })
      svc.syncIdentity('A', false, 'clerk-A')
      svc.trackFirstRunCompleted({ ...props, auth_method: 'existing_session' }, svc.consentPeriod)
      expect(completions(calls)).toHaveLength(1)
    })

    it('drops it when the account loads opted out', () => {
      const { svc, period, calls } = signingUp()
      svc.trackFirstRunCompleted(props, period)
      svc.syncIdentity('athlete-new', true, 'clerk-new')
      svc.setOptOut(false)
      svc.setCaptureReady(true)
      expect(completions(calls)).toEqual([])
    })

    it('drops it after a switch to another account', () => {
      const { svc, period, calls } = signingUp()
      svc.syncIdentity(null, false, 'clerk-new')
      const switched = svc.consentPeriod
      svc.setCaptureReady(false)
      svc.trackFirstRunCompleted(props, switched)
      svc.syncIdentity('other', false, 'clerk-other')
      expect(completions(calls)).toEqual([])
      svc.trackFirstRunCompleted(props, period)
      expect(completions(calls)).toEqual([])
    })

    it('never sends for a save that started opted out', () => {
      const { transport, calls } = createMockTransport()
      const svc = new AnalyticsService({
        transportFactory: () => transport,
        getApiKey: () => 'test',
      })
      svc.syncIdentity(null, true, null)
      const period = svc.consentPeriod
      expect(period).toBeNull()
      svc.setOptOut(false)
      svc.trackFirstRunCompleted(props, period)
      expect(completions(calls)).toEqual([])
    })
  })
})
