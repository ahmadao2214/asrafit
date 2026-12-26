/**
 * What a toy sounds like when its things meet. Each sound is made here, out of short bursts of
 * noise and tones that die away: there are no recordings. These are plain numbers, so a browser and
 * a phone play the same sound (`playVoices`) and a test can read it.
 *
 * Short, dry and physical, like the thing itself. Never a tune, a voice or a cartoon noise.
 */

/** A burst of noise through a filter, or a tone. It starts at `gain` and dies away. */
export type Voice = {
  /** Seconds after the hit. */
  at: number
  seconds: number
  gain: number
  /** Hertz at the start, and at the end. */
  from: number
  to: number
  /** Seconds it takes to reach `gain`. 0 for a hit. */
  swell: number
} & (
  | { kind: 'noise'; filter: 'lowpass' | 'bandpass' | 'highpass'; q: number }
  | { kind: 'tone'; wave: 'sine' | 'triangle' }
)

export interface Hit {
  /** How hard, from 0 to 1. */
  strength: number
  /** How big the thing is next to what the sound was made for. Bigger is lower and rings longer. */
  size: number
  /** Raises the pitch: 2 is an octave. */
  pitch: number
}

type Noise = Extract<Voice, { kind: 'noise' }>

const noise = (
  filter: Noise['filter'],
  [from, to]: [number, number],
  q: number,
  gain: number,
  seconds: number,
  at = 0,
  swell = 0
): Voice => ({ kind: 'noise', filter, from, to, q, gain, seconds, at, swell })

const tone = (
  wave: 'sine' | 'triangle',
  from: number,
  to: number,
  gain: number,
  seconds: number,
  at = 0
): Voice => ({ kind: 'tone', wave, from, to, gain, seconds, at, swell: 0 })

const flat = (hertz: number): [number, number] => [hertz, hertz]

/** `s` is how hard, from 0 to 1. Pitch, size and loudness are put on afterwards. */
type Recipe = (s: number) => Voice[]

