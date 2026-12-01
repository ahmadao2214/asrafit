/**
 * Direction A — Game-day poster. Type is the hero.
 *
 * The top of the screen is the sport's board, edge to edge, and on it the
 * day's one fact set large in the headline face. Every way it bends
 * DESIGN.md is a dial (`settings`, a PosterSettings from lib/todayLab.ts),
 * so the owner can tune it in the lab and the chosen values ship as they are
 * once the Tune panel is deleted. With the Strict rules preset it is the
 * by-the-book Today: instrument ground, Display-size name, the date row.
 */
import React, { useMemo, useState } from 'react'
import { Pressable, type LayoutChangeEvent } from 'react-native'
import Animated from 'react-native-reanimated'
import Svg, { Circle, Path } from 'react-native-svg'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import { ROW_PRESS } from '../TrainingParts'
import {
  POSTER_PRESETS,
  playDrawnShare,
  playLengths,
  playPath,
  playStops,
  posterFontSize,
  posterLight,
  posterStatSize,
  reachedStop,
  type PosterSettings,
  type TodayLabModel,
} from '../../../../lib/todayLab'
import {
  Body,
  Overline,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
  Title,
  hexWithAlpha,
  useSystemRoles,
} from '../../../system'
import {
  BoardField,
  FadeTo,
  Headline,
  LabActions,
  LabScreen,
  NO_SELECT,
  Rise,
  STAGGER_MS,
  VerticalFade,
  WeekRuler,
  exercisesWord,
  useContentWidth,
  useEasedOpacity,
  useTopPad,
  type TodayDirectionProps,
} from './parts'
import { DrawnPath } from './PlayToday'
import { LiveClockReadout, Readout } from './ScoreboardToday'

export type PosterTodayProps = TodayDirectionProps & {
  /** The dials. Defaults to the Poster as first built. */
  settings?: PosterSettings
}

/** What the type sits on, for a halo: the board where there is one, else the instrument ground. */
type Paint = { words: ColorTokens; halo?: ColorTokens; accent: boolean; fill: boolean }

function kicker(model: TodayLabModel): string {
  switch (model.state) {
    case 'ready':
      return "Today's session"
    case 'live':
      return `Paused · ${model.live?.doneCount ?? 0} of ${model.live?.total ?? 0} done`
    case 'done':
      return 'Done today'
    case 'rest':
      return `${model.weekday} · no session`
    case 'locked':
      return 'Not open yet'
    case 'setup':
      return 'Welcome'
  }
}

/** One counted number with its unit. At the system's sizes it's a Title, as on the shipping card. */
function Stat({ value, unit, size, paint }: { value: string; unit: string; size: number; paint: Paint }) {
  return (
    <YStack accessible accessibilityLabel={`${value} ${unit}`} self="flex-start" {...(paint.halo ? { bg: paint.halo, px: '$1' } : null)}>
      {size <= 24 ? (
        <Title numeric>{value}</Title>
      ) : (
        <Headline size={size} color={paint.words} tabular uppercase={false}>
          {value}
        </Headline>
      )}
      <Overline>{unit}</Overline>
    </YStack>
  )
}

function Stats({ items, size, paint }: { items: { value: string; unit: string }[]; size: number; paint: Paint }) {
  if (items.length === 0) return null
  return (
    <XStack gap="$6">
      {items.map((it) => (
        <Stat key={it.unit} value={it.value} unit={it.unit} size={size} paint={paint} />
      ))}
    </XStack>
  )
}

/** The workout's counts for the state: [exercises, minutes] or [done, minutes in]. */
function countsOf(model: TodayLabModel): { value: string; unit: string }[] {
  const w = model.workout
  if (model.state === 'live' && model.live) {
    return [
      { value: `${model.live.doneCount}/${model.live.total}`, unit: 'done' },
      { value: String(model.live.elapsedMinutes), unit: 'min in' },
    ]
  }
  if (model.state === 'done' && model.final) {
    const minutes = model.final.durationSeconds ? Math.round(model.final.durationSeconds / 60) : null
    return [
      { value: String(model.final.exerciseCount), unit: exercisesWord(model.final.exerciseCount) },
      ...(minutes ? [{ value: String(minutes), unit: 'min' }] : []),
    ]
  }
  if (!w) return []
  return [
    { value: String(w.exerciseCount), unit: exercisesWord(w.exerciseCount) },
    ...(w.minutes ? [{ value: String(w.minutes), unit: 'min' }] : []),
  ]
}

