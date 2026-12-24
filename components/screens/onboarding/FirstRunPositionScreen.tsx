import React from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { positionQuestion } from '../../../lib/positions'
import { STAGE_GUTTER, STAGE_MAX_WIDTH, questionRoom } from '../../../lib/firstRunStage'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { PositionPicker } from '../../position/PositionPicker'
import { FirstRunShell } from './FirstRunShell'
import type { FirstRunScorebugSummary } from './FirstRunScorebug'
import { useStageWindow } from './FirstRunStage'

export interface FirstRunPositionScreenProps {
  sport: Sport | string
  scheme: Scheme
  scorebug?: FirstRunScorebugSummary
  /** An id in `lib/positions`, `null` for "Not sure yet", `undefined` before an answer. */
  position: string | null | undefined
  onSelectPosition: (position: string | null) => void
  onContinue: () => void
  onBack?: () => void
  primaryLabel?: string
  testID?: string
}

/**
 * First Run: what the athlete plays, right after the sport. They tap their part
 * of the field. Continue waits for an answer, and "Not sure yet" is one.
 */
export function FirstRunPositionScreen({
  sport,
  scheme,
  scorebug,
  position,
  onSelectPosition,
  onContinue,
  onBack,
  primaryLabel = 'Continue',
  testID = 'first-run-position-screen',
}: FirstRunPositionScreenProps) {
  const slug = resolveSportSlug(sport)
  const window = useStageWindow()
  const room = questionRoom(window, useSafeAreaInsets())
  const question = positionQuestion(slug)
  if (!question) return null

  return (
    <FirstRunShell
      sport={slug}
      scheme={scheme}
      step="position"
      scorebug={{ asksPosition: true, ...scorebug, position }}
      title={question.title}
      primaryLabel={primaryLabel}
      primaryDisabled={position === undefined}
      onPrimaryPress={onContinue}
      onBack={onBack}
      testID={testID}
    >
      <PositionPicker
        sport={slug}
        value={position}
        onChange={onSelectPosition}
        width={Math.min(window.width, STAGE_MAX_WIDTH) - STAGE_GUTTER * 2}
        height={room}
      />
    </FirstRunShell>
  )
}
