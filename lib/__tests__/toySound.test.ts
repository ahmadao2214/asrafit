import { Hearing, speaker, type Voice } from '../toySound'
import { HEARD_MS } from '../toySound/hearing'
import { openAudio } from '../toySound/openAudio'
import { SOUNDS, voicesOf } from '../toySound/sounds'
import { createSpeaker } from '../toySound/speaker'

const loudness = (voices: readonly Voice[]) => voices.reduce((sum, { gain }) => sum + gain, 0)
const pitch = (voices: readonly Voice[]) => Math.max(...voices.map(({ from }) => from))
const hit = (strength: number, size = 1, raised = 1) => ({ strength, size, pitch: raised })

describe('voicesOf', () => {
  it.each(SOUNDS)('%s is short and within what a phone can play, however it is hit', (sound) => {
    for (const strength of [0, 0.3, 1, 7]) {
      for (const size of [0.3, 1, 4]) {
        const voices = voicesOf(sound, hit(strength, size, 2 ** (10 / 12)))
        expect(voices.length).toBeGreaterThan(0)
        for (const { at, seconds, swell, gain, from, to } of voices) {
          expect([at, seconds, swell, gain, from, to].every(Number.isFinite)).toBe(true)
          expect(gain).toBeGreaterThan(0)
          expect(at + swell + seconds).toBeLessThan(0.65)
          // An exponential ramp can't start, pass or end at 0
          expect(Math.min(seconds, from, to)).toBeGreaterThan(0)
          expect(Math.max(from, to)).toBeLessThanOrEqual(12_000)
        }
      }
    }
  })

  it.each(SOUNDS)('%s is louder and higher when hit harder, and lower when bigger', (sound) => {
    const [soft, hard, big] = [hit(0.2), hit(1), hit(1, 3)].map((each) => voicesOf(sound, each))
    expect(loudness(hard)).toBeGreaterThan(loudness(soft))
    expect(pitch(hard)).toBeGreaterThan(pitch(soft))
    expect(pitch(big)).toBeLessThan(pitch(hard))
  })
})

describe('Hearing', () => {
  const touched = (at = 0) => {
    const hearing = new Hearing()
    hearing.touch(at)
    return hearing
  }

  it('hears nothing until a finger comes down', () => {
    const hearing = new Hearing()
    expect(hearing.hit('ball', 4, 1, 1000)).toBeNull()
    hearing.touch(1100)
    expect(hearing.hit('ball', 4, 1, 1100)).not.toBeNull()
  })

  it('hears what a finger set going for a while after it lifts, and as long as it holds on', () => {
    const hearing = touched()
    expect(hearing.hit('ball', 4, 1, HEARD_MS * 3)).not.toBeNull()
    hearing.lift(HEARD_MS * 3)
    expect(hearing.hit('ball', 4, 1, HEARD_MS * 4 - 1)).not.toBeNull()
    expect(hearing.hit('ball', 4, 1, HEARD_MS * 4 + 1000)).toBeNull()
  })

  it('hears nothing from things that only settle, or from a speed that is no number', () => {
    const hearing = touched()
    expect([0, 0.2, -3, NaN].map((speed) => hearing.hit('ball', speed, 1, 100))).toEqual(
      Array(4).fill(null)
    )
  })

  it('does not rattle when a ball rolls: a hit every frame is a few a second', () => {
    const hearing = touched()
    let heard = 0
    for (let at = 0; at < 3000; at += 1000 / 60) if (hearing.hit('ball', 2, 1, at)) heard++
    expect(heard).toBeGreaterThan(5)
    expect(heard).toBeLessThan(30)
  })

  it('starts no more than four sounds at once, whatever they are', () => {
    const hearing = touched()
    expect(SOUNDS.filter((sound) => hearing.hit(sound, 4, 1, 10))).toHaveLength(4)
    expect(hearing.hit(SOUNDS[0], 4, 1, 200)).not.toBeNull()
  })

  it('climbs with quick touches, only so far, and starts again after a pause', () => {
    const hearing = new Hearing()
    const heard = Array.from({ length: 9 }, (_, i) => {
      hearing.touch(i * 500)
      return pitch(hearing.hit('metal', 4, 1, i * 500)!)
    })
    expect(heard[5] / heard[0]).toBeGreaterThan(1.6)
    expect(heard[8] / heard[0]).toBeLessThan(2)
    hearing.touch(9000)
    expect(pitch(hearing.hit('metal', 4, 1, 9000)!) / heard[0]).toBeLessThan(1.1)
  })

  it('is silent once hushed, until the next touch', () => {
    const hearing = touched()
    hearing.hush()
    expect(hearing.hit('ball', 4, 1, 100)).toBeNull()
    hearing.touch(200)
    expect(hearing.hit('ball', 4, 1, 200)).not.toBeNull()
  })
})

