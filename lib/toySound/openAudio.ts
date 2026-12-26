/**
 * The phone's audio. None yet: it needs a native module (react-native-audio-api), and so a new
 * build. Until then the toys are silent on phones, as they are in any build without the module.
 * What to do here, and how it stays safe over the air: docs/TOY_SOUND.md.
 */
export const openAudio = (): AudioContext | null => null