/** The hero for the state and the hero dial: name huge, giant numeral, or both. */
function Hero({ model, settings, paint }: { model: TodayLabModel; settings: PosterSettings; paint: Paint }) {
  const width = useContentWidth()
  const name = model.workout?.name ?? ''
  const stat = posterStatSize(settings.headline)
  const counts = countsOf(model)

  // The one big word of a done or rest day.
  if (model.state === 'rest' || model.state === 'done') {
    const word = model.state === 'rest' ? 'Rest day' : 'Done'
    const size = posterFontSize(word, width, settings.bigWord, 28)
    return (
      <YStack gap="$3">
        <Headline size={size} color={paint.words} halo={paint.halo} accessibilityRole="header" accessibilityLabel={word} lineHeight={size <= 28 ? 34 : Math.round(size * 0.88)} testID="poster-big-word">
          {model.state === 'rest' && size >= 72 ? 'Rest\nday' : word}
        </Headline>
        {model.state === 'done' ? (
          <>
            <SectionTitle accessibilityRole="text" self="flex-start" {...(paint.halo ? { bg: paint.halo } : null)}>
              {name}
            </SectionTitle>
            {settings.hero !== 'name' ? <Stats items={counts} size={stat} paint={paint} /> : null}
          </>
        ) : (
          <Body maxW={320} self="flex-start" {...(paint.halo ? { bg: paint.halo } : null)}>
            Recover today. Eat well, sleep, and come back ready.
          </Body>
        )}
      </YStack>
    )
  }

  if (model.state === 'setup') {
    const size = posterFontSize('Your plan starts here', width, settings.headline, 28)
    return (
      <YStack gap="$3">
        <Headline size={size} color={paint.words} halo={paint.halo} accessibilityRole="header">
          Your plan starts here
        </Headline>
        <Body maxW={320}>Answer a few questions and your first session shows up here.</Body>
      </YStack>
    )
  }

  const nameSize = posterFontSize(name, width, settings.headline, 28)
  const clockShown = model.state === 'live' && (settings.midWorkout === 'clock' || settings.midWorkout === 'routeClock')
  if (settings.hero === 'numeral' && !clockShown) {
    // The giant numeral leads; the name sits under it at the system's Display size.
    const lead =
      model.state === 'live'
        ? counts[0]
        : settings.numeral === 'minutes' && model.workout?.minutes
          ? { value: String(model.workout.minutes), unit: 'minutes' }
          : counts[0]
    const rest = counts.filter((c) => c !== lead && c.unit !== (lead?.unit === 'minutes' ? 'min' : ''))
    const size = Math.min(settings.bigWord, posterFontSize(lead?.value ?? '0', width, 200, 28))
    return (
      <YStack gap="$2">
        {lead ? (
          <YStack accessible accessibilityLabel={`${lead.value} ${lead.unit}`} self="flex-start" {...(paint.halo ? { bg: paint.halo, px: '$1' } : null)}>
            <Headline size={size} color={paint.words} tabular uppercase={false} lineHeight={size <= 28 ? 34 : Math.round(size * 0.86)} testID="poster-numeral">
              {lead.value}
            </Headline>
            <Overline>{lead.unit}</Overline>
          </YStack>
        ) : null}
        <Headline size={28} color={paint.words} halo={paint.halo} accessibilityRole="header" testID="poster-name">
          {name}
        </Headline>
        {rest.length > 0 && model.state !== 'live' ? (
          <Supporting numeric self="flex-start" {...(paint.halo ? { bg: paint.halo } : null)}>
            {rest.map((c) => `${c.value} ${c.unit}`).join(' · ')}
          </Supporting>
        ) : null}
      </YStack>
    )
  }

  return (
    <YStack gap="$3">
      <Headline size={nameSize} color={paint.words} halo={paint.halo} accessibilityRole="header" testID="poster-name">
        {name}
      </Headline>
      {/* With the clock showing, the clock is the numbers. */}
      {clockShown ? null : settings.hero === 'both' ? (
        <Stats items={counts} size={stat} paint={paint} />
      ) : (
        <Body numeric self="flex-start" {...(paint.halo ? { bg: paint.halo } : null)}>
          {counts.map((c) => `${c.value} ${c.unit}`).join(' · ')}
        </Body>
      )}
    </YStack>
  )
}

