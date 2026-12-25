import React, { useEffect, useMemo, useState } from 'react'
import { StyleSheet } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { YStack } from 'tamagui'
import { useOfflineLine } from '../../../hooks/useOffline'
import { MOTION } from '../../../lib/motion'
import { FINISH_FAILED, STILL_FINISHING, STILL_FINISHING_OFFLINE } from '../../../lib/saveMessages'
import type { Athlete } from '../../../lib/exerciseFigure/athlete'
import { DEFAULT_SPORT, type Scheme, type Sport } from '../../../lib/sportTokens'
import type { FinishData, FinishSaveState } from '../../../lib/workoutScreens'
import { FinishPicture } from '../../finish/FinishPicture'
import {
  ActionButton,
  Body,
  Display,
  StatusNote,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
} from '../../system'
import { ExecuteDialog, type ExecuteDialogProps } from './ExecutePauseScreen'
import { TrainingScreen } from './TrainingParts'
import { useHiddenLayer } from './useHiddenLayer'

/** The words and Done stay this narrow on a wide window, clear of the arms. */
const WORDS_MAX_WIDTH = 520
/** The words show by now even if the picture never plays. */
const WORDS_WAIT_MS = 2600

export interface FinishScreenProps {
  sport?: Sport | string
  scheme?: Scheme
  /** It goes to the picture's figure and nowhere else. */
  athlete?: Athlete
  data: FinishData
  onDone?: () => void
  saveState?: FinishSaveState
  /** Done is waiting for the save. */
  finishing?: boolean
  /** The save is slow: Done no longer waits for it, and a line says so. */
  slow?: boolean
  /** The save failed: leave the workout paused, for Today to resume. */
  onFinishLater?: () => void
  /** That pause is on its way. */
  leaving?: boolean
  /** A dialog over the finish, such as the check-in a finished block calls for. */
  prompt?: Omit<ExecuteDialogProps, 'testID'> | null
  testID?: string
}

