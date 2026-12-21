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
import { FIRST_RUN_TOTAL_STEPS } from '../../../lib/firstRunScreens'
import {
  STAGE_ASPECT,
  STAGE_GUTTER,
  STAGE_MAX_WIDTH,
  stageDrawnHeight,
  stageLayout,
  type StageWindow,
} from '../../../lib/firstRunStage'
import type { TripStep, TripTarget } from '../../../lib/sportBoards/trip'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { TripBoard } from '../../board/TripBoard'
import { SystemThemeProvider, TextAction, useFontScale, useSystemRoles } from '../../system'
import { FirstRunScorebug, type FirstRunScorebugSummary } from './FirstRunScorebug'

export interface FirstRunStageState {
  sport: Sport | string
  scheme: Scheme
  step: TripStep
  scorebug: FirstRunScorebugSummary
  trip: TripTarget
  rings: number
  /** The court folds away while a field is being edited. */
  collapsed: boolean
  onBack?: () => void
  backLabel: string
}

const RESIZE_MS = 240

/**
 * A height that glides to each new value, or jumps with Reduce Motion. A page
 * that arrives while the court is another size starts `from` that size, so the
 * two move together.
 */
export function useStageHeight(target: number, from = target): SharedValue<number> {
  const reduced = useReducedMotion()
  const height = useSharedValue(reduced === false ? from : target)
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
  trip,
  rings,
  collapsed,
  onBack,
  backLabel,
}: FirstRunStageState) {
  const insets = useSafeAreaInsets()
  const roles = useSystemRoles()
  const window = useStageWindow()
  const { court } = stageLayout(window, step, collapsed)
  const drawn = stageDrawnHeight(window)
  const drawnWidth = drawn * STAGE_ASPECT
  const height = useStageHeight(court)
  const slot = useAnimatedStyle(() => ({ height: height.value }))
  // Scaled from one drawing, so growing and folding never lay the court out again.
  const scaled = useAnimatedStyle(() => {
    const s = height.value / drawn
    return {
      opacity: Math.min(1, s * 3),
      transform: [{ translateY: (height.value - drawn) / 2 }, { scale: Math.max(0.01, s) }],
    }
  })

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
          totalSteps={FIRST_RUN_TOTAL_STEPS}
          {...scorebug}
          testID="first-run-progress"
          stepTestID="first-run-step"
        />
        <View style={{ minHeight: 44 }}>
          <Animated.View
            style={[{ width: '100%', alignItems: 'center', overflow: 'hidden' }, slot]}
            aria-hidden={collapsed}
            accessibilityElementsHidden={collapsed}
            importantForAccessibility={collapsed ? 'no-hide-descendants' : 'auto'}
          >
            <Animated.View style={[{ width: drawnWidth, height: drawn }, scaled]}>
              <TripBoard
                sport={sport}
                scheme={scheme}
                trip={trip}
                dayMarks={scorebug.trainingDays}
                rings={rings}
                width={drawnWidth}
                height={drawn}
                testID="first-run-board"
              />
            </Animated.View>
          </Animated.View>
          {onBack ? (
            <View style={{ position: 'absolute', left: 0, top: 0 }}>
              <TextAction
                label={backLabel}
                onPress={onBack}
                sport={sport}
                scheme={scheme}
                testID="first-run-back"
              />
            </View>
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

/** What the page in front has put on the stage. */
interface StageStore {
  get: () => FirstRunStageState | null
  set: (next: FirstRunStageState | null) => void
  subscribe: (listener: () => void) => () => void
}

function createStageStore(): StageStore {
  let state: FirstRunStageState | null = null
  const listeners = new Set<() => void>()
  return {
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
 * underneath; the scorebug and the court stay, and move on with each answer.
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

/** The opening screen has no stage. */
export function ClearFirstRunStage() {
  const store = useFirstRunStage()
  return store ? <StageClearer store={store} /> : null
}

function StageClearer({ store }: { store: StageStore }) {
  useFocusEffect(useCallback(() => store.set(null), [store]))
  return null
}