/** Mid-workout with Scoreboard's clock: the live bug, the active-time clock and the exercise you're on. */
function LiveClock({ model, settings, paint }: { model: TodayLabModel; settings: PosterSettings; paint: Paint }) {
  const roles = useSystemRoles()
  if (!model.live) return null
  const on = Math.min(model.live.total, model.live.doneCount + 1)
  // One size for both readouts: the stats' size, but never under the Title.
  const size = Math.max(28, posterStatSize(settings.headline))
  const filled = paint.fill
  return (
    <YStack gap="$2" testID="poster-live-clock">
      <XStack
        self="flex-start"
        items="center"
        gap="$2"
        px="$2"
        py="$1"
        rounded="$2"
        bg={filled ? roles.marker : (paint.halo ?? 'transparent')}
        borderWidth={filled ? 0 : 1}
        borderColor={paint.accent ? roles.marker : hexWithAlpha(String(roles.words), 0.72)}
        accessible
        accessibilityRole="text"
        accessibilityLabel="Live, paused"
      >
        <YStack width={6} height={6} rounded={3} bg={filled ? roles.buttonLabel : paint.accent ? roles.marker : roles.words} aria-hidden />
        <Overline color={filled ? 'buttonLabel' : paint.accent ? 'marker' : 'words'} opacity={1}>
          Live · paused
        </Overline>
      </XStack>
      <XStack gap="$6">
        <YStack self="flex-start" {...(paint.halo ? { bg: paint.halo, px: '$1' } : null)}>
          <Overline>Clock</Overline>
          <LiveClockReadout model={model} color={paint.words} size={size} />
        </YStack>
        <YStack self="flex-start" {...(paint.halo ? { bg: paint.halo, px: '$1' } : null)}>
          <Overline>Exercise</Overline>
          <Readout value={`${on}/${model.live.total}`} label={`Exercise ${on} of ${model.live.total}`} color={paint.words} cue="poster" size={size} />
        </YStack>
      </XStack>
    </YStack>
  )
}

/** Mid-workout with Play's route: the session drawn on the court behind the type. */
function PosterRoute({ model, width, height, accent }: { model: TodayLabModel; width: number; height: number; accent: boolean }) {
  const roles = useSystemRoles()
  const n = model.stops.length || model.live?.total || 0
  const points = useMemo(() => playStops(n, width, height, 48), [n, width, height])
  const d = useMemo(() => playPath(points), [points])
  const lengths = useMemo(() => playLengths(points), [points])
  if (n === 0 || width <= 0 || height <= 0) return null
  const reached = reachedStop(model, n)
  const pen = accent ? roles.marker : roles.words
  return (
    <YStack position="absolute" t={0} l={0} width={width} height={height} pointerEvents="none" aria-hidden testID="poster-route">
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <DrawnPath d={d} length={lengths.total} share={1} color={roles.words} width={1.6} opacity={0.45} />
        {reached > 0 ? <DrawnPath d={d} length={lengths.total} share={playDrawnShare(lengths, reached)} color={pen} width={2.8} delay={120} /> : null}
        {points.map((p, i) => {
          const status = model.stops[i]?.status ?? (i < (model.live?.doneCount ?? 0) ? 'done' : 'later')
          if (i === reached) {
            return (
              <React.Fragment key={i}>
                <Circle cx={p.x} cy={p.y} r={14} fill="none" stroke={String(pen)} strokeOpacity={0.5} strokeWidth={1.6} />
                <Circle cx={p.x} cy={p.y} r={7} fill={String(pen)} />
              </React.Fragment>
            )
          }
          if (status === 'done') {
            return <Path key={i} d={`M${p.x - 6} ${p.y - 6} L${p.x + 6} ${p.y + 6} M${p.x + 6} ${p.y - 6} L${p.x - 6} ${p.y + 6}`} stroke={String(roles.words)} strokeWidth={2} strokeLinecap="round" />
          }
          return <Circle key={i} cx={p.x} cy={p.y} r={7} fill="none" stroke={String(roles.words)} strokeOpacity={0.72} strokeWidth={1.6} />
        })}
      </Svg>
    </YStack>
  )
}

/** A band of the ground under the type, feathered top and bottom: dims the court lines there only. */
function DimBand({ top, height, color, strength }: { top: number; height: number; color: ColorTokens; strength: number }) {
  if (height <= 0) return null
  const feather = 28
  return (
    <YStack position="absolute" l={0} r={0} t={top - feather} height={height + feather * 2} pointerEvents="none" opacity={1 - strength} testID="poster-dim-band">
      <YStack position="absolute" l={0} r={0} t={0} height={feather}>
        <VerticalFade color={color} from={0} to={1} />
      </YStack>
      <YStack position="absolute" l={0} r={0} t={feather} b={feather} bg={color} />
      <YStack position="absolute" l={0} r={0} b={0} height={feather}>
        <VerticalFade color={color} from={1} to={0} />
      </YStack>
    </YStack>
  )
}

