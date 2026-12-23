import React, { useEffect, useRef } from 'react'
import { AccessibilityInfo, Platform } from 'react-native'
import { YStack } from 'tamagui'
import { APPEARANCES, APPEARANCE_COPY, type Appearance } from '../../lib/appearancePreference'
import type { Scheme, Sport } from '../../lib/sportTokens'
import { FeedbackError } from '../feedback/FeedbackParts'
import { ChoiceRow, SystemSheet, TextAction } from '../system'

export const APPEARANCE_SAVE_ERROR =
  "Couldn't save this on your device. It stays until the app closes. Choose again to retry."

/** Said when a choice couldn't be kept and the sheet is already closed. */
export const APPEARANCE_NOT_KEPT = "Appearance couldn't be saved on this device."

interface AppearanceSheetProps {
  open: boolean
  value: Appearance
  onChange: (next: Appearance) => void
  onClose: () => void
  sport: Sport | string
  scheme: Scheme
  /** The last choice applied but couldn't be kept on this device. */
  saveFailed?: boolean
}

/** App settings → Appearance. A choice repaints the whole app at once, this sheet included. */
export function AppearanceSheet({
  open,
  value,
  onChange,
  onClose,
  sport,
  scheme,
  saveFailed = false,
}: AppearanceSheetProps) {
  // Say a failure once, when it happens; never again on a remount or on reopening (as
  // SkinToneSheet does). The message's alert role speaks on web only: iOS has no live
  // region and FeedbackError sets none for Android, so both are told here, open or closed.
  const failedBefore = useRef(saveFailed)
  useEffect(() => {
    const appeared = saveFailed && !failedBefore.current
    failedBefore.current = saveFailed
    if (!appeared || Platform.OS === 'web') return
    AccessibilityInfo.announceForAccessibility(open ? APPEARANCE_SAVE_ERROR : APPEARANCE_NOT_KEPT)
  }, [saveFailed, open])
  return (
    <SystemSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      sport={sport}
      scheme={scheme}
      title="Appearance"
      testID="settings-appearance-sheet"
      headerAction={<TextAction label="Done" onPress={onClose} testID="settings-appearance-done" />}
    >
      <YStack
        gap="$2"
        role="radiogroup"
        accessibilityRole="radiogroup"
        accessibilityLabel="Appearance"
        aria-label="Appearance"
      >
        {APPEARANCES.map((option) => (
          <ChoiceRow
            key={option}
            label={APPEARANCE_COPY[option].label}
            supporting={APPEARANCE_COPY[option].supporting}
            selected={option === value}
            onPress={() => onChange(option)}
            sport={sport}
            scheme={scheme}
            testID={`settings-appearance-${option}`}
          />
        ))}
      </YStack>
      {saveFailed ? (
        <FeedbackError testID="settings-appearance-error">{APPEARANCE_SAVE_ERROR}</FeedbackError>
      ) : null}
    </SystemSheet>
  )
}
