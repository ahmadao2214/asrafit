import { useEffect, useRef } from 'react'

/** What a sheet shows: `value` while it is open, and the last of it while the sheet slides away. */
export function useWhileOpen<T>(value: T, isOpen: boolean): T {
  const last = useRef(value)
  useEffect(() => {
    if (isOpen) last.current = value
  }, [value, isOpen])
  return isOpen ? value : last.current
}
