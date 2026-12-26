import { useCallback, useMemo } from 'react'
import { useOutOfSight } from '../../hooks/useOutOfSight'
import type { HitHeard } from '../../lib/streakPicture/toy/sounds'
import { Hearing, speaker } from '../../lib/toySound'

/** What the streak's toy sounds like: only from a finger, and only while it is seen. */
export function useToySound() {
  const sound = useMemo(() => {
    const hearing = new Hearing()
    const hit: HitHeard = (material, speed, size = 1) => {
      const voices = hearing.hit(material, speed, size, Date.now())
      if (voices) speaker.play(voices)
    }
    return {
      hit,
      touch() {
        speaker.touch()
        hearing.touch(Date.now())
      },
      lift() {
        // A browser counts a touch only once it lifts
        speaker.touch()
        hearing.lift(Date.now())
      },
      hush: () => hearing.hush(),
    }
  }, [])
  const quiet = useCallback(() => {
    sound.hush()
    speaker.stop()
  }, [sound])
  useOutOfSight(quiet)
  return sound
}

export type ToySound = ReturnType<typeof useToySound>
