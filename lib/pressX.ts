import { Platform, type GestureResponderEvent } from 'react-native'

/**
 * Where a press landed, from the left edge of what was pressed. Native presses
 * carry `locationX`; react-native-web clicks may not, so they measure `clientX`
 * against the element. Not a finite number: the press is ignored.
 */
export function pressX(e: GestureResponderEvent, fallback?: Element | null): number {
  const ne = e.nativeEvent as unknown as {
    locationX?: number
    clientX?: number
    pageX?: number
  }
  const target = (e as unknown as { currentTarget?: unknown }).currentTarget as
    | { getBoundingClientRect?: () => { left: number } }
    | null
    | undefined
  const rectOf = target?.getBoundingClientRect ? target : (fallback ?? null)
  const client = ne.clientX ?? ne.pageX
  if (Platform.OS === 'web' || !Number.isFinite(ne.locationX)) {
    if (rectOf?.getBoundingClientRect && Number.isFinite(client)) {
      const x = (client as number) - rectOf.getBoundingClientRect().left
      if (Number.isFinite(x)) return x
    }
  }
  return Number.isFinite(ne.locationX) ? (ne.locationX as number) : Number.NaN
}
