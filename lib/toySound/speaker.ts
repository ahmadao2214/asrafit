import { openMix, playVoices } from './playVoices'
import type { Voice } from './sounds'

/** Plays the toys. It never throws: a toy goes on without its sound. */
export interface Speaker {
  /** A finger came down or lifted, the only moments a browser lets a page start its sound. */
  touch(): void
  play(voices: readonly Voice[]): void
  /** The toy is out of sight: silence at once. */
  stop(): void
}

/** With nothing to play for this long the sound is switched off, until the next touch. */
const REST_MS = 8000
/** A hit that had to wait for the sound to start is still worth hearing this much later. */
const LATE_MS = 250
/** Cutting a sound off dead makes a click, so it fades for this long. */
const FADE_SECONDS = 0.03

/**
 * `open` gives the device's audio, or null where there is none; then nothing is ever heard. It is
 * asked once, on the first touch, so opening a screen never starts any audio.
 */
export function createSpeaker(open: () => AudioContext | null): Speaker {
  let context: AudioContext | null | undefined
  let mix: GainNode | null = null
  let waiting: { voices: readonly Voice[]; at: number }[] = []
  let resting: ReturnType<typeof setTimeout> | undefined

  const safely = (run: () => void) => {
    try {
      run()
    } catch {
      context = null
      mix = null
    }
  }
  const restIn = (milliseconds: number) => {
    clearTimeout(resting)
    resting = setTimeout(() => safely(() => void context?.suspend().catch(() => {})), milliseconds)
  }
  const sound = (voices: readonly Voice[]) => {
    if (!context) return
    mix ??= openMix(context)
    playVoices(context, mix, voices)
  }
  const wake = () => {
    if (!context || context.state === 'running') return
    context.resume().then(
      () =>
        safely(() => {
          const late = waiting
          waiting = []
          if (context?.state !== 'running') return
          for (const { voices, at } of late) if (Date.now() - at < LATE_MS) sound(voices)
        }),
      () => {}
    )
  }

  return {
    touch: () =>
      safely(() => {
        if (context === undefined) context = open()
        if (!context) return
        wake()
        restIn(REST_MS)
      }),
    play: (voices) =>
      safely(() => {
        if (!context) return
        restIn(REST_MS)
        if (context.state === 'running') return sound(voices)
        waiting = [...waiting.slice(-3), { voices, at: Date.now() }]
        wake()
      }),
    stop: () =>
      safely(() => {
        waiting = []
        if (!context) return
        // The next touch gets a new mix, so what still plays in this one is never heard again
        const old = mix
        mix = null
        if (old) {
          old.gain.setTargetAtTime(0, context.currentTime, FADE_SECONDS / 3)
          setTimeout(() => old.disconnect(), FADE_SECONDS * 2000)
        }
        restIn(FADE_SECONDS * 3000)
      }),
  }
}
