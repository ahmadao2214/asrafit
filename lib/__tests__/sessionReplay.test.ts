import {
  __resetSessionReplayForTests,
  activeSessionReplay,
  registerReplayRecorder,
  stopSessionReplay,
  syncSessionReplay,
} from '../sessionReplay'

function recorder() {
  const calls: string[] = []
  return {
    calls,
    start: () => {
      calls.push('start')
    },
    stop: () => {
      calls.push('stop')
    },
  }
}

describe('sessionReplay controller', () => {
  afterEach(() => __resetSessionReplayForTests())

  it('starts the provider the gate picks and keeps one recording across re-syncs', () => {
    const sentry = recorder()
    registerReplayRecorder('sentry', sentry)
    syncSessionReplay('sentry', 'user_a')
    syncSessionReplay('sentry', 'user_a')
    expect(sentry.calls).toEqual(['start'])
    expect(activeSessionReplay()).toBe('sentry')
  })

  it('stops (and so discards) when the gate closes', () => {
    const posthog = recorder()
    registerReplayRecorder('posthog', posthog)
    syncSessionReplay('posthog', 'user_a')
    syncSessionReplay(null, 'user_a')
    expect(posthog.calls).toEqual(['start', 'stop'])
    expect(activeSessionReplay()).toBe(null)
  })

  it('never carries a recording across accounts', () => {
    const sentry = recorder()
    registerReplayRecorder('sentry', sentry)
    syncSessionReplay('sentry', 'user_a')
    syncSessionReplay('sentry', 'user_b')
    expect(sentry.calls).toEqual(['start', 'stop', 'start'])
  })

  it('records nothing without an account', () => {
    const sentry = recorder()
    registerReplayRecorder('sentry', sentry)
    syncSessionReplay('sentry', null)
    expect(sentry.calls).toEqual([])
  })

  it('never runs two providers at once', () => {
    const sentry = recorder()
    const posthog = recorder()
    registerReplayRecorder('sentry', sentry)
    registerReplayRecorder('posthog', posthog)
    syncSessionReplay('sentry', 'user_a')
    syncSessionReplay('posthog', 'user_a')
    expect(sentry.calls).toEqual(['start', 'stop'])
    expect(posthog.calls).toEqual(['start'])
  })

  it('stops at once on request, and the next sync with the same inputs restarts nothing it did not mean to', () => {
    const sentry = recorder()
    registerReplayRecorder('sentry', sentry)
    syncSessionReplay('sentry', 'user_a')
    stopSessionReplay()
    expect(sentry.calls).toEqual(['start', 'stop'])
    expect(activeSessionReplay()).toBe(null)
  })

  it('swaps a recorder in place without leaving the old one running', () => {
    const first = recorder()
    const second = recorder()
    registerReplayRecorder('posthog', first)
    syncSessionReplay('posthog', 'user_a')
    const unregister = registerReplayRecorder('posthog', second)
    expect(first.calls).toEqual(['start', 'stop'])
    expect(second.calls).toEqual(['start'])
    unregister()
    expect(second.calls).toEqual(['start', 'stop'])
    expect(activeSessionReplay()).toBe(null)
  })
})
