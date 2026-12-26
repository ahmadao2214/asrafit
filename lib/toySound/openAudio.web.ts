type WithAudioSession = Navigator & { audioSession?: { type: string } }

/** The browser's own audio. */
export function openAudio(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  // Where a browser can be told (Safari): follow the silent switch, and play over the athlete's
  // music without stopping it or turning it down
  const { audioSession } = navigator as WithAudioSession
  if (audioSession) audioSession.type = 'ambient'
  return new AudioContext({ latencyHint: 'interactive' })
}
