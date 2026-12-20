import { useEffect, useState } from 'react'
import { Redirect, Stack, useLocalSearchParams } from 'expo-router'
import { YStack } from 'tamagui'
import { LoadingScreen } from '../../components/loading'
import { Body, SystemThemeProvider, useSystemRoles } from '../../components/system'
import { useSportScheme } from '../../hooks/useSportScheme'
import {
  DEFAULT_LOADING_MARK,
  LOADING_MARK_DELAY_MS,
  LOADING_MARK_VARIANTS,
  type LoadingMarkVariant,
} from '../../lib/loadingMark'
import type { Scheme } from '../../lib/sportTokens'

/**
 * Development only: the loading mark variants (#238) for the comparison
 * recordings. `?variant=draw-hop|hop|draw|lap&sport=soccer&scheme=whiteboard`. With
 * `&wait=3000` the wait ends after that long and a stand-in screen arrives,
 * then it starts again, so the delay, the loop and the stop all show. Lists
 * (`sport=soccer,football,none&scheme=chalkboard,whiteboard`) step one item
 * per round; `none` is the AsraFit logo. It sits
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

/** A query param as a list: commas and repeats (`sport=soccer&sport=football`) read the same. */
function listParam(value: string | string[] | undefined): string[] {
  return [value ?? []]
    .flat()
    .flatMap((item) => item.split(','))
    .filter(Boolean)
}

function LoadingMarkDevScreen() {
  const params = useLocalSearchParams<{
    variant?: string | string[]
    sport?: string | string[]
    scheme?: string | string[]
    wait?: string | string[]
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
  const [variantParam] = listParam(params.variant)
  const variant: LoadingMarkVariant =
    LOADING_MARK_VARIANTS.find((known) => known === variantParam) ?? DEFAULT_LOADING_MARK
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
      {arrived ? (
        <Arrived scheme={scheme} />
      ) : (
        <LoadingScreen
          key={round}
          scheme={scheme}
          variant={variant}
          markSport={sport}
          message="Loading workout…"
          delayMs={wait ? LOADING_MARK_DELAY_MS : 0}
        />
      )}
    </>
  )
}
