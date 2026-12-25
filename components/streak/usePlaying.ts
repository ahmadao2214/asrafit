import { useCallback, useEffect, useRef, useState } from 'react'
import { useScreenFocused } from '../../hooks/useScreenFocused'
import { captureBoundaryError } from '../../lib/sentry'

/** The longest step one frame takes: after a stall the move carries on, it doesn't jump. */
const LONGEST_FRAME = 0.05
/** The fire doesn't wait longer than this for the athlete. */
const ATHLETE_WAIT_MS = 1500

export const report = (error: unknown) =>
  captureBoundaryError(error instanceof Error ? error : new Error(String(error)), {
    boundary: 'streak-picture',
  })

/** The fire and the athlete appear together. True once they can, or once it waited enough. */
export function useAthleteReady(nobody: boolean) {
  const [ready, setReady] = useState(nobody)
  useEffect(() => {
    if (ready) return
    const timer = setTimeout(() => setReady(true), ATHLETE_WAIT_MS)
    return () => clearTimeout(timer)
  }, [ready])
  return [ready, setReady] as const
}

interface Playing {
  /** What moves. The same one goes on when only the drawing changes. */
  play: {
    readonly still: boolean
    advance(seconds: number): void
    /** Takes the finger off it, if it answers one. */
    cancel?(): void
  }
  /** Draws it as it is now. */
  draw: () => void
  ready: boolean
  /** It is there to make its move once, and `onGrow` hears when that starts. */
  grow: boolean
  onGrow?: () => void
  /** Whether it will move, before the first frame. */
  moves: boolean
  /** It can't go on from where it is: whoever shows it makes a new one, at rest. */
  onBroken: () => void
}

/** Runs a streak's picture until it is still, while its screen is in front. */
export function usePlaying({ play, draw, ready, grow, onGrow, moves, onBroken }: Playing) {
  const focused = useScreenFocused()
  // The athlete's hair comes to rest while the fire does
  const [live, setLive] = useState(moves)
  const began = useRef(onGrow)
  useEffect(() => {
    began.current = onGrow
  }, [onGrow])
  /** Asks for frames again after a touch. Null while it can't move. */
  const again = useRef<(() => void) | null>(null)

  useEffect(() => {
    let frame = 0
    let last = 0
    let told = false
    const tell = (error: unknown) => {
      if (!told) report(error)
      told = true
    }
    /** A frame that can't be drawn is left out: what is up stays up until the next one. */
    const show = () => {
      try {
        draw()
      } catch (error) {
        tell(error)
      }
    }
    const tick = (now: number) => {
      frame = 0
      try {
        play.advance(last ? Math.min(LONGEST_FRAME, Math.max(0, now - last) / 1000) : 0)
      } catch (error) {
        tell(error)
        onBroken()
        return
      }
      last = now
      show()
      setLive(!play.still)
      if (!play.still) frame = requestAnimationFrame(tick)
    }
    setLive(!play.still)
    if (!ready) return
    show()
    if (!focused) return
    // With Reduce Motion there is no move, but this was its one showing
    if (grow) began.current?.()
    const start = () => {
      if (frame || play.still) return
      last = 0
      frame = requestAnimationFrame(tick)
    }
    again.current = start
    start()
    return () => {
      again.current = null
      cancelAnimationFrame(frame)
      // The finger lifts where nothing hears it, so it would come back still held
      play.cancel?.()
    }
  }, [play, draw, ready, focused, grow, onBroken])

  const wake = useCallback(() => again.current?.(), [])
  return { live, wake, again }
}
