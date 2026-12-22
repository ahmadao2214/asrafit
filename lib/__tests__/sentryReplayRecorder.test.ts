import { createSentryReplayRecorder, type NativeReplay } from '../sentryReplayRecorder'
import {
  __resetSessionReplayForTests,
  registerReplayRecorder,
  syncSessionReplay,
} from '../sessionReplay'
import { activeReplayProvider, type SessionReplayGateState } from '../sessionReplayGate'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function setup(overrides: Partial<NativeReplay> = {}) {
  const calls: string[] = []
  const failures: unknown[] = []
  const log = (name: keyof NativeReplay, result: unknown) => () => {
    calls.push(name)
    return (overrides[name]?.() ?? Promise.resolve(result)) as Promise<never>
  }
  const recorder = createSentryReplayRecorder(
    {
      init: log('init', true),
      start: log('start', true),
      stop: log('stop', undefined),
      close: log('close', undefined),
    },
    (error) => failures.push(error)
  )
  return { calls, failures, recorder }
}

describe('Sentry replay recorder', () => {
  it('never touches the native SDK until something starts it', async () => {
    const { calls, recorder } = setup()
    recorder.stop()
    recorder.setForeground(false)
    recorder.setForeground(true)
    await settle()
    expect(calls).toEqual([])
    expect(recorder.isRecording()).toBe(false)
  })

  it('starts the native SDK once, drops what it recorded by itself, then records', async () => {
    const { calls, recorder } = setup()
    recorder.start()
    await settle()
    expect(calls).toEqual(['init', 'stop', 'start'])
    expect(recorder.isRecording()).toBe(true)
    recorder.stop()
    recorder.start()
    await settle()
    expect(calls).toEqual(['init', 'stop', 'start', 'stop', 'start'])
  })

  it('starts the next recording only after the last one is known to be over', async () => {
    const pending = deferred<void>()
    let stops = 0
    const { calls, recorder } = setup({
      stop: () => {
        stops += 1
        return stops === 2 ? pending.promise : Promise.resolve()
      },
    })
    recorder.start()
    await settle()
    recorder.stop()
    recorder.start()
    await settle()
    expect(calls).toEqual(['init', 'stop', 'start', 'stop'])
    expect(recorder.isRecording()).toBe(false)
    pending.resolve()
    await settle()
    expect(calls).toEqual(['init', 'stop', 'start', 'stop', 'start'])
  })

  it('never starts again when that stop fails instead', async () => {
    const pending = deferred<void>()
    let stops = 0
    const { calls, recorder } = setup({
      stop: () => {
        stops += 1
        return stops === 2 ? pending.promise : Promise.resolve()
      },
    })
    recorder.start()
    await settle()
    recorder.stop()
    recorder.start()
    pending.reject(new Error('stop failed'))
    await settle()
    expect(calls).toEqual(['init', 'stop', 'start', 'stop', 'close'])
    expect(recorder.isRecording()).toBe(false)
  })

  it('says it is recording only once the start has answered', async () => {
    const start = deferred<boolean>()
    const { recorder } = setup({ start: () => start.promise })
    recorder.start()
    await settle()
    expect(recorder.isRecording()).toBe(false)
    start.resolve(true)
    await settle()
    expect(recorder.isRecording()).toBe(true)
  })

  it('a stop while the native SDK is starting leaves nothing recording', async () => {
    const init = deferred<boolean>()
    const { calls, recorder } = setup({ init: () => init.promise })
    recorder.start()
    recorder.stop()
    init.resolve(true)
    await settle()
    expect(calls).toEqual(['init', 'stop'])
    expect(recorder.isRecording()).toBe(false)
  })

  it('stops at once even when the start before it never answers', async () => {
    const { calls, recorder } = setup({ start: () => new Promise(() => {}) })
    recorder.start()
    await settle()
    recorder.stop()
    expect(calls).toEqual(['init', 'stop', 'start', 'stop'])
  })

  it('a start that fails late cannot hide the recording after it from a stop', async () => {
    const first = deferred<boolean>()
    const starts = [first.promise, Promise.resolve(true)]
    const { calls, recorder } = setup({ start: () => starts.shift()! })
    recorder.start()
    await settle()
    recorder.stop()
    recorder.start()
    await settle()
    first.reject(new Error('late'))
    await settle()
    expect(recorder.isRecording()).toBe(true)
    recorder.stop()
    expect(calls).toEqual(['init', 'stop', 'start', 'stop', 'start', 'stop'])
  })

  it('a start that answers after the stop does not count as recording', async () => {
    const start = deferred<boolean>()
    const { recorder } = setup({ start: () => start.promise })
    recorder.start()
    await settle()
    recorder.stop()
    start.resolve(true)
    await settle()
    expect(recorder.isRecording()).toBe(false)
  })

  it('a late answer from the last start does not count for the next one', async () => {
    const first = deferred<boolean>()
    const second = deferred<boolean>()
    const starts = [first.promise, second.promise]
    const { recorder } = setup({ start: () => starts.shift()! })
    recorder.start()
    await settle()
    recorder.stop()
    recorder.start()
    await settle()
    first.resolve(true)
    await settle()
    expect(recorder.isRecording()).toBe(false)
    second.resolve(true)
    await settle()
    expect(recorder.isRecording()).toBe(true)
  })

  it('stops in the background and comes back only if still wanted', async () => {
    const { calls, recorder } = setup()
    recorder.start()
    await settle()
    recorder.setForeground(false)
    expect(recorder.isRecording()).toBe(false)
    recorder.setForeground(true)
    await settle()
    expect(calls).toEqual(['init', 'stop', 'start', 'stop', 'start'])
    recorder.setForeground(false)
    recorder.stop()
    recorder.setForeground(true)
    await settle()
    expect(calls).toEqual(['init', 'stop', 'start', 'stop', 'start', 'stop'])
  })

  it('shuts the native SDK down and never records again when a stop fails', async () => {
    let stops = 0
    const { calls, failures, recorder } = setup({
      stop: async () => {
        stops += 1
        if (stops === 2) throw new Error('stop failed')
      },
    })
    recorder.start()
    await settle()
    recorder.stop()
    await settle()
    expect(calls).toEqual(['init', 'stop', 'start', 'stop', 'close'])
    recorder.start()
    await settle()
    expect(calls).toHaveLength(5)
    expect(recorder.isRecording()).toBe(false)
    expect(failures).toHaveLength(1)
  })

  it.each([
    ['is missing', async () => false, 0],
    ['rejects', async () => Promise.reject(new Error('no native')), 1],
    [
      'throws',
      () => {
        throw new Error('no native')
      },
      1,
    ],
  ])('contains a native SDK that %s, and tries again next time', async (_name, init, failed) => {
    const { calls, failures, recorder } = setup({ init })
    expect(() => recorder.start()).not.toThrow()
    await settle()
    expect(calls).toEqual(['init'])
    expect(recorder.isRecording()).toBe(false)
    expect(failures).toHaveLength(failed)
    recorder.stop()
    recorder.start()
    await settle()
    expect(calls).toEqual(['init', 'init'])
  })
})

