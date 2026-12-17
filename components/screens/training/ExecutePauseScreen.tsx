import { BugAction } from '../../feedback/BugAction'
import React, { useEffect, useRef } from 'react'
import { Platform } from 'react-native'
import { XStack, YStack } from 'tamagui'
import { RADIUS_ROLES } from '../../../lib/spaceScale'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { ExecuteData } from '../../../lib/workoutScreens'
import {
  ActionButton,
  Body,
  DIVIDER_OPACITY,
  SectionTitle,
  SystemThemeProvider,
  TextAction,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { ExecuteView } from './ExecuteView'
import { Scrim } from './TrainingParts'

export interface ExecuteDialogProps {
  bugScreen?: 'pause' | 'check_in_prompt'
  title: string
  body: string
  /** The one filled button. */
  primaryLabel: string
  onPrimary?: () => void
  /** The primary request is in flight. */
  busy?: boolean
  /** The second action, as text. */
  secondaryLabel: string
  onSecondary?: () => void
  testID: string
}

/**
 * A dialog over its scrim, on the instrument ground: one filled button and
 * one text action. Drawn over Execute and over the finish summary.
 */
export function ExecuteDialog({
  bugScreen = 'pause',
  title,
  body,
  primaryLabel,
  onPrimary,
  busy = false,
  secondaryLabel,
  onSecondary,
  testID,
}: ExecuteDialogProps) {
  const roles = useSystemRoles()
  const dialogRef = useRef<unknown>(null)

  useEffect(() => {
    if (Platform.OS !== 'web') return
    const previous = document.activeElement as HTMLElement | null
    const container = dialogRef.current as HTMLElement | null
    const firstFocusable = container?.querySelector<HTMLElement>(
      'button, [role="button"], [tabindex]:not([tabindex="-1"])'
    )
    firstFocusable?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault()
        onSecondary?.()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      previous?.focus?.()
    }
  }, [onSecondary])

  return (
    <>
      <Scrim testID={`${testID}-scrim`} />
      <YStack position="absolute" t={0} r={0} b={0} l={0} justify="center" px="$4">
        <YStack
          ref={dialogRef as never}
          testID={`${testID}-dialog`}
          role="alertdialog"
          aria-modal
          aria-label={title}
          accessibilityViewIsModal
          bg={roles.instrumentBackground}
          rounded={RADIUS_ROLES.sheet}
          borderWidth={1}
          borderColor={hexWithAlpha(roles.words, DIVIDER_OPACITY)}
          p="$4"
          gap="$3"
        >
          <YStack gap="$1.5">
            <XStack items="center">
              <YStack flex={1}>
                <SectionTitle testID={`${testID}-dialog-title`}>{title}</SectionTitle>
              </YStack>
              <BugAction screen={bugScreen} control="dialog" />
            </XStack>
            <Body testID={`${testID}-dialog-body`}>{body}</Body>
          </YStack>
          <YStack gap="$1">
            <ActionButton
              label={primaryLabel}
              onPress={onPrimary}
              loading={busy}
              testID={`${testID}-primary`}
            />
            <TextAction
              label={secondaryLabel}
              onPress={onSecondary}
              testID={`${testID}-keep-going`}
            />
          </YStack>
        </YStack>
      </YStack>
    </>
  )
}

export interface ExecutePauseOverlayProps {
  onKeepGoing?: () => void
  onPauseAndExit?: () => void
  /** The pause is being saved. */
  pausing?: boolean
  testID: string
}

/** The pause and exit dialog over its scrim, to draw over Execute. */
export function ExecutePauseOverlay({
  onKeepGoing,
  onPauseAndExit,
  pausing,
  testID,
}: ExecutePauseOverlayProps) {
  return (
    <ExecuteDialog
      title="Pause this workout?"
      body="Your logged sets are saved. Pick up where you left off from Today."
      primaryLabel="Pause and exit"
      onPrimary={onPauseAndExit}
      busy={pausing}
      secondaryLabel="Keep going"
      onSecondary={onKeepGoing}
      testID={testID}
    />
  )
}

export interface ExecutePauseScreenProps extends Omit<ExecutePauseOverlayProps, 'testID'> {
  sport?: Sport | string
  scheme?: Scheme
  /** Execute, beneath the dialog. */
  execute: ExecuteData
  testID?: string
}

/**
 * Execute with the pause and exit dialog (Instrument). No court. The
 * dialog's one filled button pauses and exits; keeping going is text.
 */
export function ExecutePauseScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'execute-pause',
  execute,
  ...pause
}: ExecutePauseScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <ExecuteView
        sport={sport}
        scheme={scheme}
        data={execute}
        testID={`${testID}-execute`}
        hiddenFromAccessibility
        overlay={<ExecutePauseOverlay {...pause} testID={testID} />}
      />
    </SystemThemeProvider>
  )
}
