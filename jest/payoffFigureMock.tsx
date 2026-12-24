/**
 * Stands in for the finish's live figure, which needs WebGPU. A test reads the
 * props it was given, moves its clock with `payoff.info`, and sees the calls
 * made to its handle.
 *
 *   jest.mock('<path>/FirstRunPayoffFigure', () => jest.requireActual('<path>/jest/payoffFigureMock'))
 */
import { useImperativeHandle } from 'react'
import { View } from 'react-native'
import type { FirstRunPayoffFigureProps } from '../components/exercise-figure/FirstRunPayoffFigure'
import type { PayoffPhaseInfo } from '../lib/exerciseFigure/chalk/payoffSequence'

const OPENING: PayoffPhaseInfo = {
  mode: 'open',
  phase: 'build',
  beat: 'base',
  cue: 'build',
  progress: [0, 0, 0],
}

export const payoff = {
  replay: jest.fn(),
  selectPhase: jest.fn(),
  info: OPENING,
  reset() {
    payoff.replay.mockClear()
    payoff.selectPhase.mockClear()
    payoff.info = OPENING
  },
}

export const isPayoffFigureSupported = () => true

export function FirstRunPayoffFigure({ ref, ...props }: FirstRunPayoffFigureProps) {
  useImperativeHandle(ref, () => ({
    replay: payoff.replay,
    selectPhase: payoff.selectPhase,
    getPhaseInfo: () => payoff.info,
  }))
  return <View testID="first-run-payoff-figure" {...(props as object)} />
}
