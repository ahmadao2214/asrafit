import React, { useState } from 'react'
import { YStack } from 'tamagui'
import { PROFILE_NAME_MAX, normalizeProfileName } from '../../../lib/profileName'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { FeedbackError, FeedbackField, FieldLabel } from '../../feedback/FeedbackParts'
import {
  ActionButton,
  Body,
  Supporting,
  SystemSheet,
  SystemThemeProvider,
  TextAction,
} from '../../system'

export interface NameSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport: Sport | string
  scheme: Scheme
  /** The saved name as the sheet opened. */
  saved: string
  submitted?: string
  /** Shown read-only: changing the email comes later. */
  email?: string | null
  onSave: (name: string) => void
  saving?: boolean
  error?: string | null
  testID?: string
}

function NameEditor({
  saved,
  submitted,
  email,
  onSave,
  saving = false,
  error,
  testID,
}: Pick<NameSheetProps, 'saved' | 'submitted' | 'email' | 'onSave' | 'saving' | 'error'> & {
  testID: string
}) {
  const [draft, setDraft] = useState(submitted ?? saved)
  const name = normalizeProfileName(draft)
  // Compare trimmed to trimmed: padding alone, on either side, isn't a change.
  const canSave = name !== null && name !== saved.trim() && !saving
  const save = canSave ? () => onSave(name) : undefined
  return (
    <>
      <FeedbackField
        label="Name"
        value={draft}
        onChangeText={setDraft}
        inputProps={{
          autoCapitalize: 'words',
          autoComplete: 'name',
          autoCorrect: false,
          editable: !saving,
          selectTextOnFocus: true,
          returnKeyType: 'done',
          onSubmitEditing: save,
        }}
        testID={`${testID}-input`}
      />
      {draft.trim() === '' ? (
        <Supporting testID={`${testID}-empty`}>Enter your name to save it.</Supporting>
      ) : null}
      {draft.trim().length > PROFILE_NAME_MAX ? (
        <Supporting>Use {PROFILE_NAME_MAX} characters or fewer.</Supporting>
      ) : null}
      {email ? (
        <YStack gap="$1" testID={`${testID}-email`}>
          <FieldLabel>Email</FieldLabel>
          <Body>{email}</Body>
          <Supporting>Changing your email comes later.</Supporting>
        </YStack>
      ) : null}
      {error ? <FeedbackError testID={`${testID}-error`}>{error}</FeedbackError> : null}
      <ActionButton
        label="Save"
        onPress={save}
        disabled={!canSave && !saving}
        loading={saving}
        loadingLabel="Saving…"
        testID={`${testID}-save`}
      />
    </>
  )
}

/** Profile's name: edit it, then Save or Cancel. Email is shown but can't change here yet. */
export function NameSheet({
  open,
  onOpenChange,
  sport,
  scheme,
  testID = 'name-sheet',
  ...editor
}: NameSheetProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <SystemSheet
        open={open}
        onOpenChange={onOpenChange}
        sport={sport}
        scheme={scheme}
        title="Name"
        testID={testID}
        headerAction={
          <TextAction
            label={editor.saving ? 'Close' : 'Cancel'}
            onPress={() => onOpenChange(false)}
            testID={`${testID}-cancel`}
          />
        }
      >
        <NameEditor {...editor} testID={testID} />
      </SystemSheet>
    </SystemThemeProvider>
  )
}
