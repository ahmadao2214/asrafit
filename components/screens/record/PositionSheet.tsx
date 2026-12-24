import React, { useState } from 'react'
import { useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import { positionChangePreview, type SavedPosition } from '../../../lib/positionChange'
import { positionQuestion } from '../../../lib/positions'
import { SPACE } from '../../../lib/spaceScale'
import { resolveSportSlug, type Scheme, type Sport } from '../../../lib/sportTokens'
import { FeedbackError } from '../../feedback/FeedbackParts'
import { PositionPicker } from '../../position/PositionPicker'
import {
  ActionButton,
  MAX_FONT_SCALE,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
  useFontScale,
  useSystemRoles,
} from '../../system'

/** The sheet's own handle and title, and what sits under the field. */
const SHEET_TOP = 84
const SHEET_FOOT = 138
const SHEET_WIDTH = 402
const NOTE_LINE = 20

export interface PositionSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  /** The saved answer and the plan's category, as the sheet opened. */
  saved: SavedPosition
  /** The pick of a save that is in flight or failed, for a sheet opened again. */
  submitted?: string | null
  onSave: (position: string | null) => void
  saving?: boolean
  error?: string | null
  testID?: string
}

function PositionEditor({
  slug,
  saved,
  submitted,
  onSave,
  onClose,
  saving = false,
  error,
  width,
  height,
  noteHeight,
  testID,
}: Pick<PositionSheetProps, 'saved' | 'submitted' | 'onSave' | 'saving' | 'error'> & {
  slug: string
  onClose: () => void
  width: number
  height: number
  /** Room for its longest words, so a pick never moves the button. */
  noteHeight: number
  testID: string
}) {
  const roles = useSystemRoles()
  // Without a position nothing is picked: "Not sure yet" is an answer, not the lack of one
  const [choice, setChoice] = useState(
    submitted !== undefined ? submitted : (saved.position ?? undefined)
  )
  const { note, action, saves } = positionChangePreview(slug, saved, choice)
  const press = () => {
    if (choice === undefined) return
    if (saves) onSave(choice)
    else onClose()
  }
  return (
    <>
      <YStack pointerEvents={saving ? 'none' : 'auto'} opacity={saving ? 0.7 : 1}>
        <PositionPicker
          sport={slug}
          value={choice}
          onChange={(next) => {
            if (!saving) setChoice(next)
          }}
          width={width}
          height={height}
          ground={String(roles.instrumentBackground)}
          testID={`${testID}-picker`}
        />
      </YStack>
      {/* Always mounted, so a screen reader hears it when a pick changes it */}
      <YStack
        minH={noteHeight}
        justify="flex-end"
        accessibilityLiveRegion="polite"
        aria-live="polite"
        testID={`${testID}-note`}
      >
        <Supporting text="center">{note}</Supporting>
      </YStack>
      {error ? <FeedbackError testID={`${testID}-error`}>{error}</FeedbackError> : null}
      <ActionButton
        label={action ?? 'Switch my plan'}
        onPress={action && !saving ? press : undefined}
        disabled={!action}
        loading={saving}
        loadingLabel="Saving…"
        testID={`${testID}-save`}
      />
    </>
  )
}

/**
 * Profile's Position row (#499): the First Run's field again, and what a new
 * answer does to the plan. The plan changes from the next workout not started.
 */
export function PositionSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  testID = 'position-sheet',
  ...editor
}: PositionSheetProps) {
  const slug = resolveSportSlug(sport)
  const window = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const scale = Math.min(MAX_FONT_SCALE.running, Math.max(1, useFontScale()))
  const question = positionQuestion(slug)
  if (!question) return null

  // The whole screen under the status bar: the field needs the room it has in the First Run
  const tall = window.height - Math.max(insets.top, 12)
  const noteHeight = NOTE_LINE * 2 * scale
  const room = tall - SHEET_TOP - SHEET_FOOT - (noteHeight - NOTE_LINE * 2) - insets.bottom

  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SystemSheet
        open={open}
        onOpenChange={onOpenChange}
        sport={sport}
        scheme={scheme}
        title={question.title}
        snapPoints={[(100 * tall) / window.height]}
        testID={testID}
        headerAction={
          <TextAction
            label="Close"
            onPress={() => onOpenChange(false)}
            testID={`${testID}-close`}
          />
        }
      >
        <PositionEditor
          {...editor}
          slug={slug}
          onClose={() => onOpenChange(false)}
          width={Math.min(window.width, SHEET_WIDTH) - SPACE[4] * 2}
          height={room}
          noteHeight={noteHeight}
          testID={testID}
        />
      </SystemSheet>
    </SystemThemeProvider>
  )
}
