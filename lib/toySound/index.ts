import { openAudio } from './openAudio'
import { createSpeaker } from './speaker'

export { Hearing } from './hearing'
export type { Sound, Voice } from './sounds'

/** One for the whole app: a browser allows only a few. */
export const speaker = createSpeaker(openAudio)
