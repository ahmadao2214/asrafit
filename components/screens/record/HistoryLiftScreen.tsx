import React, { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import {
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type HostInstance,
  type ScrollViewInstance,
  type ViewStyle,
} from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { XStack, YStack } from 'tamagui'
import { useAndroidBack } from '../../../hooks/useAndroidBack'
import {
  liftInView,
  pointLabel,
  firstPointLine,
  pointLine,
  type HistoryLift,
  type HistoryPhase,
  type HistoryProgress,
  type LiftPoint,
} from '../../../lib/historyProgress'
import type { HistorySession } from '../../../lib/historyScreen'
import type { Scheme, Sport } from '../../../lib/sportTokens'
import { pressX } from '../../board/SeasonSlider'
import {
  Caption,
  Display,
  Supporting,
  SystemThemeProvider,
  TextAction,
  Title,
  hexWithAlpha,
  useSystemRoles,
} from '../../system'
import { focusOn } from '../training/ScheduleMoveBar'
import { LiftLine, dayX } from './HistoryLifts'
import { SessionRow } from './SessionRow'
import { GUTTER, PhaseRuler, useTapeSize } from './HistoryTape'
import { RecordShell } from './RecordShell'

const CHART_HEIGHT = 220
const DRAG_SLOP = 6
/** Room for a weight such as 1000 beside the chart's edge. */
const SCALE_WIDTH = 44

/** Round weights a little outside the lift's own, for the three gridlines. */
export function weightScale(
  points: readonly LiftPoint[]
): [low: number, mid: number, high: number] {
  const weights = points.map(({ weight }) => weight)
  const low = Math.max(0, Math.floor((Math.min(...weights) - 5) / 20) * 20)
  const high = Math.ceil((Math.max(...weights) + 5) / 20) * 20
  return [low, (low + high) / 2, high]
}

export interface HistoryLiftScreenProps {
  sport: Sport | string
  scheme: Scheme
  progress: HistoryProgress
  lift: HistoryLift
  phase: HistoryPhase | null
  onPhase: (id: number | null) => void
  /** How far the weeks on History were scrolled: the chart opens on the same ones. */
  startAt: number
  /** The workout of a point. */
  sessionOf: (sessionId: string) => HistorySession | undefined
  onOpenSession: (session: HistorySession) => void
  onBack: () => void
  testID?: string
}

type WebKeyEvent = { key: string; preventDefault: () => void }

/** One lift, large: tap or slide along the line to read any workout, and open it. */
export function HistoryLiftScreen(props: HistoryLiftScreenProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <LiftScreen {...props} />
    </SystemThemeProvider>
  )
}

