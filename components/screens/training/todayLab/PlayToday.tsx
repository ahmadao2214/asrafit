/**
 * Direction C — The play. The hero is a drawing: today's session drawn on the
 * sport's board the way a coach draws a play. Each exercise is a stop on a
 * route that draws itself in when the screen opens. While a session is under
 * way the pen has drawn up to where you are; done, the play is complete and
 * every stop is crossed; a rest day shows the board at rest with the week's
 * plays ahead.
 *
 * The athlete's spot is a slot (`athlete` prop): today a marker dot, later
 * the animated figure from the runtime-figure branch.
 */
import React, { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Pressable, useWindowDimensions, type LayoutChangeEvent } from 'react-native'
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated'
import Svg, { Circle, Path } from 'react-native-svg'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { ROW_PRESS } from '../TrainingParts'
import { MOTION } from '../../../../lib/motion'
import {
  playDrawnShare,
  playLengths,
  playPath,
  playStops,
  reachedStop,
  type TodayLabModel,
  type TodayLabStop,
} from '../../../../lib/todayLab'
import {
  Body,
  DIVIDER_OPACITY,
  Overline,
  Supporting,
  SystemThemeProvider,
  TextAction,
  useSystemRoles,
} from '../../../system'
import {
  BoardField,
  Headline,
  LabActions,
  LabScreen,
  MAX_PHONE_WIDTH,
  NO_SELECT,
  Rise,
  STAGGER_MS,
  exercisesWord,
  useMayMove,
  useSlow,
  useTopPad,
  WeekRuler,
  wordsAt,
  type TodayDirectionProps,
} from './parts'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** The pen's curve (DESIGN.md Motion: draw-on). */
const DRAW_EASE = Easing.bezier(0.45, 0, 0.25, 1)
const DRAW_MS = MOTION.drawOnMs
const STOP_R = 15
const LABEL_W = 168

function boardHeight(stops: number): number {
  return Math.max(320, Math.min(540, stops * 84))
}

/** The default athlete: the marker dot with one ring (DESIGN.md: a plain dot, no number). */
export function AthleteDot({ color }: { color: ColorTokens }) {
  return (
    <Svg width={36} height={36} viewBox="0 0 36 36">
      <Circle cx={18} cy={18} r={15} fill="none" stroke={String(color)} strokeOpacity={0.5} strokeWidth={1.6} />
      <Circle cx={18} cy={18} r={8} fill={String(color)} />
    </Svg>
  )
}

/** A stroke that draws on from 0 to `share` of its length, and redraws to a new share. */
export function DrawnPath({
  d,
  length,
  share,
  color,
  width,
  opacity = 1,
  delay = 0,
}: {
  d: string
  length: number
  share: number
  color: ColorTokens
  width: number
  opacity?: number
  delay?: number
}) {
  const move = useMayMove()
  const slow = useSlow()
  const drawn = useSharedValue(move ? 0 : share)
  useEffect(() => {
    if (!move) {
      drawn.value = share
      return
    }
    const timer = setTimeout(() => {
      drawn.value = withTiming(share, { duration: DRAW_MS * slow, easing: DRAW_EASE })
    }, delay * slow)
    return () => clearTimeout(timer)
  }, [share, move, delay, slow, drawn])
  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - drawn.value),
  }))
  return (
    <AnimatedPath
      d={d}
      fill="none"
      stroke={String(color)}
      strokeWidth={width}
      strokeOpacity={opacity}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[length, length]}
      animatedProps={animatedProps}
    />
  )
}

function StopMark({
  stop,
  index,
  roles,
  dim,
}: {
  stop: TodayLabStop
  index: number
  roles: ReturnType<typeof useSystemRoles>
  dim: boolean
}) {
  const size = STOP_R * 2
  return (
    <YStack
      width={size}
      height={size}
      rounded={STOP_R}
      bg={roles.boardSurface}
      borderWidth={1.6}
      borderColor={stop.status === 'done' ? wordsAt(roles, DIVIDER_OPACITY) : roles.words}
      items="center"
      justify="center"
      opacity={dim ? 0.6 : 1}
    >
      {stop.status === 'done' ? (
        <Svg width={14} height={14} viewBox="0 0 14 14">
          <Path d="M2.5 2.5 L11.5 11.5 M11.5 2.5 L2.5 11.5" stroke={String(roles.words)} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      ) : (
        <Text fontFamily="$display" fontWeight="700" fontSize={16} lineHeight={18} color={roles.words} style={{ fontVariant: ['tabular-nums'] }}>
          {String(index + 1)}
        </Text>
      )}
    </YStack>
  )
}

