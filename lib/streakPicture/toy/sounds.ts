import type { SportSlug } from '../../sportTokens'
import type { Sound } from '../../toySound'

/** Something hit something, at so many metres a second. `docs/TOY_SOUND.md` says what is heard. */
export type HitHeard = (sound: Sound, speed: number, size?: number) => void

/** What a sport's ball, or what its athlete does, sounds like, and how big that is. */
export const STREAK_SOUNDS: Record<SportSlug, readonly [sound: Sound, size: number]> = {
  basketball: ['ball', 1.4],
  soccer: ['ball', 1.1],
  volleyball: ['ball', 0.9],
  football: ['leather', 0.8],
  rugby: ['leather', 0.9],
  baseball: ['leather', 0.45],
  softball: ['leather', 0.6],
  cricket: ['wood', 0.8],
  'field-hockey': ['plastic', 0.8],
  lacrosse: ['ball', 0.5],
  tennis: ['ball', 0.45],
  pickleball: ['plastic', 1.2],
  golf: ['shell', 1],
  badminton: ['paper', 1],
  'ultimate-frisbee': ['plastic', 2],
  'ice-hockey': ['wood', 1.4],
  'martial-arts': ['leather', 1],
  // They land with a partner, on a mat
  wrestling: ['soft', 1.6],
  'track-sprints-jumps': ['metal', 0.8],
  cheerleading: ['cloth', 1],
  weightlifting: ['metal', 1.6],
  'general-fitness': ['metal', 1.2],
  swimming: ['water', 1],
  running: ['soft', 0.6],
  gymnastics: ['soft', 1.3],
}
