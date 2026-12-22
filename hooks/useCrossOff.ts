import { useEffect, useMemo, useState } from 'react'
import type { CrossOff } from '../components/calendar/MonthCalendar'
import { crossOffMs } from '../components/calendar/CalendarMarks'
import { crossedOffStore } from '../lib/crossedOffStorage'
import { useReducedMotion } from './useReducedMotion'

/**
 * The one moment on History (#260): the first time the athlete sees a workout
 * they finished today, its cross draws itself. `sessionIds` are the workouts
 * finished today. It plays once per workout on this device, only while the
 * calendar is in front of them, and never under Reduce Motion. Two finished
 * since the last visit are crossed off one after the other.
 *
 * Until it plays a cross is held back, so it can't show and then redraw.
 */
export function useCrossOff({
  athleteId,
  sessionIds,
  visible,
}: {
  athleteId: string | undefined
  sessionIds: readonly string[]
  /** The calendar itself is on screen, on today's month. */
  visible: boolean
}): CrossOff | null {
  const reduced = useReducedMotion()
  // What this device has crossed off, once it has been read for this athlete.
  // `unknown` can't be read: skip the moment rather than play it on every visit.
  const [seen, setSeen] = useState<{
    athleteId: string
    sessionIds: readonly string[] | 'unknown'
  }>()
  const [drawing, setDrawing] = useState<readonly string[]>([])

  useEffect(() => {
    if (!athleteId) return
    let active = true
    void crossedOffStore.read(athleteId).then((value) => {
      if (active) setSeen({ athleteId, sessionIds: value })
    })
    return () => {
      active = false
    }
  }, [athleteId])

  const key = sessionIds.join(' ')
  const known = seen !== undefined && seen.athleteId === athleteId ? seen.sessionIds : null
  // Still to play. All of today's until the device has answered.
  const due = useMemo(
    () => (key && known !== 'unknown' ? key.split(' ').filter((id) => !known?.includes(id)) : []),
    [key, known]
  )

  useEffect(() => {
    if (!athleteId || !known || due.length === 0 || !visible || reduced === null) return
    const today = key.split(' ')
    setSeen({ athleteId, sessionIds: today })
    void crossedOffStore.write(athleteId, today)
    if (!reduced) setDrawing(due)
  }, [athleteId, known, due, visible, reduced, key])

  useEffect(() => {
    if (drawing.length === 0) return
    const timer = setTimeout(() => setDrawing([]), crossOffMs(drawing.length))
    return () => clearTimeout(timer)
  }, [drawing])

  return useMemo(() => {
    if (reduced === true) return null
    if (drawing.length > 0) return { sessionIds: drawing, drawing: true }
    return athleteId && due.length > 0 ? { sessionIds: due, drawing: false } : null
  }, [reduced, drawing, athleteId, due])
}
