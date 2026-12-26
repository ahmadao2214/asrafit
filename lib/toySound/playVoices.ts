import type { Voice } from './sounds'

/** Sounds have died away to this share of their peak when they end. */
const GONE = 0.001
/** Long enough that repeats of it aren't noticed. */
const NOISE_SECONDS = 1

const noises = new WeakMap<BaseAudioContext, AudioBuffer>()

/** The same made-up noise for every burst; each starts somewhere else in it. */
function noiseOf(context: BaseAudioContext): AudioBuffer {
  const made = noises.get(context)
  if (made) return made
  const buffer = context.createBuffer(1, context.sampleRate * NOISE_SECONDS, context.sampleRate)
  const samples = buffer.getChannelData(0)
  let seed = 7
  for (let i = 0; i < samples.length; i++) {
    seed = (seed * 16807) % 2147483647
    samples[i] = (seed / 2147483647) * 2 - 1
  }
  noises.set(context, buffer)
  return buffer
}

/**
 * Puts one hit's voices on an audio graph, `when` in the context's own seconds. It only uses what a
 * browser and react-native-audio-api both have.
 */
export function playVoices(
  context: BaseAudioContext,
  out: AudioNode,
  voices: readonly Voice[],
  when = context.currentTime
) {
  for (const voice of voices) {
    const start = when + voice.at
    const end = start + voice.swell + voice.seconds
    const level = context.createGain()
    if (voice.swell) {
      level.gain.setValueAtTime(GONE * voice.gain, start)
      level.gain.linearRampToValueAtTime(voice.gain, start + voice.swell)
    } else level.gain.setValueAtTime(voice.gain, start)
    level.gain.exponentialRampToValueAtTime(GONE * voice.gain, end)
    level.connect(out)

    if (voice.kind === 'tone') {
      const tone = context.createOscillator()
      tone.type = voice.wave
      tone.frequency.setValueAtTime(voice.from, start)
      tone.frequency.exponentialRampToValueAtTime(voice.to, end)
      tone.connect(level)
      tone.start(start)
      tone.stop(end)
      continue
    }
    const burst = context.createBufferSource()
    burst.buffer = noiseOf(context)
    burst.loop = true
    const filter = context.createBiquadFilter()
    filter.type = voice.filter
    filter.Q.setValueAtTime(voice.q, start)
    filter.frequency.setValueAtTime(voice.from, start)
    filter.frequency.exponentialRampToValueAtTime(voice.to, end)
    burst.connect(filter)
    filter.connect(level)
    burst.start(start, (start * 7.3) % (NOISE_SECONDS / 2))
    burst.stop(end)
  }
}

/** The loudest anything gets, whatever plays at once. */
const CEILING = 0.8
/** How far above full scale the sum of everything can go before it is held at the ceiling. */
const ROOM = 4

/**
 * What everything plays through. Quiet sounds pass as they are, and many at once press against a
 * ceiling instead of crackling. react-native-audio-api has no compressor, so this is a curve.
 */
export function openMix(context: BaseAudioContext): GainNode {
  const mix = context.createGain()
  mix.gain.setValueAtTime(1 / ROOM, context.currentTime)
  const press = context.createWaveShaper()
  const curve = new Float32Array(2049)
  for (let i = 0; i < curve.length; i++) {
    const loud = ((i / (curve.length - 1)) * 2 - 1) * ROOM
    curve[i] = CEILING * Math.tanh(loud / CEILING)
  }
  press.curve = curve
  mix.connect(press)
  press.connect(context.destination)
  return mix
}
