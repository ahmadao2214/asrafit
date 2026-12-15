import React from 'react'
import {
  formatWorkoutClock,
  useSessionClock,
  workoutClockLabel,
  workoutPausedLabel,
  type SessionClockFields,
} from '../../../hooks/useSessionClock'
import { Supporting } from '../../system'

/**
 * The whole-workout clock in Execute's header: a quiet tabular readout of
 * active time ("12:04", "1:02:09" past an hour). It holds the once-a-second
 * tick itself, so only this text re-renders, not the screen around it.
 *
 * `paused` (the session reads paused: an Exit on another device, until the
 * athlete logs a set here) makes it read "Paused 12:04" in the same style, so
 * the clock standing still has a reason. Not from `pausedAt` alone: a capture
 * holds the clock still with it without the session being paused. It sits at
 * the row's end, so the word grows leftwards into the empty middle and
 * nothing else moves.
 */
export function WorkoutClock({
  startedAt,
  pausedAt,
  pausedSeconds,
  paused = false,
  testID,
}: SessionClockFields & { paused?: boolean; testID: string }) {
  const seconds = useSessionClock({ startedAt, pausedAt, pausedSeconds })
  if (!startedAt) return null
  return (
    <Supporting
      numeric
      accessibilityRole="timer"
      accessibilityLabel={paused ? workoutPausedLabel(seconds) : workoutClockLabel(seconds)}
      testID={testID}
    >
      {paused ? `Paused ${formatWorkoutClock(seconds)}` : formatWorkoutClock(seconds)}
    </Supporting>
  )
}
