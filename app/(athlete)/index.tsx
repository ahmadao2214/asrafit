import { useRouter } from 'expo-router'
import { Spinner, YStack } from 'tamagui'
import { SignOutButton } from '../../components/SignOutButton'
import { Body, Supporting, SystemThemeProvider, useSystemRoles } from '../../components/system'
import { TodayPausedScreen, TodayScreen } from '../../components/screens/training'
import { LabEntryButton } from '../../components/screens/training/todayLab'
import { useSportScheme } from '../../hooks/useSportScheme'
import { useTodayScreen } from '../../hooks/useTodayScreen'
import { DEFAULT_SPORT } from '../../lib/sportTokens'

/** Loading and signed-out states, on the instrument ground. */
function TodayStatus({ signedOut }: { signedOut: boolean }) {
  const roles = useSystemRoles()
  return (
    <YStack
      flex={1}
      bg={roles.instrumentBackground}
      items="center"
      justify="center"
      gap="$4"
      px="$4"
      testID="today-status"
    >
      {signedOut ? (
        <>
          <Body>Error loading user data</Body>
          <SignOutButton />
        </>
      ) : (
        <>
          <Spinner size="large" color={roles.words} />
          <Supporting>Loading your program...</Supporting>
        </>
      )}
    </YStack>
  )
}

/**
 * Today tab. The redesigned Today screen (components/screens/training),
 * fed by useTodayScreen. A paused session shows Today paused instead.
 */
export default function TodayRoute() {
  const scheme = useSportScheme()
  const model = useTodayScreen()
  const router = useRouter()
  // Dev builds only: the "Today lab" pill, or a long-press on the date, opens
  // the Today lab (design exploration). Production builds pass nothing and
  // draw no pill, so there is no way in.
  const openLab = __DEV__ ? () => router.push('/(athlete)/today-lab' as never) : undefined

  if (model.status === 'loading' || model.status === 'signed-out') {
    return (
      <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
        <TodayStatus signedOut={model.status === 'signed-out'} />
      </SystemThemeProvider>
    )
  }

  if (model.status === 'paused') {
    return (
      <>
        <TodayPausedScreen
          sport={model.sport}
          scheme={scheme}
          {...model.data}
          busy={model.busy}
          confirmingDiscard={model.confirmingDiscard}
          {...model.actions}
          onLongPressDate={openLab}
        />
        {openLab ? <LabEntryButton onPress={openLab} /> : null}
      </>
    )
  }

  return (
    <>
      <TodayScreen
        sport={model.sport}
        scheme={scheme}
        {...model.data}
        starting={model.starting}
        startPending={model.startPending}
        locked={model.locked}
        warmupSheet={model.warmupSheet}
        {...model.actions}
        onLongPressDate={openLab}
      />
      {openLab ? <LabEntryButton onPress={openLab} /> : null}
    </>
  )
}
