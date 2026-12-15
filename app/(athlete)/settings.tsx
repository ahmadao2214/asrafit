import { useEffect, useRef, useState } from 'react'
import { Platform, Share } from 'react-native'
import { useRouter } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { mcpAddress } from '../../lib/mcpAddress'
import { connectorSetupPrompt } from '../../lib/connectorPrompt'
import { useAuth } from '../../hooks/useAuth'
import { useAthleteTheme } from '../../hooks/useAthleteTheme'
import { useTelemetryPreferences } from '../../hooks/useTelemetryPreferences'
import { ReplayExcludedSurface } from '../../components/ReplayExcludedSurface'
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
 * App settings: the record SettingsScreen with the live behaviours. Privacy
 * preferences, the AI assistant connector (its address from this build's
 * Convex URL, selectable for the manual steps, and one action: a setup prompt
 * with the address in it, to paste into any MCP-capable assistant),
 * support and legal links, the disclaimer, and delete account. Sign out is on
 * Profile.
 */
export default function AthleteSettingsScreen() {
  const address = mcpAddress(process.env.EXPO_PUBLIC_CONVEX_URL)
  const router = useRouter()
  const { user, hasCompletedIntake } = useAuth()
  const { sport, scheme, program } = useAthleteTheme()
  const telemetry = useTelemetryPreferences({
    analyticsOptOut: user?.analyticsOptOut === true,
    sessionReplayOptIn: user?.sessionReplayOptIn === true,
    hasCompletedIntake,
    ageGroup: (program?.ageGroup ?? undefined) as AthleteAgeGroup | undefined,
  })
  const promptAction = useCopyAction(address ? connectorSetupPrompt(address) : null, {
    copy: 'Copy setup prompt',
    share: 'Share setup prompt',
    copyLabel: 'Copy setup prompt',
    shareLabel: 'Share setup prompt',
    copied: 'Setup prompt copied',
    failed: "Couldn't copy the setup prompt. Use the address above instead.",
  })
  const [disclaimerOpen, setDisclaimerOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const onOpenRow = (row: SettingsRowId) => {
    if (row === 'support') openLink(LEGAL_URLS.support)
    else if (row === 'privacy') openLink(LEGAL_URLS.privacy)
    else if (row === 'terms') openLink(LEGAL_URLS.terms)
    else if (row === 'disclaimer') setDisclaimerOpen(true)
  }

  return (
    <ReplayExcludedSurface>
      <SettingsScreen
        sport={sport}
        scheme={scheme}
        connectorAddress={address}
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
        onOpenRow={onOpenRow}
        showAccount={Boolean(user)}
        onDeleteAccount={() => setDeleteOpen(true)}
        // Explicit route: on web, back() can leave the app or land on Today
        onBack={() => router.navigate('/(athlete)/profile')}
        overlay={
          <>
            <HealthDisclaimerSheet
              open={disclaimerOpen}
              onOpenChange={setDisclaimerOpen}
              sport={sport}
              scheme={scheme}
            />
            {user ? (
              <DeleteAccountSheet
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
