import { TYPE_SCALE } from '../../../lib/typeScale'
import React, { type ReactNode } from 'react'
import { Platform, Text } from 'react-native'
import {
  Bot,
  ChartNoAxesColumn,
  Clipboard,
  ClipboardCheck,
  Contrast,
  Dumbbell,
  FileText,
  HeartPulse,
  LifeBuoy,
  PersonStanding,
  ScanEye,
  Shield,
  Trash2,
} from '@tamagui/lucide-icons'
import { XStack, YStack } from 'tamagui'
import { APP_NAME } from '../../../lib/appName'
import { CONNECTOR_NAME } from '../../../lib/connectorPrompt'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { setupLabel, type EquipmentSetup } from '../../../lib/trainingEquipment'
import { Body, Divider, Overline, Supporting, TextAction } from '../../system'
import { RecordGroup, RecordRow } from './RecordRow'
import { RecordShell } from './RecordShell'

/** A row's note while the athlete's choice isn't kept on the device. */
export const NOT_SAVED = 'Not saved on this device'
export const SKIN_TONE_NOT_SAVED = NOT_SAVED

export type SettingsRowId =
  | 'equipment'
  | 'skin-tone'
  | 'appearance'
  | 'support'
  | 'privacy'
  | 'terms'
  | 'disclaimer'
  | 'analytics'
  | 'delete'

/** Works in any assistant that takes a remote MCP connector. */
export const CONNECTOR_STEPS = [
  'In your assistant’s settings, open Connectors and add a custom connector.',
  `Name it ${CONNECTOR_NAME} and paste the address above.`,
  'Connect, and sign in with the same account you use in this app.',
  'Ask “What’s my workout today?” A change to a day waits for you to accept it.',
] as const

/** How to copy the address by hand: a long press on a phone, a selection on the web. */
export const ADDRESS_HINT =
  Platform.OS === 'web'
    ? 'Select the address to copy it.'
    : 'Touch and hold the address to copy it.'

/**
 * One line for both states: the switch shows on or off, and a line that
 * changed with it reflowed the row on Android.
 */
export const ANALYTICS_SUPPORTING_COPY = 'App activity and workout stats.'
export const ASSISTANT_ON_COPY =
  'Assistants you’ve signed in can read your program. Turn off to stop them.'
export const ASSISTANT_OFF_COPY = 'Off. No assistant can read or change your program.'
export const ASSISTANT_RESTRICTED_COPY =
  'Turn off to withdraw permission for all connected assistants.'
/**
 * The replay switch names its provider and what the replay is for. Each
 * platform has one recorder (lib/sessionReplayGate.ts): Sentry on iOS and
 * Android, PostHog on web.
 */
export const REPLAY_ROW_COPY = {
  sentry: {
    label: 'Send masked screen replays when something breaks',
    supporting:
      'Sentry gets a masked replay of the moments before an error, to help fix it. Sign-in, intake, Profile and Settings are never recorded.',
  },
  posthog: {
    label: 'Help test with masked screen replays',
    supporting:
      'PostHog gets a masked replay of your visit, to find what’s confusing. Sign-in, intake, Profile and Settings are never recorded.',
  },
} as const

export interface SettingsReplayRow {
  provider: keyof typeof REPLAY_ROW_COPY
  on: boolean
  onToggle: (next: boolean) => void
}

