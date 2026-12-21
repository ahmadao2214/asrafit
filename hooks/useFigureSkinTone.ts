import { useEffect, useSyncExternalStore } from 'react'
import { skinToneStore } from '../lib/exerciseFigure/skinToneStorage'
import type { SkinTone } from '../lib/exerciseFigure/skinTone'

/** The skin tone the signed-in athlete's exercise figure is drawn in (B until they choose). */
export function useActiveSkinTone(): SkinTone {
  return useSyncExternalStore(skinToneStore.subscribe, skinToneStore.get, skinToneStore.get)
}

/** True while the signed-in athlete's latest choice is shown but not kept on the device. */
export function useSkinToneSaveFailed(): boolean {
  return useSyncExternalStore(
    skinToneStore.subscribe,
    skinToneStore.saveFailed,
    skinToneStore.saveFailed
  )
}

/**
 * Binds the figure's skin tone to this athlete, so a change of account never shows the
 * previous athlete's choice. Call it where the signed-in athlete is known.
 */
export function useBindSkinTone(athleteId: string | null | undefined): void {
  useEffect(() => {
    void skinToneStore.bind(athleteId ?? null)
  }, [athleteId])
}
