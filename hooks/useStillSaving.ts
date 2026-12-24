import { STILL_SAVING_SHEET, STILL_SAVING_SHEET_OFFLINE } from '../lib/saveMessages'
import { useOfflineLine } from './useOffline'
import { useSlow } from './useSlow'

/** What a sheet says while its save is slow. */
export function useStillSaving(saving: boolean): string | null {
  const slow = useSlow(saving)
  const offline = useOfflineLine()
  if (!slow) return null
  return offline ? STILL_SAVING_SHEET_OFFLINE : STILL_SAVING_SHEET
}