function LiftScreen({
  sport,
  scheme,
  progress,
  lift,
  phase,
  onPhase,
  startAt,
  sessionOf,
  onOpenSession,
  onBack,
  testID = 'history-lift',
}: HistoryLiftScreenProps) {
  const roles = useSystemRoles()
  const window = useWindowDimensions()
  const size = useTapeSize(progress.weeks.length)
  const first = progress.weeks[0].week
  const view = liftInView(lift, progress, phase)
  const { points } = view

  // The latest in view until the athlete picks one, and again once the phase changes
  const [picked, setPicked] = useState<string | null>(null)
  const changePhase = (id: number | null) => {
    setPicked(null)
    onPhase(id)
  }
  const at = points.findIndex(({ sessionId }) => sessionId === picked)
  const point = at >= 0 ? points[at] : view.latest
  const session = point ? sessionOf(point.sessionId) : undefined

  useAndroidBack(onBack)
  const backRef = useRef<HostInstance>(null)
  useEffect(() => focusOn(backRef.current), [])

  const [low, mid, high] = useMemo(() => weightScale(lift.points), [lift])
  const yOf = useMemo(
    () => (weight: number) =>
      CHART_HEIGHT - 10 - ((weight - low) / (high - low)) * (CHART_HEIGHT - 32),
    [low, high]
  )

  const scroller = useRef<ScrollViewInstance>(null)
  const scrolled = useRef(startAt)
  /** Brings a point into view, and leaves the chart where it is when it already shows. */
  const reveal = (to: LiftPoint) => {
    const x = GUTTER + dayX(to.day, first, size.pitch)
    if (x >= scrolled.current + GUTTER && x <= scrolled.current + window.width - GUTTER) return
    scrolled.current = Math.max(0, Math.min(size.end, x - window.width / 2))
    scroller.current?.scrollTo({ x: scrolled.current, animated: false })
  }
  const [start] = useState(() => ({ x: Math.min(startAt, size.end), y: 0 }))
  useLayoutEffect(() => {
    // The web ignores contentOffset
    scroller.current?.scrollTo({ x: start.x, animated: false })
    if (point) reveal(point)
    // Once, on opening, and again for the points of another phase
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase?.id])

  /** The workout nearest a place on the line. `again` goes round the ones that share its day. */
  const pickAt = (x: number, again = false) => {
    if (!Number.isFinite(x) || points.length === 0) return
    const near = points.reduce((best, each) =>
      Math.abs(dayX(each.day, first, size.pitch) - x) <=
      Math.abs(dayX(best.day, first, size.pitch) - x)
        ? each
        : best
    )
    const sameDay = points.filter(({ day }) => day === near.day)
    const here = again && point ? sameDay.indexOf(point) : -1
    // From the latest back, and round to it
    setPicked(here < 0 ? near.sessionId : sameDay.at(here - 1)!.sessionId)
  }
  const step = (to: number) => {
    const next = points[Math.max(0, Math.min(points.length - 1, to))]
    if (!next) return
    setPicked(next.sessionId)
    reveal(next)
  }
  const now = point ? points.indexOf(point) : -1
  // The scale changes sides where the marker line would run through its numbers
  const [, moveScale] = useReducer((n: number) => n + 1, 0)
  const underScale = (scroll: number) =>
    point !== null && dayX(point.day, first, size.pitch) - scroll < SCALE_WIDTH
  const scaleRight = underScale(scrolled.current)

  // Weeks that all fit have nothing to scroll, so a finger can slide along the line
  const chart = useRef<HostInstance>(null)
  const live = useRef({ pickAt, slides: size.end === 0 })
  live.current = { pickAt, slides: size.end === 0 }
  const slide = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, g) =>
          live.current.slides && Math.abs(g.dx) > DRAG_SLOP && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderMove: (_, g) => live.current.pickAt(g.moveX - GUTTER),
        onPanResponderTerminationRequest: () => false,
      }),
    []
  )

  const label = point ? pointLabel(point, progress.thisWeek) : 'None in this phase'
  const chartLabel = `${lift.name}, ${points.length} ${points.length === 1 ? 'workout' : 'workouts'}`

  return (
    <RecordShell sport={sport} scheme={scheme} hostTabBar testID={testID}>
      <View style={{ marginBottom: -8 }}>
        <TextAction
          ref={backRef}
          label="‹ History"
          accessibilityLabel="Back to History"
          color={roles.marker}
          onPress={onBack}
          testID={`${testID}-back`}
        />
      </View>
      <YStack>
        <XStack justify="space-between" items="center" gap="$3">
          <Title accessibilityRole="header" shrink={1} testID={`${testID}-name`}>
            {lift.name}
          </Title>
          {phase ? (
            <TextAction
              label="Show all"
              color={roles.marker}
              onPress={() => changePhase(null)}
              testID={`${testID}-show-all`}
            />
          ) : null}
        </XStack>
        <YStack minH={76} pt="$2" accessibilityLiveRegion="polite">
          {point ? (
            <>
              <Display
                numeric
                fontSize={48}
                lineHeight={52}
                accessibilityRole="text"
                testID={`${testID}-weight`}
              >
                {`${point.weight} lb`}
              </Display>
              <Supporting numeric testID={`${testID}-line`}>
                {lift.points.length === 1
                  ? firstPointLine(point)
                  : pointLine(point, view, phase, at >= 0, progress.thisWeek)}
              </Supporting>
            </>
          ) : (
            <Supporting testID={`${testID}-line`}>None in this phase</Supporting>
          )}
        </YStack>
      </YStack>

      <YStack>
        {/* One workout makes no line */}
        {lift.points.length > 1 ? (
          <View style={{ marginHorizontal: -GUTTER }}>
            <ScrollView
              ref={scroller}
              horizontal
              contentOffset={start}
              scrollEnabled={size.end > 0}
              onScroll={(event) => {
                const was = underScale(scrolled.current)
                scrolled.current = event.nativeEvent.contentOffset.x
                if (underScale(scrolled.current) !== was) moveScale()
              }}
              scrollEventThrottle={16}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: GUTTER }}
              testID={`${testID}-tape`}
            >
              <View style={{ width: size.width }}>
                <View
                  ref={chart}
                  {...slide.panHandlers}
                  accessible
                  focusable
                  accessibilityRole="adjustable"
                  accessibilityLabel={chartLabel}
                  accessibilityValue={{ text: label }}
                  accessibilityHint="Steps through the workouts."
                  // react-native-web reads only the aria-* spellings
                  aria-valuemin={1}
                  aria-valuemax={Math.max(1, points.length)}
                  aria-valuenow={Math.max(1, now + 1)}
                  aria-valuetext={label}
                  accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                  onAccessibilityAction={(event: AccessibilityActionEvent) =>
                    step(now + (event.nativeEvent.actionName === 'increment' ? 1 : -1))
                  }
                  {...({
                    onKeyDown: (event: WebKeyEvent) => {
                      const to = {
                        ArrowRight: now + 1,
                        ArrowUp: now + 1,
                        ArrowLeft: now - 1,
                        ArrowDown: now - 1,
                        Home: 0,
                        End: points.length - 1,
                      }[event.key]
                      if (to === undefined) return
                      event.preventDefault()
                      step(to)
                    },
                  } as object)}
                  style={
                    Platform.OS === 'web'
                      ? ({
                          height: CHART_HEIGHT,
                          cursor: 'pointer',
                          userSelect: 'none',
                          // Weeks that scroll keep the browser's own sideways drag
                          touchAction: size.end > 0 ? 'auto' : 'pan-y',
                        } as ViewStyle)
                      : { height: CHART_HEIGHT }
                  }
                  testID={`${testID}-chart`}
                >
                  <Pressable
                    onPress={(event: GestureResponderEvent) =>
                      pickAt(pressX(event, chart.current as unknown as Element | null), true)
                    }
                    accessible={false}
                    importantForAccessibility="no"
                    tabIndex={-1}
                    style={StyleSheet.absoluteFill}
                    testID={`${testID}-touch`}
                  />
                  <View style={StyleSheet.absoluteFill} pointerEvents="none">
                    {[low, mid, high].map((weight) => (
                      <View
                        key={weight}
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          top: yOf(weight),
                          height: 1,
                          backgroundColor: hexWithAlpha(roles.words, 0.2) as string,
                        }}
                      />
                    ))}
                    {point ? (
                      <Svg
                        width={2}
                        height={CHART_HEIGHT}
                        style={{
                          position: 'absolute',
                          left: dayX(point.day, first, size.pitch) - 1,
                        }}
                      >
                        <Path
                          d={`M1 6V${CHART_HEIGHT}`}
                          stroke={hexWithAlpha(roles.words, 0.72) as string}
                        />
                      </Svg>
                    ) : null}
                    <LiftLine
                      points={lift.points}
                      yOf={yOf}
                      height={CHART_HEIGHT}
                      first={first}
                      size={size}
                      phase={phase}
                      stroke={3.2}
                      dot={point}
                      dotSize={6}
                    />
                  </View>
                </View>
                <View style={{ marginTop: 6 }}>
                  <PhaseRuler
                    progress={progress}
                    phase={phase}
                    onPhase={changePhase}
                    pitch={size.pitch}
                    testID={testID}
                  />
                </View>
              </View>
            </ScrollView>
            {/* The weights hold still while the weeks scroll */}
            <View
              style={{ position: 'absolute', left: GUTTER, right: GUTTER, top: 0 }}
              pointerEvents="none"
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {[low, mid, high].map((weight) => (
                <Caption
                  key={weight}
                  numeric
                  position="absolute"
                  t={yOf(weight) - 18}
                  {...(scaleRight ? { r: 0 } : { l: 0 })}
                  maxFontSizeMultiplier={1.25}
                >
                  {String(weight)}
                </Caption>
              ))}
            </View>
          </View>
        ) : null}

        {session ? (
          <SessionRow session={session} onOpen={onOpenSession} testID={`${testID}-session`} />
        ) : null}
      </YStack>
    </RecordShell>
  )
}