/** The next sessions, set large. */
function Schedule({ model, size, onOpen }: { model: TodayLabModel; size: number; onOpen?: (id?: string) => void }) {
  const roles = useSystemRoles()
  if (model.upcoming.length === 0) return null
  return (
    <YStack gap="$3" testID="poster-schedule">
      <Overline>Your schedule</Overline>
      {model.upcoming.map((u, i) => (
        <Pressable
          key={`${u.dayShort}-${u.date}`}
          onPress={() => onOpen?.(u.templateId)}
          accessibilityRole="button"
          accessibilityLabel={`${u.dayName} ${u.date}: ${u.name}${u.meta ? `, ${u.meta}` : ''}${i === 0 ? ', next' : ''}`}
          style={ROW_PRESS}
        >
          <YStack gap="$0.5" pointerEvents="none">
            <XStack items="center" gap="$2">
              <Headline size={size} color={roles.words}>
                {u.dayName}
              </Headline>
              {i === 0 ? (
                <Overline color="marker" opacity={1}>
                  Next
                </Overline>
              ) : null}
            </XStack>
            <SectionTitle accessibilityRole="text">{u.name}</SectionTitle>
            {u.meta ? <Supporting numeric>{u.meta}</Supporting> : null}
          </YStack>
        </Pressable>
      ))}
    </YStack>
  )
}

function UpNextLine({ model, onOpen }: { model: TodayLabModel; onOpen?: (id?: string) => void }) {
  const next = model.upcoming[0]
  if (!next) return null
  return (
    <Pressable
      onPress={() => onOpen?.(next.templateId)}
      accessibilityRole="button"
      accessibilityLabel={`Up next: ${next.dayName} ${next.date}, ${next.name}`}
      style={ROW_PRESS}
      testID="poster-up-next"
    >
      <XStack minH={44} items="center" gap="$3" pointerEvents="none">
        <Overline>Up next</Overline>
        <Body numeric flex={1}>
          {`${next.dayShort.charAt(0)}${next.dayShort.slice(1).toLowerCase()} ${next.date} · ${next.name}`}
        </Body>
      </XStack>
    </Pressable>
  )
}

