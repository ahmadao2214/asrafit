import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react'
import { useWindowDimensions, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import { useReducedMotion } from '../../../hooks/useReducedMotion'
import type { FirstRunQuestionStep } from '../../../lib/firstRunScreens'
import {
  STAGE_BACK_HEIGHT,
  STAGE_BAND,
  STAGE_GUTTER,
  STAGE_MAX_WIDTH,
  type StageWindow,
} from '../../../lib/firstRunStage'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { SystemThemeProvider, TextAction, useFontScale, useSystemRoles } from '../../system'
import { FirstRunScorebug, type FirstRunScorebugSummary } from './FirstRunScorebug'
import { StageMark } from './StageMark'

export interface FirstRunStageState {
  sport: Sport | string
  scheme: Scheme
  step: FirstRunQuestionStep
  scorebug: FirstRunScorebugSummary
  /** How many times this page's answer has been given or changed. Each one hops the mark. */
  hops: number
  /** The band folds away while a field is being edited. */
  collapsed: boolean
  onBack?: () => void
  backLabel: string
}

const RESIZE_MS = 240

/** A height that glides to each new value, or jumps with Reduce Motion. */
export function useStageHeight(target: number): SharedValue<number> {
  const reduced = useReducedMotion()
  const height = useSharedValue(target)
  useEffect(() => {
    height.value =
      reduced === false
        ? withTiming(target, { duration: RESIZE_MS, easing: Easing.bezier(0.45, 0, 0.25, 1) })
        : target
  }, [target, reduced, height])
  return height
}

function StageBody({
  sport,
  scheme,
  step,
  scorebug,
  hops,
  collapsed,
  onBack,
  backLabel,
}: FirstRunStageState) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const height = useStageHeight(collapsed ? STAGE_BACK_HEIGHT : STAGE_BAND)
  const band = useAnimatedStyle(() => ({ height: height.value }))
  // The mark goes as the band folds, so it never crowds Back's row.
  const mark = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - (2 * (STAGE_BAND - height.value)) / (STAGE_BAND - STAGE_BACK_HEIGHT)),
  }))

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
        <Animated.View style={[{ justifyContent: 'center' }, band]}>
          <Animated.View
            style={[
              {
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                alignItems: 'center',
              },
              mark,
            ]}
            pointerEvents="none"
          >
            <StageMark sport={sport} scheme={scheme} step={step} hops={hops} />
          </Animated.View>
          {onBack ? (
            <View style={{ alignSelf: 'flex-start' }}>
              <TextAction
                label={backLabel}
                onPress={onBack}
                sport={sport}
                scheme={scheme}
                testID="first-run-back"
              />
            </View>
          ) : null}
        </Animated.View>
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
 * underneath; the scorebug, Back and the mark stay.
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
