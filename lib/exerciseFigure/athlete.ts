import type { Gender } from '../gender'

/**
 * Which athlete the exercise figure draws. `female` is drawn only for athletes who chose Female
 * as their gender; everyone else, including "Prefer not to say" and no answer, gets `standard`,
 * the athlete everyone saw before the female figure existed.
 *
 * The value reveals gender, so it never goes into analytics, Sentry or the assistant connector.
 */
export type Athlete = 'standard' | 'female'

/** The athlete to draw for a profile's gender: Female draws `female`, anything else `standard`. */
export function athleteForGender(gender: Gender | null | undefined): Athlete {
  return gender === 'female' ? 'female' : 'standard'
}
