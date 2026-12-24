import { useEffect, useMemo, useState } from 'react'
import { CROSS_MS } from '../components/calendar/CalendarMarks'
import { crossedOffStore } from '../lib/crossedOffStorage'
import { useReducedMotion } from './useReducedMotion'

/** The finished workouts whose crosses draw themselves, one at a time. */
export interface CrossOff {
  /** Still to draw, so not shown yet. */
  heldBack: readonly string[]
  drawing: string | null
}

/** A beat before each cross, for the athlete to find the week. Longer than a cross takes. */
const BEAT_MS = 400
/**
 * How many the device remembers. Yesterday's stay on it, because travel can
 * put a workout crossed off yesterday back on today.
 */
const REMEMBERED = 20

/**
 * The one moment on History (#260): the first time the athlete sees a workout
 * they finished today, its cross draws itself. `sessionIds` are the workouts
 * finished today. Each plays once on this
 * device, only while the weeks are in front of the athlete, and never under
 * Reduce Motion. Two finished since the last visit are drawn one after the
 * other.
 *
 * Until it plays a cross is held back, so it can't show and then redraw. It
 * counts as played when its first stroke starts: one the athlete looked away
 * from before that is still to come.
 */
export function useCrossOff({
  athleteId,
  sessionIds,
  visible,
  nowAt,
}: {
  athleteId: string | undefined
  sessionIds: readonly string[]
  /** The weeks are in front of the athlete, with nothing over them. */
  visible: boolean
  /** Where this week's column is on the screen. Null while any of it is out of view. Keep the same function. */
  nowAt: () => string | null
}): CrossOff | null {
  const reduced = useReducedMotion()
  // What this device has crossed off, once it has been read for this athlete.
  // `unknown` can't be read: skip the moment rather than play it on every visit.
  const [seen, setSeen] = useState<{
    athleteId: string
    sessionIds: readonly string[] | 'unknown'
  }>()
  const [drawing, setDrawing] = useState<string | null>(null)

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
    if (!athleteId || !known || known === 'unknown' || due.length === 0) return
    if (!visible || reduced === null) return
    const remember = (played: readonly string[]) => {
      const all = [...played, ...known].slice(0, REMEMBERED)
      setSeen({ athleteId, sessionIds: all })
      void crossedOffStore.write(athleteId, all)
    }
    if (reduced) {
      remember(due)
      return
    }
    let was = nowAt()
    const play = () => {
      // Scrolled away, or still moving under a swipe: look again in a beat
      const at = nowAt()
      if (at === null || at !== was) {
        was = at
        timer = setTimeout(play, BEAT_MS)
        return
      }
      remember(due.slice(0, 1))
      setDrawing(due[0])
    }
    let timer = setTimeout(play, BEAT_MS)
    return () => clearTimeout(timer)
  }, [athleteId, known, due, visible, reduced, nowAt])

  useEffect(() => {
    if (drawing === null) return
    const timer = setTimeout(() => setDrawing(null), CROSS_MS)
    return () => clearTimeout(timer)
  }, [drawing])

  return useMemo(() => {
    if (reduced === true || !athleteId || (due.length === 0 && drawing === null)) return null
    return { heldBack: due, drawing }
  }, [reduced, drawing, athleteId, due])
}
