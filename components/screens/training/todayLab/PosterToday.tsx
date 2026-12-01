/**
 * Direction A — Game-day poster. Type is the hero.
 *
 * The top of the screen is the sport's board, edge to edge, and on it the
 * day's one fact set huge in the headline face. The week is an instrument
 * (a ruler of the seven days) in place of a date label. The ground's light
 * follows the state: full board on a workout day, the pen washed in while a
 * session is under way, dimmed once it's done, and the plain instrument
 * ground with only the court's ghost on a rest day.
 */
import React from 'react'
import { Pressable } from 'react-native'
import Animated from 'react-native-reanimated'
import { XStack, YStack, type ColorTokens } from 'tamagui'
import { ROW_PRESS } from '../TrainingParts'
import { posterFontSize, type TodayLabModel, type TodayLabState } from '../../../../lib/todayLab'
import {
  Body,
  Overline,
  SectionTitle,
  Supporting,
  SystemThemeProvider,
  TextAction,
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

/** The ground's light per state: how much board, how much pen, how much court. */
const LIGHT: Record<TodayLabState, { board: number; wash: number; lines: number }> = {
  // Game day: the sport's colour comes up through the board.
  ready: { board: 1, wash: 0.6, lines: 0.5 },
  // Under way: the pen is in, the light is at its warmest.
  live: { board: 1, wash: 0.85, lines: 0.5 },
  // Done: the colour goes out; the court stays, quiet.
  done: { board: 1, wash: 0, lines: 0.4 },
  // Rest: the plain instrument ground with only the court's ghost.
  rest: { board: 0, wash: 0, lines: 0.22 },
  locked: { board: 1, wash: 0.12, lines: 0.3 },
  setup: { board: 1, wash: 0.3, lines: 0.45 },
}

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

function Stat({ value, unit, color }: { value: string; unit: string; color: ColorTokens }) {
  return (
    <YStack accessible accessibilityLabel={`${value} ${unit}`}>
      <Headline size={56} color={color} tabular uppercase={false}>
        {value}
      </Headline>
      <Overline>{unit}</Overline>
    </YStack>
  )
}

function Hero({ model, words }: { model: TodayLabModel; words: ColorTokens }) {
  const width = useContentWidth()
  const name = model.workout?.name ?? ''
  switch (model.state) {
    case 'rest':
      return (
        <Headline size={132} color={words} accessibilityRole="header" accessibilityLabel="Rest day" lineHeight={116}>
          {'Rest\nday'}
        </Headline>
      )
    case 'done':
      return (
        <YStack gap="$2">
          <Headline size={132} color={words} accessibilityRole="header" lineHeight={116}>
            Done
          </Headline>
          <SectionTitle accessibilityRole="text">{name}</SectionTitle>
        </YStack>
      )
    case 'setup':
      return (
        <Headline size={posterFontSize('Your plan starts here', width)} color={words} accessibilityRole="header">
          Your plan starts here
        </Headline>
      )
    default: {
      const size = posterFontSize(name, width, model.state === 'live' ? 76 : 96)
      return (
        <Headline size={size} color={words} accessibilityRole="header" testID="poster-name">
          {name}
        </Headline>
      )
    }
  }
}

function Sub({ model, words }: { model: TodayLabModel; words: ColorTokens }) {
  const w = model.workout
  switch (model.state) {
    case 'ready':
      return w ? (
        <XStack gap="$6">
          <Stat value={String(w.exerciseCount)} unit={exercisesWord(w.exerciseCount)} color={words} />
          {w.minutes ? <Stat value={String(w.minutes)} unit="min" color={words} /> : null}
        </XStack>
      ) : null
    case 'live':
      return (
        <YStack gap="$3">
          <XStack gap="$6">
            <Stat value={`${model.live?.doneCount ?? 0}/${model.live?.total ?? 0}`} unit="done" color={words} />
            <Stat value={String(model.live?.elapsedMinutes ?? 0)} unit="min in" color={words} />
          </XStack>
          {model.live?.nextName ? (
            <YStack gap="$0.5">
              <Overline>Back in with</Overline>
              <SectionTitle accessibilityRole="text">{model.live.nextName}</SectionTitle>
            </YStack>
          ) : null}
        </YStack>
      )
    case 'done': {
      const minutes = model.final?.durationSeconds ? Math.round(model.final.durationSeconds / 60) : null
      return (
        <XStack gap="$6">
          <Stat value={String(model.final?.exerciseCount ?? 0)} unit={exercisesWord(model.final?.exerciseCount ?? 0)} color={words} />
          {minutes ? <Stat value={String(minutes)} unit="min" color={words} /> : null}
        </XStack>
      )
    }
    case 'rest':
      return <Body maxW={320}>Recover today. Eat well, sleep, and come back ready.</Body>
    case 'locked':
      return <Body maxW={340}>{model.locked?.text ?? 'This session opens after your check-in.'}</Body>
    case 'setup':
      return <Body maxW={320}>Answer a few questions and your first session shows up here.</Body>
  }
}

/** Rest day: the next sessions, set large, as the poster's second half. */
function Schedule({ model, onOpen }: { model: TodayLabModel; onOpen?: (id?: string) => void }) {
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
              <Headline size={40} color={roles.words}>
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

function PosterInner({ model, sport, scheme, starting, actions = {}, testID = 'today-poster' }: TodayDirectionProps) {
  const roles = useSystemRoles({ sport, scheme })
  const top = useTopPad()
  const light = LIGHT[model.state]
  const board = useEasedOpacity(light.board)
  const wash = useEasedOpacity(light.wash)
  const lines = useEasedOpacity(light.lines)
  const next = model.upcoming[0]

  return (
    <LabScreen sport={sport} scheme={scheme} ground={roles.instrumentBackground} onSelectTab={actions.onSelectTab} testID={testID}>
      {/* The poster: the board, edge to edge, with the day's one fact on it. */}
      <YStack position="relative" overflow="hidden" pb="$8" style={NO_SELECT}>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: String(roles.boardSurface) }, board]} />
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, wash]}>
          {/* The sport's colour, strongest at the top, falling off toward the action. */}
          <VerticalFade color={roles.marker} from={0.62} to={0.18} />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, lines]}>
          <BoardField sport={sport} scheme={scheme} />
        </Animated.View>
        <FadeTo to={roles.instrumentBackground} height={180} />

        <YStack pt={top} px="$4" gap="$4">
          <Rise>
            <XStack items="flex-end" justify="space-between" gap="$3">
              <WeekRuler days={model.weekDays} sport={sport} scheme={scheme} testID={`${testID}-week-ruler`} />
              <YStack items="flex-end" accessible accessibilityRole="header" accessibilityLabel={`${model.dateLabel}${model.week ? `, week ${model.week}` : ''}`}>
                <Overline numeric>{model.week ? `Week ${model.week}` : model.weekday}</Overline>
                <Headline size={28} color={roles.words} tabular>
                  {`${model.month} ${model.day}`}
                </Headline>
              </YStack>
            </XStack>
          </Rise>

          <YStack pt="$8" gap="$3">
            <Rise delay={STAGGER_MS} cue={model.state}>
              <Overline>{kicker(model)}</Overline>
            </Rise>
            <Rise delay={STAGGER_MS * 2} distance={16} cue={model.state}>
              <Hero model={model} words={roles.words} />
            </Rise>
            <Rise delay={STAGGER_MS * 4} cue={model.state}>
              <Sub model={model} words={roles.words} />
            </Rise>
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
        <Rise delay={STAGGER_MS * 5} cue={model.state}>
          <LabActions model={model} sport={sport} scheme={scheme} starting={starting} actions={actions} testID={testID} />
        </Rise>
        {model.state === 'rest' ? (
          <Schedule model={model} onOpen={actions.onOpenUpNext} />
        ) : next && model.state !== 'setup' ? (
          <Pressable
            onPress={() => actions.onOpenUpNext?.(next.templateId)}
            accessibilityRole="button"
            accessibilityLabel={`Up next: ${next.dayName} ${next.date}, ${next.name}`}
            style={ROW_PRESS}
          >
            <XStack minH={44} items="center" gap="$3" pointerEvents="none">
              <Overline>Up next</Overline>
              <Body numeric flex={1}>
                {`${next.dayShort.charAt(0)}${next.dayShort.slice(1).toLowerCase()} ${next.date} · ${next.name}`}
              </Body>
            </XStack>
          </Pressable>
        ) : null}
      </YStack>
    </LabScreen>
  )
}

export function PosterToday(props: TodayDirectionProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <PosterInner {...props} />
    </SystemThemeProvider>
  )
}