const RECIPES = {
  /** A hollow ball bounces. The hit the owner liked in the strike test, without its deep end. */
  ball: (s) => [
    noise('lowpass', flat(1700 + 900 * s), 0.6, 0.42, 0.05),
    tone('sine', 230, 105, 0.42, 0.1),
    tone('triangle', 440, 370, 0.2, 0.065),
  ],
  /** A hard, heavy ball, or a fist on a bag. */
  leather: (s) => [
    noise('lowpass', flat(1100 + 1300 * s), 0.7, 0.6, 0.06 + 0.03 * s),
    tone('sine', 175, 62, 0.5, 0.12 + 0.05 * s),
    tone('triangle', 420, 250, 0.26, 0.06),
    noise('bandpass', flat(2100), 0.9, 0.34 + 0.2 * s, 0.024),
  ],
  wood: (s) => [
    noise('bandpass', flat(1900 + 700 * s), 1.1, 0.34, 0.022),
    tone('sine', 560, 520, 0.34, 0.075),
    tone('triangle', 1240, 1190, 0.12 + 0.05 * s, 0.045),
    tone('sine', 210, 150, 0.24, 0.07),
  ],
  /** Wood or a stem breaking: one sharp crack and its splinters. */
  snap: (s) => [
    noise('highpass', flat(1500), 0.8, 0.6, 0.035),
    noise('bandpass', [2600, 900], 0.9, 0.55, 0.1),
    tone('triangle', 720, 240, 0.32, 0.07),
    noise('bandpass', flat(3300), 3, 0.22 + 0.1 * s, 0.018, 0.045),
    noise('bandpass', flat(2500), 3, 0.16 + 0.08 * s, 0.018, 0.085),
    tone('sine', 190, 80, 0.35, 0.12),
  ],
  /** A bar or a plate. Its tones don't fit together, which is what makes it metal. */
  metal: (s) => [
    noise('bandpass', flat(3200), 0.9, 0.3, 0.018),
    tone('sine', 523, 520, 0.19, 0.2 + 0.16 * s),
    tone('sine', 1442, 1438, 0.13, 0.15 + 0.12 * s),
    tone('sine', 2826, 2820, 0.05 + 0.06 * s, 0.09 + 0.07 * s),
    tone('sine', 165, 120, 0.25, 0.08),
  ],
  /** A hard hollow shell: a helmet, a disc, a pickleball. */
  plastic: (s) => [
    noise('bandpass', flat(2100 + 800 * s), 1.4, 0.4, 0.024),
    tone('triangle', 980, 880, 0.24, 0.045),
    tone('sine', 420, 360, 0.24, 0.06),
  ],
  /** Something small and brittle: an egg cracks, a snail lands on its shell. */
  shell: (s) => [
    noise('highpass', flat(2300), 0.9, 0.36, 0.018),
    tone('triangle', 1680, 1450, 0.18, 0.03),
    noise('bandpass', flat(3900), 2.4, 0.2 * s, 0.014, 0.024),
    tone('sine', 640, 540, 0.17, 0.035),
  ],
  /** A cup on its saucer, or a glass pot when it is bigger. */
  china: (s) => [
    noise('highpass', flat(4200), 0.8, 0.13, 0.01),
    tone('sine', 1870, 1865, 0.17, 0.12 + 0.1 * s),
    tone('sine', 3140, 3130, 0.09, 0.08 + 0.08 * s),
    tone('sine', 820, 800, 0.11, 0.05),
  ],
  /** Ice cracks, or a piece of it lands. */
  ice: (s) => [
    noise('highpass', flat(2700), 0.8, 0.36, 0.028 + 0.05 * s),
    tone('triangle', 2350, 1950, 0.11, 0.045),
    tone('triangle', 1130, 760, 0.17, 0.05),
    noise('bandpass', flat(4600), 2, 0.2 * s, 0.03, 0.035),
    noise('lowpass', flat(900), 0.7, 0.4 * s, 0.05),
  ],
  /** A mat, a cushion, or an animal that sits down. */
  soft: (s) => [
    noise('lowpass', [900 + 500 * s, 320], 0.6, 0.62, 0.1 + 0.05 * s),
    tone('sine', 165, 72, 0.34, 0.12),
    noise('bandpass', [1200, 700], 0.6, 0.46, 0.07),
  ],
  cloth: (s) => [
    noise('bandpass', [1500 + 600 * s, 700], 0.6, 0.38, 0.1 + 0.06 * s, 0, 0.012),
    noise('lowpass', flat(520), 0.6, 0.3 * s, 0.08, 0.01),
  ],
  paper: (s) => [
    noise('highpass', flat(2500), 0.7, 0.2, 0.05 + 0.04 * s, 0, 0.004),
    noise('bandpass', flat(3600), 1.8, 0.24, 0.022, 0.02),
    noise('bandpass', flat(1900), 1.3, 0.2 * s, 0.04, 0.045),
  ],
  /** Blades and leaves. */
  grass: (s) => [
    noise('bandpass', [3000, 1900 + 500 * s], 1.1, 0.4, 0.045 + 0.025 * s, 0, 0.004),
    noise('highpass', flat(4300), 0.8, 0.13, 0.016),
  ],
  /** Soil, flour or crumbs, pushed or falling. */
  grit: (s) => [
    noise('bandpass', flat(1250), 1.3, 0.34, 0.03),
    noise('bandpass', flat(1800), 1.8, 0.26, 0.024, 0.026),
    noise('bandpass', flat(950), 1.3, 0.3 * s, 0.04, 0.05),
  ],
  /** Cords pull tight or are let go. */
  net: (s) => [
    noise('bandpass', [1300, 2500 + 800 * s], 0.8, 0.34, 0.09 + 0.04 * s, 0, 0.014),
    tone('triangle', 330, 270, 0.2, 0.07),
    noise('lowpass', flat(800), 0.7, 0.26, 0.04),
  ],
  /** A drop when it is soft, a splash when it is hard. Its tone rises, as a bubble's does. */
  water: (s) => [
    tone('sine', 480, 980, 0.24, 0.055),
    tone('sine', 340, 640, 0.2 * s, 0.08, 0.035),
    noise('bandpass', [1000, 2300], 0.7, 0.55 * s, 0.08 + 0.2 * s, 0, 0.01),
    noise('lowpass', [900, 420], 0.6, 0.4 * s, 0.16),
  ],
  /** Something goes past fast. */
  air: (s) => [noise('bandpass', [420, 1300 + 900 * s], 1, 0.3 + 0.2 * s, 0.17 + 0.05 * s, 0, 0.1)],
  /** Something comes out of where it was stuck. */
  pop: (s) => [
    tone('sine', 300, 760 + 120 * s, 0.4, 0.045),
    noise('bandpass', flat(1500), 1, 0.32, 0.02),
    noise('lowpass', flat(700), 0.7, 0.3 * s, 0.05, 0.02),
  ],
  /** Wood or rope under a load, giving a little at a time. */
  creak: () =>
    [0, 1, 2, 3, 4].map((i) => noise('bandpass', flat(620 + 60 * i), 9, 3, 0.02, i * 0.024)),
  /** A switch. */
  click: () => [
    noise('highpass', flat(2600), 0.9, 0.3, 0.008),
    tone('triangle', 1500, 1300, 0.2, 0.014),
    noise('bandpass', flat(1900), 1.6, 0.24, 0.01, 0.032),
  ],
} satisfies Record<string, Recipe>

export type Sound = keyof typeof RECIPES
export const SOUNDS = Object.keys(RECIPES) as Sound[]

/** The quietest thing that counts as a hit still has to be heard over a room. */
const SOFTEST = 0.22

/**
 * Evens the sounds out, so one scene isn't louder than the next: how each was measured, played
 * alone at full strength through a small speaker (docs/TOY_SOUND.md).
 */
const LEVEL: Record<Sound, number> = {
  ball: 1.35,
  leather: 1.1,
  wood: 0.95,
  snap: 0.8,
  metal: 0.75,
  plastic: 1.35,
  shell: 1.4,
  china: 0.8,
  ice: 0.72,
  soft: 1.1,
  cloth: 1.15,
  paper: 0.95,
  grass: 1.25,
  grit: 2.8,
  net: 1.3,
  water: 0.85,
  air: 0.9,
  pop: 1.3,
  creak: 1,
  click: 1.8,
}

/** Beyond these a phone's speaker plays nothing, or it hurts. */
const LOWEST = 40
const HIGHEST = 12_000
const hertz = (value: number) => Math.min(HIGHEST, Math.max(LOWEST, value))

/** What one hit plays. */
export function voicesOf(sound: Sound, { strength, size, pitch }: Hit): Voice[] {
  const s = Math.min(1, Math.max(0, strength))
  // Hit harder, a thing also sounds a little higher
  const higher = (pitch * (0.94 + 0.12 * s)) / Math.sqrt(size)
  const longer = Math.min(1.6, Math.max(0.6, Math.sqrt(size)))
  const louder = LEVEL[sound] * (SOFTEST + (1 - SOFTEST) * s)
  return RECIPES[sound](s)
    .filter(({ gain }) => gain > 0)
    .map((voice) => ({
      ...voice,
      from: hertz(voice.from * higher),
      to: hertz(voice.to * higher),
      gain: voice.gain * louder,
      seconds: voice.seconds * longer,
    }))
}
