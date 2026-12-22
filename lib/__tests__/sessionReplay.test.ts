import {
  __resetSessionReplayForTests,
  activeSessionReplay,
  registerReplayRecorder,
  holdSessionReplay,
  suspendSessionReplay,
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

  it('a withdrawal stops at once and nothing restarts it before the save settles', () => {
    const sentry = recorder()
    registerReplayRecorder('sentry', sentry)
    syncSessionReplay('sentry', 'user_a')
    // Settings is excluded, so the gate says null there
    syncSessionReplay(null, 'user_a')
    const release = holdSessionReplay(['sentry'])
    // The athlete leaves Settings while the old consent still reads true
    syncSessionReplay('sentry', 'user_a')
    expect(sentry.calls).toEqual(['start', 'stop'])
    expect(activeSessionReplay()).toBe(null)
    release()
    // The saved answer reaches the gate: no consent, nothing starts
    syncSessionReplay(null, 'user_a')
    expect(sentry.calls).toEqual(['start', 'stop'])
  })

  it('a withdrawal stops a recording already running', () => {
    const sentry = recorder()
    registerReplayRecorder('sentry', sentry)
    syncSessionReplay('sentry', 'user_a')
    const release = holdSessionReplay()
    expect(sentry.calls).toEqual(['start', 'stop'])
    expect(activeSessionReplay()).toBe(null)
    release()
  })

  it('holds only the providers named, and a second release changes nothing', () => {
    const posthog = recorder()
    registerReplayRecorder('posthog', posthog)
    const release = holdSessionReplay(['sentry'])
    syncSessionReplay('posthog', 'user_a')
    expect(posthog.calls).toEqual(['start'])
    syncSessionReplay(null, 'user_a')
    const releasePosthog = holdSessionReplay(['posthog'])
    const releaseAll = holdSessionReplay()
    releasePosthog()
    releasePosthog()
    // Still held by the second withdrawal
    syncSessionReplay('posthog', 'user_a')
    expect(posthog.calls).toEqual(['start', 'stop'])
    releaseAll()
    release()
    syncSessionReplay('posthog', 'user_a')
    expect(posthog.calls).toEqual(['start', 'stop', 'start'])
  })

  it('records nothing while any sheet is open, then picks up again', () => {
    const sentry = recorder()
    registerReplayRecorder('sentry', sentry)
    syncSessionReplay('sentry', 'user_a')
    const closeFirst = suspendSessionReplay()
    const closeSecond = suspendSessionReplay()
    expect(sentry.calls).toEqual(['start', 'stop'])
    closeFirst()
    closeFirst()
    expect(activeSessionReplay()).toBe(null)
    closeSecond()
    expect(sentry.calls).toEqual(['start', 'stop', 'start'])
  })

  it('closing a sheet never brings back what ended while it was open', () => {
    const sentry = recorder()
    registerReplayRecorder('sentry', sentry)
    syncSessionReplay('sentry', 'user_a')
    // Sign-out or an excluded screen
    let close = suspendSessionReplay()
    syncSessionReplay(null, null)
    close()
    expect(sentry.calls).toEqual(['start', 'stop'])
    // A withdrawal, even once its save settles
    syncSessionReplay('sentry', 'user_a')
    close = suspendSessionReplay()
    const release = holdSessionReplay(['sentry'])
    release()
    close()
    expect(sentry.calls).toEqual(['start', 'stop', 'start', 'stop'])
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