/** An audio graph that only counts what it was told to play. */
function fakeAudio(state: AudioContextState = 'running') {
  const started = jest.fn()
  const node = () => {
    const param = () => ({
      setValueAtTime: jest.fn(),
      setTargetAtTime: jest.fn(),
      linearRampToValueAtTime: jest.fn(),
      exponentialRampToValueAtTime: jest.fn(),
    })
    return {
      connect: jest.fn(),
      disconnect: jest.fn(),
      gain: param(),
      frequency: param(),
      Q: param(),
      start: started,
      stop: jest.fn(),
    }
  }
  const context = {
    state,
    currentTime: 0,
    sampleRate: 100,
    destination: {},
    createGain: jest.fn(node),
    createOscillator: node,
    createBufferSource: node,
    createBiquadFilter: node,
    createWaveShaper: node,
    createBuffer: () => ({ getChannelData: () => new Float32Array(100) }),
    resume: jest.fn(async () => void (context.state = 'running')),
    suspend: jest.fn(async () => void (context.state = 'suspended')),
  }
  return { context, started, open: jest.fn(() => context as unknown as AudioContext) }
}

describe('createSpeaker', () => {
  const voices = voicesOf('ball', hit(1))
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())
  /** Lets the promise of a resume answer. */
  const answered = async () => {
    for (let i = 0; i < 4; i++) await Promise.resolve()
  }

  it('opens the audio at the first touch and not before, and only once', () => {
    const { open, started } = fakeAudio()
    const player = createSpeaker(open)
    player.play(voices)
    player.stop()
    expect(open).not.toHaveBeenCalled()
    player.touch()
    player.touch()
    expect(open).toHaveBeenCalledTimes(1)
    player.play(voices)
    expect(started).toHaveBeenCalledTimes(voices.length)
  })

  it('plays a hit that came just before the sound had started, and drops one that is too late', async () => {
    const { open, context, started } = fakeAudio('suspended')
    let start = () => {}
    context.resume.mockImplementation(
      () =>
        new Promise<undefined>((done) => {
          start = () => {
            context.state = 'running'
            done(undefined)
          }
        })
    )
    const player = createSpeaker(open)
    player.touch()
    player.play(voices)
    jest.advanceTimersByTime(300)
    player.play(voices)
    expect(started).not.toHaveBeenCalled()
    start()
    await answered()
    expect(started).toHaveBeenCalledTimes(voices.length)
  })

  it('goes silent when stopped, rests, and plays again at the next touch', async () => {
    const { open, context, started } = fakeAudio()
    const player = createSpeaker(open)
    player.touch()
    player.play(voices)
    const mix = context.createGain.mock.results[0].value
    player.stop()
    expect(mix.gain.setTargetAtTime).toHaveBeenCalledWith(0, 0, expect.any(Number))
    jest.advanceTimersByTime(200)
    expect(mix.disconnect).toHaveBeenCalled()
    expect(context.suspend).toHaveBeenCalledTimes(1)
    started.mockClear()
    player.touch()
    await answered()
    player.play(voices)
    expect(started).toHaveBeenCalledTimes(voices.length)
  })

  it('switches the audio off when nothing has played for a while', () => {
    const { open, context } = fakeAudio()
    const player = createSpeaker(open)
    player.touch()
    jest.advanceTimersByTime(5000)
    player.play(voices)
    jest.advanceTimersByTime(5000)
    expect(context.suspend).not.toHaveBeenCalled()
    jest.advanceTimersByTime(4000)
    expect(context.suspend).toHaveBeenCalledTimes(1)
  })

  it('never throws: a toy goes on without its sound', () => {
    const broken = createSpeaker(() => {
      throw new Error('no audio')
    })
    const { open, context } = fakeAudio()
    context.createGain.mockImplementation(() => {
      throw new Error('graph broke')
    })
    for (const player of [broken, createSpeaker(open)]) {
      expect(() => {
        player.touch()
        player.play(voices)
        player.play(voices)
        player.stop()
      }).not.toThrow()
    }
  })

  it('is silent on a phone until there is a module for it', () => {
    expect(openAudio()).toBeNull()
    expect(() => {
      speaker.touch()
      speaker.play(voices)
      speaker.stop()
    }).not.toThrow()
  })
})