export interface SettingsScreenProps {
  sport: Sport | string
  scheme: Scheme
  equipmentSetup?: EquipmentSetup
  /** The exercise figure's skin tone name, e.g. "Medium light". Omitted: no row. */
  skinToneLabel?: string
  /** The skin tone shown isn't kept on this device: the row says so. */
  skinToneSaveFailed?: boolean
  /** The chosen appearance's name, e.g. "Use device". Omitted: no row. */
  appearanceLabel?: string
  /** The appearance shown isn't kept on this device: the row says so. */
  appearanceSaveFailed?: boolean
  /**
   * The MCP connector address. A real build derives it from its Convex
   * URL; `null` says the build has none. Defaults to a sample.
   */
  connectorAddress?: string | null
  /** Hides the AI assistant section (nobody signed in, or the server can't offer it). */
  showAssistant?: boolean
  /** The assistant section is open. It starts closed (#267). */
  assistantExpanded?: boolean
  onToggleAssistantExpanded?: () => void
  assistantChecked?: boolean
  /** The athlete's saved permission. Off hides the address and setup steps. */
  assistantOn?: boolean
  /** An earlier yes the server can't offer now: it can be taken back, and the connector stays hidden. */
  assistantRestricted?: boolean
  /** Turning on should ask first; turning off should take effect at once. */
  onToggleAssistant?: (next: boolean) => void
  assistantSaving?: boolean
  assistantError?: string | null
  /** The setup-prompt action: "Copy setup prompt" (web), "Copied", or "Share setup prompt" (native). */
  promptLabel?: string
  promptAccessibilityLabel?: string
  /** Shows the done icon after a copy. */
  promptCopied?: boolean
  /** Read by screen readers after a copy. Set (even to '') to mount the live region. */
  promptStatus?: string
  onCopyPrompt?: () => void
  /** Hides the Privacy group (no signed-in athlete). */
  showPrivacy?: boolean
  analyticsOn?: boolean
  /** Flips analytics. Without it, the row calls `onOpenRow('analytics')`. */
  onToggleAnalytics?: (next: boolean) => void
  /** This platform's replay switch, shown only when the gate allows it. */
  replay?: SettingsReplayRow | null
  /** A preference is saving: the switches wait. */
  privacySaving?: boolean
  privacyError?: string | null
  onOpenRow?: (row: SettingsRowId) => void
  /** Hides the Account group (no signed-in athlete). */
  showAccount?: boolean
  onDeleteAccount?: () => void
  onBack?: () => void
  /** Rendered after the screen (the disclaimer and delete sheets). */
  overlay?: ReactNode
  testID?: string
}

/**
 * App settings: training equipment, the figure's skin tone, appearance, privacy,
 * the AI assistant's access and (once allowed) its connector, support and legal,
 * then delete. No sport theme picker, no promo, no filled button. Delete stays a
 * row of words. Sign out lives on Profile.
 */