function PosterInner({
  model,
  sport,
  scheme,
  starting,
  actions = {},
  settings = POSTER_PRESETS.asBuilt,
  testID = 'today-poster',
}: PosterTodayProps) {
  const roles = useSystemRoles({ sport, scheme })
  const top = useTopPad()
  const light = posterLight(settings, model.state)
  const board = useEasedOpacity(light.board)
  const wash = useEasedOpacity(light.wash)
  const lines = useEasedOpacity(light.lines)
  const [poster, setPoster] = useState({ w: 0, h: 0 })
  const [heroBox, setHeroBox] = useState({ y: 0, h: 0 })

  const courtOn = settings.court !== 'off'
  const ground = light.board > 0 ? roles.boardSurface : roles.instrumentBackground
  const live = model.state === 'live'
  const showRoute = live && (settings.midWorkout === 'route' || settings.midWorkout === 'routeClock')
  const showClock = live && (settings.midWorkout === 'clock' || settings.midWorkout === 'routeClock')
  // On a rest day "Up next" grows into the schedule: the next two days are the day's news.
  const showSchedule =
    model.upcoming.length > 0 && (settings.below === 'schedule' || (settings.below === 'upNext' && model.state === 'rest'))
  const paint: Paint = {
    words: roles.words,
    // DESIGN.md's halo: an opaque backing where type crosses court lines.
    halo: courtOn && settings.backing === 'solid' ? ground : undefined,
    accent: settings.accent !== 'none',
    fill: settings.accent === 'wash',
  }

  return (
    <LabScreen sport={sport} scheme={scheme} ground={roles.instrumentBackground} onSelectTab={actions.onSelectTab} testID={testID}>
      <YStack
        position="relative"
        overflow="hidden"
        pb="$8"
        style={NO_SELECT}
        onLayout={(e: LayoutChangeEvent) => setPoster({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        testID={`${testID}-ground`}
      >
        {/* The ground, bottom to top: board colour, court, the dimmed band under the type, the route, the sport's light. */}
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: String(roles.boardSurface) }, board]} />
        {courtOn ? (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, lines]}>
            <BoardField sport={sport} scheme={scheme} />
          </Animated.View>
        ) : null}
        {courtOn && settings.backing === 'dimmed' ? (
          <DimBand top={heroBox.y} height={heroBox.h} color={ground} strength={settings.lineStrength} />
        ) : null}
        {showRoute ? <PosterRoute model={model} width={poster.w} height={poster.h} accent={paint.accent} /> : null}
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, wash]}>
          {/* The sport's colour, strongest at the top, falling off toward the action. */}
          <VerticalFade color={roles.marker} from={0.62} to={0.18} />
        </Animated.View>
        <FadeTo to={roles.instrumentBackground} height={180} />

        <YStack pt={top} px="$4" gap="$4">
          <Rise>
            {settings.date === 'ruler' ? (
              <XStack items="flex-end" justify="space-between" gap="$3">
                <WeekRuler days={model.weekDays} sport={sport} scheme={scheme} accent={paint.accent} testID={`${testID}-week-ruler`} />
                <YStack items="flex-end" accessible accessibilityRole="header" accessibilityLabel={`${model.dateLabel}${model.week ? `, week ${model.week}` : ''}`}>
                  <Overline numeric>{model.week ? `Week ${model.week}` : model.weekday}</Overline>
                  <Headline size={28} color={roles.words} tabular>
                    {`${model.month} ${model.day}`}
                  </Headline>
                </YStack>
              </XStack>
            ) : (
              // The shipping Today's heading: the date on the left, the week on the right, both Overline.
              <XStack
                items="center"
                justify="space-between"
                gap="$3"
                accessible
                accessibilityRole="header"
                accessibilityLabel={`${model.dateLabel}${model.week ? `, week ${model.week}` : ''}`}
                testID={`${testID}-date-row`}
              >
                <Overline>{model.dateLabel}</Overline>
                {model.week ? <Overline numeric>{`Week ${model.week}`}</Overline> : null}
              </XStack>
            )}
          </Rise>

          <YStack
            pt={settings.headline <= 40 && settings.hero !== 'numeral' ? '$6' : '$8'}
            gap="$3"
            onLayout={(e: LayoutChangeEvent) => setHeroBox({ y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height })}
          >
            <Rise delay={STAGGER_MS} cue={model.state}>
              <Overline
                self="flex-start"
                color={live && paint.accent ? 'marker' : 'words'}
                opacity={live && paint.accent ? 1 : undefined}
                {...(paint.halo ? { bg: paint.halo } : null)}
              >
                {kicker(model)}
              </Overline>
            </Rise>
            <Rise delay={STAGGER_MS * 2} distance={16} cue={model.state}>
              <Hero model={model} settings={settings} paint={paint} />
            </Rise>
            {showClock ? (
              <Rise delay={STAGGER_MS * 3} cue={model.state}>
                <LiveClock model={model} settings={settings} paint={paint} />
              </Rise>
            ) : null}
            {live && model.live?.nextName ? (
              <Rise delay={STAGGER_MS * 4} cue={model.state}>
                <YStack gap="$0.5" self="flex-start" {...(paint.halo ? { bg: paint.halo, px: '$1' } : null)}>
                  <Overline>Back in with</Overline>
                  <SectionTitle accessibilityRole="text">{model.live.nextName}</SectionTitle>
                </YStack>
              </Rise>
            ) : null}
            {model.state === 'locked' ? (
              <Body maxW={340} self="flex-start" {...(paint.halo ? { bg: paint.halo } : null)}>
                {model.locked?.text ?? 'This session opens after your check-in.'}
              </Body>
            ) : null}
          </YStack>
        </YStack>
      </YStack>

      <YStack px="$4" pb="$5" gap="$5">
        {model.checkIn ? (
          <YStack>
            <Body fontWeight="600">{`Your ${model.checkIn.phase} block is over`}</Body>
            <TextAction label="Check in" onPress={actions.onOpenCheckIn} testID={`${testID}-check-in`} />
          </YStack>
        ) : null}
        {/* A rest day's job is what's next: its schedule rows are the actions, so the
            single "Preview Friday's workout" link would only repeat them. */}
        {model.state === 'rest' && showSchedule ? null : (
          <Rise delay={STAGGER_MS * 5} cue={model.state}>
            <LabActions model={model} sport={sport} scheme={scheme} starting={starting} actions={actions} testID={testID} />
          </Rise>
        )}
        {model.state === 'setup' ? null : showSchedule ? (
          <Schedule model={model} size={Math.min(40, settings.headline)} onOpen={actions.onOpenUpNext} />
        ) : settings.below === 'upNext' ? (
          <UpNextLine model={model} onOpen={actions.onOpenUpNext} />
        ) : null}
      </YStack>
    </LabScreen>
  )
}

export function PosterToday(props: PosterTodayProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <PosterInner {...props} />
    </SystemThemeProvider>
  )
}