describe('behind the gate', () => {
  const ADULT: SessionReplayGateState = {
    platform: 'ios',
    envEnabled: true,
    isAuthenticated: true,
    hasCompletedIntake: true,
    ageGroup: '18-35',
    analyticsOptOut: false,
    consents: { sentry: true, posthog: false },
    normalizedRoute: '/(athlete)/workout/execute/[id]',
  }

  afterEach(() => __resetSessionReplayForTests())

  function drive(states: { state: SessionReplayGateState; account?: string }[]) {
    const kit = setup()
    registerReplayRecorder('sentry', kit.recorder)
    for (const { state, account = 'user_a' } of states) {
      syncSessionReplay(activeReplayProvider(state), account)
    }
    return kit
  }

  it('records an adult who said yes, on a screen that allows it', async () => {
    const { calls, recorder } = drive([{ state: ADULT }])
    await settle()
    expect(calls).toEqual(['init', 'stop', 'start'])
    expect(recorder.isRecording()).toBe(true)
  })

  it.each<[string, Partial<SessionReplayGateState>]>([
    ['a 14–17 athlete', { ageGroup: '14-17' }],
    ['an unknown age', { ageGroup: undefined }],
    ['no consent', { consents: { sentry: false, posthog: true } }],
    ['analytics turned off', { analyticsOptOut: true }],
    ['a signed-out visitor', { isAuthenticated: false }],
    ['an unfinished intake', { hasCompletedIntake: false }],
    ['a build without the switch', { envEnabled: false }],
    ['web', { platform: 'web' }],
    ['Android', { platform: 'android' }],
    ['the start screen', { normalizedRoute: '/' }],
    ['sign-in', { normalizedRoute: '/(auth)/sign-in' }],
    ['First Run', { normalizedRoute: '/(first-run)/about' }],
    ['the check-in', { normalizedRoute: '/(reassessment)/index' }],
    ['Profile', { normalizedRoute: '/(athlete)/profile' }],
    ['Settings', { normalizedRoute: '/(athlete)/settings' }],
    ['Workout details', { normalizedRoute: '/(athlete)/workout/[id]' }],
    ['a session review', { normalizedRoute: '/(athlete)/workout/review/[id]' }],
  ])('never starts the native SDK for %s', async (_name, change) => {
    const { calls } = drive([{ state: { ...ADULT, ...change } }])
    await settle()
    expect(calls).toEqual([])
  })

  it('drops the first athlete’s recording before the second one’s starts', async () => {
    const { calls, recorder } = drive([{ state: ADULT }])
    await settle()
    syncSessionReplay('sentry', 'user_b')
    await settle()
    expect(calls).toEqual(['init', 'stop', 'start', 'stop', 'start'])
    syncSessionReplay(activeReplayProvider({ ...ADULT, ageGroup: '14-17' }), 'user_c')
    expect(calls.at(-1)).toBe('stop')
    expect(recorder.isRecording()).toBe(false)
  })
})
