import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react'
import { Pressable } from 'react-native'
import { useActiveSkinTone } from '../../hooks/useFigureSkinTone'
import { useReducedMotion } from '../../hooks/useReducedMotion'
import type { Athlete } from '../../lib/exerciseFigure/athlete'
import { chalkPalette } from '../../lib/exerciseFigure/chalk/palette'
import {
  createPayoffSequencePlayer,
  type PayoffPhase,
  type PayoffPhaseInfo,
} from '../../lib/exerciseFigure/chalk/payoffSequence'
import { loadPropSdf } from '../../lib/exerciseFigure/props'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { ExerciseFigure } from './ExerciseFigure'
import { loadWebGPU } from './loadWebGPU'

export interface FirstRunPayoffFigureHandle {
  /** Play the opening again, from whatever is on screen. */
  replay: () => void
  /** Show one phase. Unlike `activePhase`, it also restarts the phase that is already showing. */
  selectPhase: (phase: PayoffPhase) => void
  /** The current phase, and how full each phase's bar is. Read it per frame for the bars. */
  getPhaseInfo: () => PayoffPhaseInfo
}

export interface FirstRunPayoffFigureProps {
  /** Slug, display name or legacy alias. */
  sport: Sport | string
  /** The sport's training category, 1 to 4: picks the moves for every sport but basketball. */
  categoryId?: number | null
  /** The board: the figure is drawn on its `instrumentBackground`. */
  scheme: Scheme
  /** `athleteForGender` of the athlete's gender. It goes to the figure and nowhere else. */
  athlete?: Athlete
  /** Hold one pose for each phase. Default: the device's Reduce Motion setting. */
  reduceMotion?: boolean
  /** Hold the current frame, for a figure behind a sheet. */
  paused?: boolean
  /**
   * The phase to show. Setting it to the phase already on screen does nothing, so it can be kept
   * in step with `onPhaseChange` without cutting the opening short.
   */
  activePhase?: PayoffPhase | null
  /** Plays the opening again whenever it changes. */
  replayKey?: string | number
  /** Told on mount and whenever the phase changes. */
  onPhaseChange?: (phase: PayoffPhase, info: PayoffPhaseInfo) => void
  /** Told on mount and whenever the beat or the cue changes. */
  onBeatChange?: (beat: string, info: PayoffPhaseInfo) => void
  /** A tap on the figure, which also replays it unless motion is reduced. */
  onPress?: () => void
  /** Size in points. */
  width: number
  height: number
  /**
   * Shown where the figure cannot be drawn (no WebGPU, or a GPU error). Default: nothing, and no
   * room kept for it. The handle and the callbacks work either way.
   */
  fallback?: ReactNode
  /** The figure cannot be drawn: told once, on mount without WebGPU or after a GPU error. */
  onUnavailable?: () => void
  /** What a screen reader calls the tap. */
  replayLabel?: string
  testID?: string
  ref?: Ref<FirstRunPayoffFigureHandle>
}

/** Whether this device can try to draw the figure. A GPU error later comes through `onUnavailable`. */
export function isPayoffFigureSupported(): boolean {
  return loadWebGPU() !== null
}

/**
 * The plan payoff's live athlete: base, jump, sport move and landing as one continuous
 * performance on one WebGPU canvas (`payoffSequence.ts`).
 */
export function FirstRunPayoffFigure({
  sport,
  categoryId,
  scheme,
  athlete = 'standard',
  reduceMotion,
  paused = false,
  activePhase,
  replayKey,
  onPhaseChange,
  onBeatChange,
  onPress,
  width,
  height,
  fallback,
  onUnavailable,
  replayLabel = 'Play the moves again',
  testID = 'first-run-payoff-figure',
  ref,
}: FirstRunPayoffFigureProps) {
  const deviceReduced = useReducedMotion() !== false
  const reduced = reduceMotion ?? deviceReduced
  const [failed, setFailed] = useState(false)
  // With nothing to draw there are no frames to advance the opening, so the phases hold still.
  const unavailable = failed || !isPayoffFigureSupported()
  const still = reduced || unavailable

  const told = useRef<PayoffPhaseInfo | null>(null)
  const callbacks = useRef({ onPhaseChange, onBeatChange, onUnavailable })
  useEffect(() => {
    callbacks.current = { onPhaseChange, onBeatChange, onUnavailable }
  })
  /** Counts held poses: a new one gives the canvas a new source, so it redraws its still frame. */
  const [held, setHeld] = useState(0)
  const stillRef = useRef(still)
  const report = useCallback((info: PayoffPhaseInfo) => {
    const last = told.current
    told.current = info
    if (stillRef.current) setHeld((n) => n + 1)
    if (info.phase !== last?.phase) callbacks.current.onPhaseChange?.(info.phase, info)
    if (info.beat !== last?.beat || info.cue !== last.cue)
      callbacks.current.onBeatChange?.(info.beat, info)
  }, [])

  const player = useMemo(
    () =>
      createPayoffSequencePlayer({
        sport,
        categoryId,
        athlete,
        reduceMotion: stillRef.current,
        onChange: report,
      }),
    [sport, categoryId, athlete, report]
  )
  useEffect(() => {
    stillRef.current = still
    player.setReduceMotion(still)
    report(player.getPhaseInfo())
  }, [player, still, report])
  useEffect(() => {
    if (unavailable) callbacks.current.onUnavailable?.()
  }, [unavailable])
  useEffect(() => {
    if (activePhase && activePhase !== player.getPhaseInfo().phase) player.selectPhase(activePhase)
  }, [player, activePhase])
  const playedKey = useRef(replayKey)
  useEffect(() => {
    if (playedKey.current === replayKey) return
    playedKey.current = replayKey
    player.replay()
  }, [player, replayKey])
  useImperativeHandle(
    ref,
    () => ({
      replay: player.replay,
      selectPhase: player.selectPhase,
      getPhaseInfo: player.getPhaseInfo,
    }),
    [player]
  )

  const pose = still ? held : 0
  const getPacked = useMemo(() => {
    void pose
    return (t: number) => player.packed(t)
  }, [player, pose])
  const propSdf = useMemo(() => loadPropSdf(player.consts.opens ?? player.consts.prop), [player])
  const tone = useActiveSkinTone()
  // The player inks the working muscles itself, frame by frame, over a figure with none.
  const palette = useMemo(() => chalkPalette('', sport, scheme, tone), [sport, scheme, tone])

  if (unavailable && fallback === undefined) return null
  return (
    <Pressable
      testID={testID}
      accessibilityRole={still ? undefined : 'button'}
      accessibilityLabel={still ? undefined : replayLabel}
      accessible={!still}
      disabled={still && !onPress}
      onPress={() => {
        player.replay()
        onPress?.()
      }}
      style={{ width, height }}
    >
      <ExerciseFigure
        createRenderer={player.createRenderer}
        getPacked={getPacked}
        propSdf={propSdf}
        palette={palette}
        width={width}
        height={height}
        paused={paused || still}
        decorative
        testID={`${testID}-canvas`}
        // Never the host's grey tile, not even for the render before this one goes.
        fallback={fallback ?? null}
        onError={() => setFailed(true)}
      />
    </Pressable>
  )
}
