import { useEffect, useState } from 'react'
import { Redirect, Stack, useLocalSearchParams } from 'expo-router'
import { YStack } from 'tamagui'
import { LaunchContext } from '../../components/launch/LaunchContext'
import { LoadingGround } from '../../components/launch/LoadingGround'
import { FailedScreen } from '../../components/failed/FailedScreen'
import { LoadingScreen } from '../../components/loading'
import { SavePlanSheet } from '../../components/screens/onboarding'
import {
  ActionButton,
  Body,
  Supporting,
  SystemThemeProvider,
  useSystemRoles,
} from '../../components/system'
import { SportOwner } from '../../hooks/useRememberAthleteSport'
import { useSportScheme } from '../../hooks/useSportScheme'
import { LOADING_MARK_DELAY_MS, rememberAthleteSport } from '../../lib/loadingMark'
import { DEFAULT_SPORT, type Scheme } from '../../lib/sportTokens'

/**
 * Development only: the loading animation (#238) for recordings.
 * `?sport=soccer&scheme=whiteboard`. With `&wait=3000` the wait ends after that
 * long and a stand-in screen arrives, then it starts again, so the delay, the
 * loop and the stop all show. Lists
 * (`sport=soccer,football,none&scheme=chalkboard,whiteboard`) step one item
 * per round; `none` is AsraFit's AF. `view=buttons` shows waiting buttons in
 * both schemes, `view=saving` the Save sheet while it saves, and `view=launch`
 * the launch ground handing over to a tab that is still loading. `view=failed`
 * is a screen that didn't load, and each "Try again" goes to the next sport. It sits
 * outside the route groups, so no auth guard applies; release builds send it
 * to the root.
 */
export default function LoadingMarkDevRoute() {
  if (!__DEV__) return <Redirect href="/" />
  return <LoadingMarkDevScreen />
}

function Arrived({ scheme }: { scheme: Scheme }) {
  return (
    <SystemThemeProvider sport="basketball" scheme={scheme}>
      <ArrivedInner />
    </SystemThemeProvider>
  )
}

function ArrivedInner() {
  const roles = useSystemRoles()
  return (
    <YStack flex={1} bg={roles.instrumentBackground} items="center" justify="center">
      <Body>Content arrived</Body>
    </YStack>
  )
}

function ButtonsInner({ sport }: { sport: string | null }) {
  const roles = useSystemRoles()
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSaving(!saving), saving ? 3600 : 1200)
    return () => clearTimeout(timer)
  }, [saving])
  return (
    <YStack flex={1} bg={roles.instrumentBackground} justify="center" gap="$4" px="$4">
      <Supporting>{sport ?? 'No sport yet'}</Supporting>
      <ActionButton label="Start Workout" loading={saving} loadingLabel="Starting…" />
      <ActionButton label="Save" fullWidth={false} loading={saving} loadingLabel="Saving…" />
    </YStack>
  )
}

function Buttons({ sport }: { sport: string | null }) {
  return (
    <YStack flex={1}>
      {(['chalkboard', 'whiteboard'] as const).map((scheme) => (
        <SystemThemeProvider key={scheme} sport={sport ?? DEFAULT_SPORT} scheme={scheme}>
          <ButtonsInner sport={sport} />
        </SystemThemeProvider>
      ))}
    </YStack>
  )
}

/** Under the launch art, then the sign-in check, then a tab with its own wait, then the content. */
function Launch({ scheme }: { scheme: Scheme }) {
  const [stage, setStage] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => setStage((stage + 1) % 4), [1000, 3000, 2500, 1500][stage])
    return () => clearTimeout(timer)
  }, [stage])
  if (stage === 3) return <Arrived scheme={scheme} />
  if (stage === 2) return <LoadingScreen scheme={scheme} />
  return (
    <LaunchContext.Provider value={stage === 0 ? () => {} : null}>
      <LoadingGround />
    </LaunchContext.Provider>
  )
}

/** A tab that didn't load. The mend ends in the next sport's broken kit. */
function Failed({
  sport,
  scheme,
  onRetry,
}: {
  sport: string | null
  scheme: Scheme
  onRetry: () => void
}) {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    rememberAthleteSport(sport)
    setReady(true)
  }, [sport])
  if (!ready) return null
  return (
    // No owner: this sport, whoever is signed in
    <SportOwner.Provider value={null}>
      <SystemThemeProvider sport={DEFAULT_SPORT} scheme={scheme}>
        <FailedScreen
          testID="failed"
          title="History didn’t load"
          message="Nothing you’ve saved is lost."
          onRetry={onRetry}
        />
      </SystemThemeProvider>
    </SportOwner.Provider>
  )
}

/** A query param as a list: commas and repeats (`sport=soccer&sport=football`) read the same. */
function listParam(value: string | string[] | undefined): string[] {
  return [value ?? []]
    .flat()
    .flatMap((item) => item.split(','))
    .filter(Boolean)
}

function LoadingMarkDevScreen() {
  const params = useLocalSearchParams<{
    sport?: string | string[]
    scheme?: string | string[]
    wait?: string | string[]
    view?: string | string[]
  }>()
  const deviceScheme = useSportScheme()
  const [round, setRound] = useState(0)
  const pick = (value: string | string[] | undefined) => {
    const items = listParam(value)
    return items.length ? items[round % items.length] : undefined
  }
  const schemeParam = pick(params.scheme)
  const scheme: Scheme =
    schemeParam === 'whiteboard' || schemeParam === 'chalkboard' ? schemeParam : deviceScheme
  const sportParam = pick(params.sport)
  const sport = !sportParam || sportParam === 'none' ? null : sportParam
  const [view] = listParam(params.view)
  const wait = Number(listParam(params.wait)[0]) || 0
  const [arrived, setArrived] = useState(false)
  useEffect(() => {
    if (!wait) return
    const timer = setTimeout(
      () => {
        if (arrived) setRound((r) => r + 1)
        setArrived(!arrived)
      },
      arrived ? 1500 : wait
    )
    return () => clearTimeout(timer)
  }, [wait, arrived])

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {view === 'buttons' ? (
        <Buttons sport={sport} />
      ) : view === 'saving' ? (
        <SavePlanSheet
          open
          onOpenChange={() => {}}
          step="saving"
          sport={sport ?? DEFAULT_SPORT}
          scheme={scheme}
        />
      ) : view === 'failed' ? (
        <Failed key={round} sport={sport} scheme={scheme} onRetry={() => setRound(round + 1)} />
      ) : view === 'launch' ? (
        <Launch scheme={scheme} />
      ) : arrived ? (
        <Arrived scheme={scheme} />
      ) : (
        <LoadingScreen
          key={round}
          scheme={scheme}
          markSport={sport}
          message="Loading workout…"
          delayMs={wait ? LOADING_MARK_DELAY_MS : 0}
        />
      )}
    </>
  )
}