/** The play: route, stops, names and the athlete, on the sport's board. */
function PlayBoard({
  model,
  sport,
  scheme,
  athlete,
  testID,
}: Pick<TodayDirectionProps, 'model' | 'sport' | 'scheme' | 'athlete'> & { testID: string }) {
  const roles = useSystemRoles({ sport, scheme })
  // The board is full width: start from the window so the route doesn't move after layout.
  const window = useWindowDimensions()
  const [width, setWidth] = useState(Math.round(Math.min(window.width, MAX_PHONE_WIDTH)))
  const stops: readonly TodayLabStop[] = useMemo(() => {
    if (model.stops.length > 0) return model.stops
    const n = model.workout?.exerciseCount ?? 0
    return Array.from({ length: n }, (_, i) => ({ id: `stop-${i}`, name: '', status: 'later' as const }))
  }, [model.stops, model.workout?.exerciseCount])
  const height = boardHeight(stops.length)
  const points = useMemo(() => playStops(stops.length, width, height, 44), [stops.length, width, height])
  const d = useMemo(() => playPath(points), [points])
  const lengths = useMemo(() => playLengths(points), [points])
  const reached = reachedStop(model, stops.length)
  const penShare = playDrawnShare(lengths, reached)
  const locked = model.state === 'locked'
  const athleteAt = model.state === 'done' ? -1 : model.state === 'live' ? reached : model.state === 'ready' ? 0 : -1
  const doneCount = stops.filter((s) => s.status === 'done').length
  const label =
    model.state === 'done'
      ? `The play is complete: all ${stops.length} ${exercisesWord(stops.length)} done.`
      : model.state === 'live'
        ? `The play is drawn to exercise ${reached + 1} of ${stops.length}; ${doneCount} done.`
        : `Today's play: ${stops.length} ${exercisesWord(stops.length)}${stops[0]?.name ? `, starting with ${stops[0].name}` : ''}.`

  return (
    <YStack
      testID={`${testID}-board`}
      position="relative"
      height={height}
      onLayout={(e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={NO_SELECT}
    >
      <BoardField sport={sport} scheme={scheme} lineOpacity={0.5} />
      <YStack position="absolute" t={0} r={0} b={0} l={0} pointerEvents="none" aria-hidden>
        <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          {/* The route in the words colour, drawn on as the screen opens. */}
          <DrawnPath d={d} length={lengths.total} share={1} color={roles.words} width={1.6} opacity={locked ? 0.32 : 0.6} />
          {/* The pen: drawn up to where the athlete is. */}
          {penShare > 0 ? <DrawnPath d={d} length={lengths.total} share={penShare} color={roles.marker} width={2.8} delay={120} /> : null}
        </Svg>
      </YStack>
      {points.map((p, i) => {
        const stop = stops[i]
        if (!stop) return null
        const onLeft = p.x > width / 2
        const appear = Math.round(((lengths.at[i] ?? 0) / Math.max(1, lengths.total)) * 360)
        return (
          <React.Fragment key={stop.id}>
            <YStack position="absolute" l={p.x - STOP_R} t={p.y - STOP_R} aria-hidden>
              <Rise delay={appear} distance={6} duration={240}>
                {i === athleteAt ? (
                  <YStack width={STOP_R * 2} height={STOP_R * 2} items="center" justify="center">
                    <YStack position="absolute" l={-3} t={-3}>
                      {athlete ?? <AthleteDot color={roles.marker} />}
                    </YStack>
                  </YStack>
                ) : (
                  <StopMark stop={stop} index={i} roles={roles} dim={locked} />
                )}
              </Rise>
            </YStack>
            {stop.name ? (
              <YStack
                position="absolute"
                t={p.y - 12}
                width={LABEL_W}
                {...(onLeft ? { r: width - p.x + STOP_R + 10, items: 'flex-end' as const } : { l: p.x + STOP_R + 10 })}
                aria-hidden
              >
                <Rise delay={appear + 40} distance={4} duration={240} style={{ alignItems: onLeft ? 'flex-end' : 'flex-start' }}>
                  <Text
                    fontFamily="$body"
                    fontWeight={stop.status === 'next' ? '700' : '600'}
                    fontSize={14}
                    lineHeight={18}
                    color={i === athleteAt && model.state === 'live' ? roles.marker : roles.words}
                    opacity={stop.status === 'done' ? 0.72 : 1}
                    bg={roles.boardSurface}
                    px="$1"
                    self={onLeft ? 'flex-end' : 'flex-start'}
                    text={onLeft ? 'right' : 'left'}
                  >
                    {stop.name}
                  </Text>
                </Rise>
              </YStack>
            ) : null}
          </React.Fragment>
        )
      })}
    </YStack>
  )
}

/** A session ahead, as a small play: its stops on a short zigzag. */
function MiniPlay({ count, color }: { count: number; color: ColorTokens }) {
  const pts = playStops(Math.min(count, 6), 56, 56, 8)
  return (
    <Svg width={56} height={56} viewBox="0 0 56 56">
      <Path d={playPath(pts)} fill="none" stroke={String(color)} strokeOpacity={0.72} strokeWidth={1.4} strokeLinecap="round" />
      {pts.map((p, i) => (
        <Circle key={i} cx={p.x} cy={p.y} r={3.2} fill={String(color)} />
      ))}
    </Svg>
  )
}

function RestBoard({ model, sport, scheme, testID }: Pick<TodayDirectionProps, 'model' | 'sport' | 'scheme'> & { testID: string }) {
  const roles = useSystemRoles({ sport, scheme })
  return (
    <YStack testID={`${testID}-board`} position="relative" height={340} justify="center" px="$4" style={NO_SELECT}>
      <BoardField sport={sport} scheme={scheme} lineOpacity={0.4} />
      <Rise distance={14}>
        <YStack self="flex-start">
          <Headline size={112} color={roles.words} lineHeight={98} accessibilityRole="header" accessibilityLabel="Rest day">
            {'Rest\nday'}
          </Headline>
        </YStack>
      </Rise>
      <Rise delay={STAGGER_MS * 3}>
        <YStack pt="$5">
          <WeekRuler days={model.weekDays} sport={sport} scheme={scheme} testID={`${testID}-week-ruler`} />
        </YStack>
      </Rise>
    </YStack>
  )
}

function kicker(model: TodayLabModel): string {
  switch (model.state) {
    case 'ready':
      return "Today's play"
    case 'live':
      return `Paused · ${model.live?.doneCount ?? 0} of ${model.live?.total ?? 0} done`
    case 'done':
      return 'Play complete'
    case 'rest':
      return 'No session today'
    case 'locked':
      return 'Not open yet'
    case 'setup':
      return 'Welcome'
  }
}

function PlayInner({ model, sport, scheme, starting, actions = {}, athlete, testID = 'today-play' }: TodayDirectionProps) {
  const roles = useSystemRoles({ sport, scheme })
  const top = useTopPad()
  const w = model.workout
  const meta = w ? [w.minutes ? `${w.minutes} min` : null, `${w.exerciseCount} ${exercisesWord(w.exerciseCount)}`].filter(Boolean).join(' · ') : ''
  const next = model.upcoming[0]

  let heading: ReactNode
  if (model.state === 'rest') heading = null
  else if (model.state === 'setup')
    heading = (
      <Headline size={44} color={roles.words} accessibilityRole="header">
        Your plan starts here
      </Headline>
    )
  else
    heading = (
      <YStack gap="$1">
        <Headline size={44} color={roles.words} accessibilityRole="header" testID={`${testID}-name`}>
          {w?.name ?? ''}
        </Headline>
        {meta ? <Supporting numeric>{meta}</Supporting> : null}
      </YStack>
    )

  return (
    <LabScreen sport={sport} scheme={scheme} ground={roles.boardSurface} onSelectTab={actions.onSelectTab} testID={testID}>
      <YStack pt={top} gap="$4" pb="$5">
        <YStack px="$4" gap="$3">
          <XStack items="center" justify="space-between" accessible accessibilityRole="header" accessibilityLabel={`${model.dateLabel}${model.week ? `, week ${model.week}` : ''}`}>
            <Overline>{model.dateLabel}</Overline>
            {model.week ? <Overline numeric>{`Week ${model.week}`}</Overline> : null}
          </XStack>
          <Rise delay={STAGGER_MS} cue={model.state}>
            <YStack gap="$1.5">
              <Overline color={model.state === 'live' ? 'marker' : 'words'} opacity={model.state === 'live' ? 1 : undefined}>
                {kicker(model)}
              </Overline>
              {heading}
            </YStack>
          </Rise>
        </YStack>

        {model.state === 'rest' ? (
          <RestBoard model={model} sport={sport} scheme={scheme} testID={testID} />
        ) : model.state === 'setup' ? (
          <YStack height={220} position="relative">
            <BoardField sport={sport} scheme={scheme} lineOpacity={0.8} />
          </YStack>
        ) : (
          <PlayBoard model={model} sport={sport} scheme={scheme} athlete={athlete} testID={testID} />
        )}

        <YStack px="$4" gap="$4">
          {model.state === 'locked' && model.locked ? <Body>{model.locked.text}</Body> : null}
          {model.state === 'setup' ? <Body>Answer a few questions and your first play is drawn here.</Body> : null}
          {model.checkIn ? (
            <YStack>
              <Body fontWeight="600">{`Your ${model.checkIn.phase} block is over`}</Body>
              <TextAction label="Check in" onPress={actions.onOpenCheckIn} testID={`${testID}-check-in`} />
            </YStack>
          ) : null}
          <Rise delay={STAGGER_MS * 5} cue={model.state}>
            <LabActions model={model} sport={sport} scheme={scheme} starting={starting} actions={actions} testID={testID} />
          </Rise>

          {model.state === 'rest' && model.upcoming.length > 0 ? (
            <YStack gap="$2" testID={`${testID}-ahead`}>
              <Overline>{"This week's plays"}</Overline>
              {model.upcoming.map((u) => (
                <Pressable
                  key={`${u.dayShort}-${u.date}`}
                  onPress={() => actions.onOpenUpNext?.(u.templateId)}
                  accessibilityRole="button"
                  accessibilityLabel={`${u.dayName} ${u.date}: ${u.name}${u.meta ? `, ${u.meta}` : ''}`}
                  style={ROW_PRESS}
                >
                  <XStack items="center" gap="$3" minH={64} pointerEvents="none">
                    <YStack aria-hidden>
                      <MiniPlay count={u.exerciseCount ?? 5} color={roles.words} />
                    </YStack>
                    <YStack flex={1}>
                      <Overline>{`${u.dayName} ${u.date}`}</Overline>
                      <Body fontWeight="600">{u.name}</Body>
                      {u.meta ? <Supporting numeric>{u.meta}</Supporting> : null}
                    </YStack>
                  </XStack>
                </Pressable>
              ))}
            </YStack>
          ) : next && model.state !== 'setup' ? (
            <Pressable
              onPress={() => actions.onOpenUpNext?.(next.templateId)}
              accessibilityRole="button"
              accessibilityLabel={`Up next: ${next.dayName} ${next.date}, ${next.name}`}
              style={ROW_PRESS}
            >
              <XStack minH={44} items="center" gap="$3" pointerEvents="none">
                <Overline>Up next</Overline>
                <Body flex={1}>{`${next.dayName} · ${next.name}`}</Body>
              </XStack>
            </Pressable>
          ) : null}
        </YStack>
      </YStack>
    </LabScreen>
  )
}

export function PlayToday(props: TodayDirectionProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <PlayInner {...props} />
    </SystemThemeProvider>
  )
}
