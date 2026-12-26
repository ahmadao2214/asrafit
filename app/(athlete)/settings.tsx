import { useContext, useEffect, useRef, useState } from 'react'
import { Platform, Share } from 'react-native'
import { useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { mcpAddress } from '../../lib/mcpAddress'
import { connectorSetupPrompt } from '../../lib/connectorPrompt'
import { useAuth } from '../../hooks/useAuth'
import { useAndroidBack } from '../../hooks/useAndroidBack'
import { useAthleteTheme } from '../../hooks/useAthleteTheme'
import { useHasNewChanges } from '../../hooks/useHasNewChanges'
import { useAssistantAccess } from '../../hooks/useAssistantAccess'
import { useTelemetryPreferences } from '../../hooks/useTelemetryPreferences'
import { FeedbackOpener } from '../../components/feedback/opener'
import { useSignOut, useSignOutFollow } from '../../components/SignOutButton'
import { useAppTour } from '../../components/tour/targets'
import { ReplayExcludedSurface } from '../../components/ReplayExcludedSurface'
import { AssistantAccessSheet } from '../../components/settings/AssistantAccessSheet'
import { SkinToneSheet } from '../../components/settings/SkinToneSheet'
import { AppearanceSheet } from '../../components/settings/AppearanceSheet'
import {
  useAppearancePreference,
  useAppearanceSaveFailed,
} from '../../hooks/useAppearancePreference'
import { APPEARANCE_COPY } from '../../lib/appearancePreference'
import { appearanceStore } from '../../lib/appearanceStorage'
import { useActiveSkinTone, useSkinToneSaveFailed } from '../../hooks/useFigureSkinTone'
import { athleteForGender } from '../../lib/exerciseFigure/athlete'
import { skinToneLabel, type SkinTone } from '../../lib/exerciseFigure/skinTone'
import { skinToneStore } from '../../lib/exerciseFigure/skinToneStorage'
import { HealthDisclaimerSheet } from '../../components/settings/HealthDisclaimerSheet'
import { DeleteAccountSheet } from '../../components/settings/DeleteAccountSheet'
import { SettingsScreen, type SettingsRowId } from '../../components/screens/record/SettingsScreen'
import { LEGAL_URLS } from '../../lib/legal'
import type { AthleteAgeGroup } from '../../lib/sessionReplayGate'

function openLink(url: string) {
  WebBrowser.openBrowserAsync(url).catch((error) => {
    console.error('Failed to open link:', error)
  })
}

/**
 * Copies text on web. Native has no clipboard module in this build
 * (expo-clipboard isn't a dependency), so it opens the share sheet, which
 * offers Copy.
 */
function useCopyAction(
  text: string | null,
  words: {
    copy: string
    share: string
    copyLabel: string
    shareLabel: string
    copied: string
    /** Announced when the browser refuses the clipboard. */
    failed: string
  }
) {
  const isWeb = Platform.OS === 'web'
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    []
  )

  const onPress = async () => {
    if (!text) return
    const flash = (set: (on: boolean) => void) => {
      set(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        setCopied(false)
        setFailed(false)
      }, 2000)
    }
    try {
      if (isWeb) {
        setCopied(false)
        setFailed(false)
        await navigator.clipboard.writeText(text)
        flash(setCopied)
      } else {
        await Share.share({ message: text })
      }
    } catch (error) {
      console.error(`Failed to ${isWeb ? 'copy' : 'share'}:`, error)
      // No clipboard (plain http, or permission denied): say so on the button
      if (isWeb) flash(setFailed)
    }
  }

  return {
    copied,
    label: isWeb ? (copied ? 'Copied' : failed ? "Couldn't copy" : words.copy) : words.share,
    accessibilityLabel: isWeb ? words.copyLabel : words.shareLabel,
    status: isWeb ? (copied ? words.copied : failed ? words.failed : '') : undefined,
    onPress,
  }
}