function FinishInner({
  sport,
  scheme,
  athlete,
  data,
  onDone,
  saveState = 'saved',
  finishing = false,
  slow = false,
  onFinishLater,
  leaving = false,
  prompt,
  testID,
}: Required<Pick<FinishScreenProps, 'sport' | 'scheme' | 'testID'>> &
  Omit<FinishScreenProps, 'sport' | 'scheme' | 'testID'>) {
  const roles = useSystemRoles()
  const insets = useSafeAreaInsets()
  const hidden = Boolean(prompt)
  const layer = useHiddenLayer(hidden)
  const failed = saveState === 'failed'
  const offline = useOfflineLine()
  const stillFinishing = offline ? STILL_FINISHING_OFFLINE : STILL_FINISHING
  const [ready, setReady] = useState(false)
  // The drink rises under the words, which turn to the other board's colors on it
  const [onDrink, setOnDrink] = useState(false)
  const wordsScheme = onDrink ? (scheme === 'chalkboard' ? 'whiteboard' : 'chalkboard') : scheme
  // Where the words start and how much room they take. The picture waits to know.
  const [height, setHeight] = useState<number | null>(null)
  const [left, setLeft] = useState<number | null>(null)
  const words = useMemo(
    () => (height === null || left === null ? null : { height, left }),
    [height, left]
  )
  useEffect(() => {
    const wait = setTimeout(() => setReady(true), WORDS_WAIT_MS)
    return () => clearTimeout(wait)
  }, [])

  const actions = (
    <YStack gap="$1">
      <ActionButton
        label={failed ? 'Try again' : 'Done'}
        onPress={onDone}
        loading={finishing}
        disabled={leaving}
        sport={sport}
        scheme={wordsScheme}
        testID={`${testID}-primary`}
      />
      {failed && onFinishLater ? (
        <TextAction
          label="Finish later"
          onPress={onFinishLater}
          disabled={finishing || leaving}
          sport={sport}
          scheme={wordsScheme}
          testID={`${testID}-later`}
        />
      ) : null}
    </YStack>
  )
  // The frozen sets belong to this device. Only History can show which
  // edits made it into a session that was already complete when we saved.
  if (saveState === 'alreadyCompleted') {
    return (
      <TrainingScreen
        sport={sport}
        scheme={scheme}
        ground="instrument"
        testID={testID}
        footer={actions}
      >
        <Display testID={`${testID}-title`}>Workout already complete</Display>
        <Body>This device couldn’t save your changes. Check History to see the saved sets.</Body>
      </TrainingScreen>
    )
  }

  return (
    <YStack testID={testID} flex={1} bg={roles.instrumentBackground}>
      <YStack {...layer} flex={1} overflow="hidden">
        <FinishPicture
          kind={data.kind}
          scheme={scheme}
          athlete={athlete}
          words={words}
          hold={hidden || failed}
          accessibilityLabel={failed ? undefined : 'Workout complete'}
          onReady={(drawn) => {
            setReady(true)
            setOnDrink(drawn && data.kind === 'pour')
          }}
          testID={`${testID}-picture`}
        />
        {/* Fingers play with the picture behind the words too: only the buttons take a press */}
        <YStack
          position="absolute"
          l={0}
          r={0}
          b={0}
          px="$4"
          pb={insets.bottom + 16}
          pointerEvents="box-none"
          onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
        >
          <YStack
            width="100%"
            maxW={WORDS_MAX_WIDTH}
            self="center"
            gap="$4"
            pointerEvents="box-none"
            onLayout={(event) => setLeft(event.nativeEvent.layout.x)}
          >
            <SystemThemeProvider sport={sport} scheme={wordsScheme}>
              <Words shown={ready || failed || slow}>
                <Display testID={`${testID}-title`}>
                  {failed ? 'Session not saved' : data.workoutName}
                </Display>
                {failed ? (
                  <StatusNote testID={`${testID}-note`}>{FINISH_FAILED}</StatusNote>
                ) : (
                  <Supporting numeric opacity={onDrink ? 1 : undefined} testID={`${testID}-line`}>
                    {data.line}
                  </Supporting>
                )}
                {slow && saveState === 'saving' ? (
                  <YStack pt="$1.5">
                    <StatusNote testID={`${testID}-note`}>{stillFinishing}</StatusNote>
                  </YStack>
                ) : null}
              </Words>
            </SystemThemeProvider>
            {actions}
          </YStack>
        </YStack>
      </YStack>
      {prompt ? <ExecuteDialog {...prompt} testID={`${testID}-prompt`} /> : null}
    </YStack>
  )
}

/** The words rise in once the picture is ready for them. Reduce Motion shows them in place at once. */
function Words({ shown, children }: { shown: boolean; children: React.ReactNode }) {
  const seen = useSharedValue(0)
  useEffect(() => {
    if (shown)
      seen.set(
        withTiming(1, {
          duration: MOTION.instrumentMs,
          easing: Easing.out(Easing.cubic),
        })
      )
  }, [shown, seen])
  const style = useAnimatedStyle(() => ({
    opacity: seen.get(),
    transform: [{ translateY: 8 * (1 - seen.get()) }],
  }))
  return (
    <Animated.View style={[styles.words, style]} pointerEvents="none">
      {children}
    </Animated.View>
  )
}

const styles = StyleSheet.create({ words: { gap: 2 } })

/**
 * The end of a workout: a picture across the whole screen (`data.kind` says
 * which), then the workout's name, one line and Done. Not its own route.
 */
export function FinishScreen({
  sport = DEFAULT_SPORT,
  scheme = 'chalkboard',
  testID = 'finish',
  ...rest
}: FinishScreenProps) {
  return (
    <SystemThemeProvider sport={sport} scheme={scheme}>
      <FinishInner sport={sport} scheme={scheme} testID={testID} {...rest} />
    </SystemThemeProvider>
  )
}