export function SettingsScreen({
  sport,
  scheme,
  equipmentSetup,
  skinToneLabel,
  skinToneSaveFailed = false,
  appearanceLabel,
  appearanceSaveFailed = false,
  connectorAddress = 'https://example.convex.site/mcp',
  showAssistant = true,
  assistantExpanded = false,
  onToggleAssistantExpanded,
  assistantChecked = false,
  assistantOn = true,
  assistantRestricted = false,
  onToggleAssistant,
  assistantSaving = false,
  assistantError = null,
  promptLabel = 'Copy setup prompt',
  promptAccessibilityLabel,
  promptCopied = false,
  promptStatus,
  onCopyPrompt,
  showPrivacy = true,
  analyticsOn = true,
  onToggleAnalytics,
  replay = null,
  privacySaving = false,
  privacyError = null,
  onOpenRow,
  showAccount = true,
  onDeleteAccount,
  onBack,
  overlay,
  testID = 'settings',
}: SettingsScreenProps) {
  const open = (row: SettingsRowId) => () => onOpenRow?.(row)
  const toggleAnalytics = onToggleAnalytics
    ? () => onToggleAnalytics(!analyticsOn)
    : open('analytics')
  // With no address there is nothing to turn on, but a yes can still be taken back
  const showSwitch = Boolean(connectorAddress) || assistantOn

  return (
    <RecordShell
      sport={sport}
      scheme={scheme}
      title="App settings"
      onBack={onBack}
      overlay={overlay}
      testID={testID}
    >
      {equipmentSetup ? (
        <RecordGroup
          sport={sport}
          scheme={scheme}
          label="Training"
          testID={`${testID}-training-group`}
        >
          <RecordRow
            icon={Dumbbell}
            label="Training equipment"
            value={setupLabel(equipmentSetup)}
            onPress={open('equipment')}
            testID={`${testID}-equipment`}
          />
        </RecordGroup>
      ) : null}
      {skinToneLabel ? (
        <RecordGroup
          sport={sport}
          scheme={scheme}
          label="Exercise figure"
          testID={`${testID}-figure-group`}
        >
          <RecordRow
            icon={PersonStanding}
            label="Skin tone"
            value={skinToneLabel}
            supporting={skinToneSaveFailed ? SKIN_TONE_NOT_SAVED : undefined}
            accessibilityLabel={
              skinToneSaveFailed
                ? `Skin tone, ${skinToneLabel}, ${SKIN_TONE_NOT_SAVED.toLowerCase()}`
                : undefined
            }
            onPress={open('skin-tone')}
            testID={`${testID}-skin-tone`}
          />
        </RecordGroup>
      ) : null}
      {appearanceLabel ? (
        <RecordGroup
          sport={sport}
          scheme={scheme}
          label="Display"
          testID={`${testID}-display-group`}
        >
          <RecordRow
            icon={Contrast}
            label="Appearance"
            value={appearanceLabel}
            supporting={appearanceSaveFailed ? NOT_SAVED : undefined}
            accessibilityLabel={
              appearanceSaveFailed
                ? `Appearance, ${appearanceLabel}, ${NOT_SAVED.toLowerCase()}`
                : undefined
            }
            onPress={open('appearance')}
            testID={`${testID}-appearance`}
          />
        </RecordGroup>
      ) : null}
      {showPrivacy ? (
        <YStack gap="$2" testID={assistantChecked ? `${testID}-access-checked` : undefined}>
          <RecordGroup
            sport={sport}
            scheme={scheme}
            label="Privacy"
            testID={`${testID}-privacy-group`}
          >
            <RecordRow
              icon={ChartNoAxesColumn}
              label="Share usage analytics"
              supporting={ANALYTICS_SUPPORTING_COPY}
              checked={analyticsOn}
              disabled={privacySaving}
              onPress={toggleAnalytics}
              testID={`${testID}-analytics`}
            />
            {replay && analyticsOn ? (
              <RecordRow
                icon={ScanEye}
                label={REPLAY_ROW_COPY[replay.provider].label}
                supporting={REPLAY_ROW_COPY[replay.provider].supporting}
                checked={replay.on}
                disabled={privacySaving}
                onPress={() => replay.onToggle(!replay.on)}
                testID={`${testID}-replay`}
              />
            ) : null}
          </RecordGroup>
          {privacyError ? (
            <Supporting role="alert" testID={`${testID}-privacy-error`}>
              {privacyError}
            </Supporting>
          ) : null}
        </YStack>
      ) : null}

      {showAssistant ? (
        <YStack gap="$2" testID={`${testID}-assistant`}>
          {/* One row that opens in place (#267): most athletes never need the setup */}
          <RecordGroup
            sport={sport}
            scheme={scheme}
            label="Assistant"
            testID={`${testID}-assistant-group`}
          >
            <RecordRow
              icon={Bot}
              label="Connect your AI assistant"
              // Closed, the row says whether access is on; open, the switch says it
              value={assistantExpanded ? undefined : assistantOn ? 'On' : 'Off'}
              expanded={assistantExpanded}
              onPress={onToggleAssistantExpanded}
              testID={`${testID}-assistant-row`}
            />
            {assistantExpanded ? (
              <Supporting px="$4" py="$3" testID={`${testID}-assistant-intro`}>
                Works with any assistant that takes an MCP connector, like Claude, ChatGPT or
                Cursor. Logging sets stays in this app.
              </Supporting>
            ) : null}
            {assistantExpanded && showSwitch ? (
              <RecordRow
                label="Assistant access"
                supporting={
                  assistantRestricted
                    ? ASSISTANT_RESTRICTED_COPY
                    : assistantOn
                      ? ASSISTANT_ON_COPY
                      : ASSISTANT_OFF_COPY
                }
                checked={assistantOn}
                disabled={assistantSaving}
                onPress={() => onToggleAssistant?.(!assistantOn)}
                testID={`${testID}-assistant-access`}
              />
            ) : null}
            {/* The prompt and steps wait for the athlete's yes */}
            {assistantExpanded && !assistantRestricted && (assistantOn || !connectorAddress) ? (
              <YStack px="$4" py="$3" testID={`${testID}-connector`}>
                {connectorAddress ? (
                  <YStack gap="$4">
                    <YStack gap="$1">
                      <Supporting>
                        Paste this prompt into your assistant. It has your address and tells the
                        assistant how to add it.
                      </Supporting>
                      <TextAction
                        icon={promptCopied ? ClipboardCheck : Clipboard}
                        label={promptLabel}
                        accessibilityLabel={promptAccessibilityLabel}
                        onPress={onCopyPrompt}
                        testID={`${testID}-copy-prompt`}
                      />
                      {promptStatus !== undefined ? (
                        // Mounted before the copy so screen readers pick up the change
                        <Text role="status" testID={`${testID}-copy-prompt-status`} style={SR_ONLY}>
                          {promptStatus}
                        </Text>
                      ) : null}
                    </YStack>

                    <Divider sport={sport} scheme={scheme} />

                    <YStack gap="$3">
                      <Overline>Or add it yourself</Overline>
                      <YStack gap="$1">
                        {/*
                          Selectable, so the steps can copy it by hand. The one
                          share action is the setup prompt above, which has the address in it.
                        */}
                        <Body
                          fontWeight="600"
                          style={SELECTABLE}
                          // Touch-and-hold isn't the gesture with a screen reader on
                          accessibilityHint="To send it somewhere, use Share setup prompt above."
                          testID={`${testID}-address`}
                        >
                          {connectorAddress}
                        </Body>
                        <Supporting testID={`${testID}-address-hint`}>{ADDRESS_HINT}</Supporting>
                      </YStack>
                      {CONNECTOR_STEPS.map((step, index) => (
                        <XStack
                          key={step}
                          gap="$3"
                          items="flex-start"
                          testID={`${testID}-step-${index + 1}`}
                        >
                          {/* Body's line height, so the number sits on the step's first line at any text size */}
                          <Supporting numeric shrink={0} lineHeight={TYPE_SCALE.body.lineHeight}>
                            {String(index + 1)}
                          </Supporting>
                          <Body flex={1}>{step}</Body>
                        </XStack>
                      ))}
                    </YStack>
                  </YStack>
                ) : (
                  <Body testID={`${testID}-no-address`}>This build has no connector address.</Body>
                )}
              </YStack>
            ) : null}
          </RecordGroup>
          {assistantError ? (
            <Supporting role="alert" testID={`${testID}-assistant-error`}>
              {assistantError}
            </Supporting>
          ) : null}
        </YStack>
      ) : null}

      <RecordGroup sport={sport} scheme={scheme} label="Support & legal" testID={`${testID}-legal`}>
        <RecordRow
          icon={LifeBuoy}
          label="Help & Support"
          external
          onPress={open('support')}
          testID={`${testID}-support`}
        />
        <RecordRow
          icon={Shield}
          label="Privacy Policy"
          external
          onPress={open('privacy')}
          testID={`${testID}-privacy`}
        />
        <RecordRow
          icon={FileText}
          label="Terms of Service"
          external
          onPress={open('terms')}
          testID={`${testID}-terms`}
        />
        <RecordRow
          icon={HeartPulse}
          label="Health & Fitness Disclaimer"
          onPress={open('disclaimer')}
          testID={`${testID}-disclaimer`}
        />
      </RecordGroup>

      {showAccount ? (
        <YStack gap="$2" testID={`${testID}-account`}>
          <RecordGroup
            sport={sport}
            scheme={scheme}
            label="Account"
            testID={`${testID}-account-rows`}
          >
            <RecordRow
              icon={Trash2}
              label="Delete account"
              onPress={onDeleteAccount}
              testID={`${testID}-delete-account`}
            />
          </RecordGroup>
          <Supporting>
            Deletes your program, workout history and 1RM maxes from {APP_NAME} for good.
          </Supporting>
        </YStack>
      ) : null}
    </RecordShell>
  )
}

// React Native's Text reads userSelect from its style as `selectable`; Tamagui's
// own `selectable` prop ends up as a style key that React Native ignores
const SELECTABLE = { userSelect: 'text' } as const

// Visually hidden, still read by screen readers
const SR_ONLY = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  opacity: 0,
} as const
