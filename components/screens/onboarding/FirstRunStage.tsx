import React, {
  createContext,
  useCallback,
  useContext,
  useState,
  useSyncExternalStore,
} from 'react'
import { useWindowDimensions, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import type { FirstRunQuestionStep } from '../../../lib/firstRunScreens'
import {
  STAGE_BACK_HEIGHT,
  STAGE_GUTTER,
  STAGE_MAX_WIDTH,
  type StageWindow,
} from '../../../lib/firstRunStage'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { SystemThemeProvider, TextAction, useFontScale, useSystemRoles } from '../../system'
import { FirstRunScorebug, type FirstRunScorebugSummary } from './FirstRunScorebug'

export interface FirstRunStageState {
  sport: Sport | string
  scheme: Scheme
  step: FirstRunQuestionStep
  scorebug: FirstRunScorebugSummary
  onBack?: () => void
  backLabel: string
}

function StageBody({ sport, scheme, step, scorebug, onBack, backLabel }: FirstRunStageState) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()

  return (
    <YStack
      testID="first-run-stage"
      bg={roles.boardSurface}
      pt={insets.top + 12}
      px={STAGE_GUTTER}
      pb={8}
      width="100%"
    >
      <YStack width="100%" maxW={STAGE_MAX_WIDTH - STAGE_GUTTER * 2} self="center" gap={8}>
        <FirstRunScorebug
          sport={sport}
          scheme={scheme}
          step={step}
          {...scorebug}
          testID="first-run-progress"
          stepTestID="first-run-step"
        />
        <View style={{ height: STAGE_BACK_HEIGHT, alignItems: 'flex-start' }}>
          {onBack ? (
            <TextAction
              label={backLabel}
              onPress={onBack}
              sport={sport}
              scheme={scheme}
              testID="first-run-back"
            />
          ) : null}
        </View>
      </YStack>
    </YStack>
  )
}

export function FirstRunStageView(props: FirstRunStageState) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <StageBody {...props} />
    </SystemThemeProvider>
  )
}

/** The window and text size the stage is laid out for. The page beneath reads the same. */
export function useStageWindow(): StageWindow {
  const { width, height } = useWindowDimensions()
  return { width, height, fontScale: useFontScale() }
}

interface BirthPicks {
  month: string
  year: string
}
const NO_BIRTH: BirthPicks = { month: '', year: '' }

/** What the page in front has put on the stage. */
interface StageStore {
  /** The birth month and year picked but not yet checked. In memory only. */
  getBirth: () => BirthPicks
  setBirth: (next: BirthPicks) => void
  get: () => FirstRunStageState | null
  set: (next: FirstRunStageState | null) => void
  subscribe: (listener: () => void) => () => void
}

function createStageStore(): StageStore {
  let state: FirstRunStageState | null = null
  let birth = NO_BIRTH
  const listeners = new Set<() => void>()
  return {
    getBirth: () => birth,
    setBirth: (next) => {
      birth = next
    },
    get: () => state,
    set: (next) => {
      if (next === state) return
      state = next
      listeners.forEach((listener) => listener())
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

const StageContext = createContext<StageStore | null>(null)
export const useFirstRunStage = () => useContext(StageContext)

/**
 * Holds one stage over the First Run's pages. The pages slide or fade
 * underneath; the scorebug and Back stay.
 */
export function FirstRunStageProvider({ children }: { children: React.ReactNode }) {
  const [store] = useState(createStageStore)
  return (
    <StageContext.Provider value={store}>
      <View style={{ flex: 1 }}>
        <StageOverlay store={store} />
        {children}
      </View>
    </StageContext.Provider>
  )
}

function StageOverlay({ store }: { store: StageStore }) {
  const state = useSyncExternalStore(store.subscribe, store.get, store.get)
  if (!state) return null
  return (
    <View
      style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, elevation: 10 }}
      pointerEvents="box-none"
    >
      <FirstRunStageView {...state} />
    </View>
  )
}

/** Puts a question's state on the stage while its page is in front. */
export function StagePublisher({ store, state }: { store: StageStore; state: FirstRunStageState }) {
  // Each render of the page in front is a new state; a page behind stays quiet.
  useFocusEffect(useCallback(() => store.set(state), [store, state]))
  return null
}

/**
 * The birth month and year, kept while the athlete looks back at an earlier
 * answer. In this store's memory only: never in the draft, analytics or a log.
 * The check, the opening screen and the finish each forget them.
 */
export function useBirthPicks(): [picks: BirthPicks, set: (next: Partial<BirthPicks>) => void] {
  const store = useFirstRunStage()
  const [picks, setPicks] = useState(store?.getBirth() ?? NO_BIRTH)
  const set = (next: Partial<BirthPicks>) => {
    setPicks((was) => ({ ...was, ...next }))
    store?.setBirth({ ...store.getBirth(), ...next })
  }
  return [picks, set]
}

/** The opening screen and the finish have no stage. */
export function ClearFirstRunStage() {
  const store = useFirstRunStage()
  return store ? <StageClearer store={store} /> : null
}

function StageClearer({ store }: { store: StageStore }) {
  useFocusEffect(
    useCallback(() => {
      store.set(null)
      store.setBirth(NO_BIRTH)
    }, [store])
  )
  return null
}