/**
 * App settings: the record SettingsScreen with the live behaviours. Display
 * choices kept on the device, privacy preferences, MCP (a sheet asks before
 * turning access on; once allowed, the connector's address from this build's
 * Convex URL, selectable for the manual steps, and one action: a setup prompt
 * with the address in it, to paste into any MCP-capable assistant), help and
 * feedback, legal links, and the account: email, delete and sign out.
 */
export default function AthleteSettingsScreen() {
  const address = mcpAddress(process.env.EXPO_PUBLIC_CONVEX_URL)
  const router = useRouter()
  const toProfile = () => router.navigate('/(athlete)/profile')
  useAndroidBack(toProfile)
  const { user, hasCompletedIntake } = useAuth()
  const { sport, scheme, program } = useAthleteTheme()
  const feedback = useContext(FeedbackOpener)
  const tour = useAppTour()
  const hasNewChanges = useHasNewChanges()
  const signOut = useSignOut()
  // The Maestro sign-in flow opens /settings#sign-out and needs the control in view
  useSignOutFollow(() =>
    Platform.OS === 'web'
      ? document.querySelector<HTMLElement>('[data-testid="settings-sign-out"]')
      : null
  )
  const telemetry = useTelemetryPreferences({
    analyticsOptOut: user?.analyticsOptOut === true,
    replayConsents: {
      sentry: user?.sentryReplayOptIn === true,
      posthog: user?.sessionReplayOptIn === true,
    },
    hasCompletedIntake: hasCompletedIntake === true,
    ageGroup: (program?.ageGroup ?? undefined) as AthleteAgeGroup | undefined,
  })
  const [assistantExpanded, setAssistantExpanded] = useState(false)
  const assistant = useAssistantAccess(user?.assistantAccess)
  // Whose sheet is open, so a change of account closes it
  const [askingUser, setAskingUser] = useState<string | null>(null)
  const asking = Boolean(user) && assistant.eligible === true && askingUser === user?._id
  // Offered when the server says it can be. An earlier yes stays in reach so it can be taken back.
  const assistantRestricted = assistant.eligible !== true && assistant.on
  const onToggleAssistant = (next: boolean) => {
    if (!next) return void assistant.revoke()
    assistant.clearError()
    setAskingUser(user?._id ?? null)
  }
  const onAllowAssistant = async () => {
    if (await assistant.allow()) setAskingUser(null)
  }
  const promptAction = useCopyAction(address ? connectorSetupPrompt(address) : null, {
    copy: 'Copy setup prompt',
    share: 'Share setup prompt',
    copyLabel: 'Copy setup prompt',
    shareLabel: 'Share setup prompt',
    copied: 'Setup prompt copied',
    failed: "Couldn't copy the setup prompt. Use the address above instead.",
  })
  const [disclaimerOpen, setDisclaimerOpen] = useState(false)
  // A display preference kept on this device for this athlete only, never sent anywhere
  const skinTone = useActiveSkinTone()
  // The store keeps the latest failed save for the signed-in athlete only, so it outlasts
  // Done and leaving Settings, and a later kept choice clears it
  const skinToneSaveFailed = useSkinToneSaveFailed()
  const [skinToneFor, setSkinToneFor] = useState<string | null>(null)
  const chooseSkinTone = (athleteId: string, next: SkinTone) => {
    // only the signed-in athlete's own store is written
    if (skinToneStore.athlete() !== athleteId) return
    void skinToneStore.choose(next)
  }
  // Kept on this device for whoever uses it, signed in or not
  const appearance = useAppearancePreference()
  const appearanceSaveFailed = useAppearanceSaveFailed()
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const onOpenRow = (row: SettingsRowId) => {
    if (row === 'skin-tone') setSkinToneFor(user?._id ?? null)
    else if (row === 'appearance') setAppearanceOpen(true)
    else if (row === 'whats-new') router.push('/(athlete)/whats-new')
    else if (row === 'training-science')
      router.push({ pathname: '/(athlete)/training-science', params: { from: 'settings' } })
    else if (row === 'support') openLink(LEGAL_URLS.support)
    else if (row === 'privacy') openLink(LEGAL_URLS.privacy)
    else if (row === 'terms') openLink(LEGAL_URLS.terms)
    else if (row === 'disclaimer') setDisclaimerOpen(true)
  }

  return (
    <ReplayExcludedSurface>
      <SettingsScreen
        sport={sport}
        scheme={scheme}
        skinToneLabel={user ? skinToneLabel(skinTone) : undefined}
        // the open sheet says it itself; the row says it once the sheet is closed
        skinToneSaveFailed={skinToneSaveFailed && skinToneFor !== user?._id}
        appearanceLabel={APPEARANCE_COPY[appearance].label}
        appearanceSaveFailed={appearanceSaveFailed && !appearanceOpen}
        connectorAddress={address}
        showAssistant={Boolean(user) && (assistant.eligible === true || assistantRestricted)}
        assistantExpanded={assistantExpanded}
        onToggleAssistantExpanded={() => setAssistantExpanded((open) => !open)}
        assistantChecked={assistant.eligible !== undefined}
        assistantOn={assistant.on}
        assistantRestricted={assistantRestricted}
        onToggleAssistant={onToggleAssistant}
        assistantSaving={assistant.saving}
        assistantError={asking ? null : assistant.error}
        promptLabel={promptAction.label}
        promptAccessibilityLabel={promptAction.accessibilityLabel}
        promptCopied={promptAction.copied}
        promptStatus={promptAction.status}
        onCopyPrompt={promptAction.onPress}
        showPrivacy={Boolean(user)}
        analyticsOn={telemetry.analyticsOn}
        onToggleAnalytics={telemetry.setAnalytics}
        replay={telemetry.replay}
        privacySaving={telemetry.saving}
        privacyError={telemetry.error}
        onSendFeedback={
          feedback ? () => feedback.open({ screen: 'settings', control: 'screen' }) : undefined
        }
        hasNewChanges={hasNewChanges}
        onReplayTour={tour.replay}
        replayTourDisabled={!tour.canReplay}
        onOpenRow={onOpenRow}
        showAccount={Boolean(user)}
        email={user?.email}
        onSignOut={signOut}
        onDeleteAccount={() => setDeleteOpen(true)}
        // Explicit route: on web, back() can leave the app or land on Today
        onBack={toProfile}
        overlay={
          <>
            {user ? (
              <SkinToneSheet
                key={`skin-${user._id}`}
                open={skinToneFor === user._id}
                value={skinTone}
                onChange={(next) => chooseSkinTone(user._id, next)}
                saveFailed={skinToneSaveFailed}
                onClose={() => setSkinToneFor((current) => (current === user._id ? null : current))}
                sport={sport}
                scheme={scheme}
                athlete={athleteForGender(user.gender)}
              />
            ) : null}
            <AppearanceSheet
              open={appearanceOpen}
              value={appearance}
              onChange={appearanceStore.choose}
              saveFailed={appearanceSaveFailed}
              onClose={() => setAppearanceOpen(false)}
              sport={sport}
              scheme={scheme}
            />
            <HealthDisclaimerSheet
              open={disclaimerOpen}
              onOpenChange={setDisclaimerOpen}
              sport={sport}
              scheme={scheme}
            />
            <AssistantAccessSheet
              open={asking}
              onOpenChange={(open) => {
                if (!open) setAskingUser(null)
              }}
              onAllow={onAllowAssistant}
              saving={assistant.saving}
              error={assistant.error}
              sport={sport}
              scheme={scheme}
            />
            {user ? (
              <DeleteAccountSheet
                userId={user._id}
                open={deleteOpen}
                onOpenChange={setDeleteOpen}
                sport={sport}
                scheme={scheme}
              />
            ) : null}
          </>
        }
      />
    </ReplayExcludedSurface>
  )
}
