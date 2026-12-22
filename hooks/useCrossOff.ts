import { useEffect, useState } from 'react'
import type { CrossOff } from '../components/calendar/MonthCalendar'
import { CROSS_OFF_MS } from '../components/calendar/CalendarMarks'
import { crossedOffStore } from '../lib/crossedOffStorage'
import { useReducedMotion } from './useReducedMotion'

/**
 * The one moment on History (#260): the first time the athlete sees a workout
 * they finished today, its cross draws itself. `sessionId` is that workout,
 * or null when there is none. It plays once per workout on this device, only
 * while the screen is in front of them, and never under Reduce Motion.
 *
 * Until it plays the cross is held back, so it can't show and then redraw.
 */
export function useCrossOff({
  athleteId,
  sessionId,
  visible,
}: {
  athleteId: string | undefined
  sessionId: string | null
  /** The screen is focused and the day is on it. */
  visible: boolean
}): CrossOff | null {
  const reduced = useReducedMotion()
  // What this device last crossed off, once it has been read for this athlete
  const [last, setLast] = useState<{
    athleteId: string
    sessionId: string | null
  }>()
  const [drawing, setDrawing] = useState<string | null>(null)
  // Unreadable: skip the moment rather than risk playing it on every visit
  const [unknown, setUnknown] = useState(false)

  useEffect(() => {
    if (!athleteId) return
    let active = true
    void crossedOffStore.read(athleteId).then((value) => {
      if (!active) return
      setUnknown(value === 'unknown')
      setLast({ athleteId, sessionId: value })
    })
    return () => {
      active = false
    }
  }, [athleteId])

  const known = last !== undefined && last.athleteId === athleteId
  const due = known && !unknown && sessionId !== null && last.sessionId !== sessionId

  useEffect(() => {
    if (!due || !visible || reduced === null || !athleteId) return
    setLast({ athleteId, sessionId })
    void crossedOffStore.write(athleteId, sessionId)
    if (!reduced) setDrawing(sessionId)
  }, [due, visible, reduced, athleteId, sessionId])

  useEffect(() => {
    if (!drawing) return
    const timer = setTimeout(() => setDrawing(null), CROSS_OFF_MS)
    return () => clearTimeout(timer)
  }, [drawing])

  if (sessionId === null || reduced === true) return null
  if (drawing === sessionId) return { sessionId, drawing: true }
  if (athleteId && (!known || due)) return { sessionId, drawing: false }
  return null
}
