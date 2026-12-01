/**
 * Direction B — Scoreboard. Today as a live broadcast graphic that follows
 * the game: PRE-GAME before the session, LIVE while it's under way (the
 * active-time clock and which exercise you're on), FINAL once it's logged,
 * OFF DAY on a rest day. Big tabular digits over their own unlit segments,
 * the way a real board shows its "88"s.
 */
import React from 'react'
import { Pressable } from 'react-native'
import { Text, XStack, YStack, type ColorTokens } from 'tamagui'
import { ROW_PRESS } from '../TrainingParts'
import { formatWorkoutClock, useSessionClock } from '../../../../hooks/useSessionClock'
import { pregameWord, type TodayLabModel, type TodayLabState } from '../../../../lib/todayLab'
import { RADIUS_ROLES } from '../../../../lib/spaceScale'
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
  Headline,
  LabActions,
  LabScreen,
  NO_SELECT,
  Rise,
  STAGGER_MS,
  exercisesWord,
  useContentWidth,
  useTopPad,
  wordsAt,
  type TodayDirectionProps,
} from './parts'

/** Each readout cell's inner width: half the content (less the hairline), less 16pt each side. */
function cellWidth(contentWidth: number): number {
  return Math.floor((contentWidth - 1) / 2) - 32
}
const TABULAR = { fontVariant: ['tabular-nums' as const] }

const STATUS: Record<TodayLabState, string> = {
  ready: 'Pre-game',
  live: 'Live',
  done: 'Final',
  rest: 'Off day',
  locked: 'Not open yet',
  setup: 'No schedule',
}

/** Each character's cell, as a share of the size: digits share one width, so the board never jitters. */
function cellShare(ch: string): number {
  if (/\d/.test(ch)) return 0.5
  if (ch === ':') return 0.22
  return 0.34
}

/** The readout's size: as large as the cell allows for these characters. */
export function readoutSize(text: string, width: number): number {
  const shares = [...text].reduce((sum, ch) => sum + cellShare(ch), 0)
  return Math.min(96, Math.floor(width / Math.max(1, shares)))
}

/** Digits over their unlit "8" segments, like a stadium board. One fixed cell per character. */
export function Readout({
  value,
  label,
  color,
  cue,
  size,
}: {
  value: string
  label: string
  color: ColorTokens
  cue: string
  size: number
}) {
  const line = Math.round(size * 0.95)
  return (
    <XStack accessible accessibilityRole="text" accessibilityLabel={label}>
      {[...value].map((ch, i) => (
        <YStack key={i} width={Math.round(size * cellShare(ch))} items="center" aria-hidden>
          {/\d/.test(ch) ? (
            <Text position="absolute" t={0} fontFamily="$display" fontWeight="800" fontSize={size} lineHeight={line} color={color} opacity={0.07} style={TABULAR}>
              8
            </Text>
          ) : null}
          <Rise cue={`${cue}-${i}-${ch}`} distance={14} duration={280} delay={i * 30}>
            <Text fontFamily="$display" fontWeight="800" fontSize={size} lineHeight={line} color={color} style={TABULAR}>
              {ch}
            </Text>
          </Rise>
        </YStack>
      ))}
    </XStack>
  )
}

/** The live clock: ticks once a second while the session runs, stands still while paused. */
export function LiveClockReadout({ model, color, size }: { model: TodayLabModel; color: ColorTokens; size: number }) {
  const clock = model.live?.clock
  const ticking = useSessionClock({
    startedAt: clock?.startedAt,
    pausedAt: clock?.pausedAt,
    pausedSeconds: clock?.pausedSeconds,
  })
  const seconds = clock ? ticking : (model.live?.elapsedMinutes ?? 0) * 60
  const text = formatWorkoutClock(seconds)
  const minutes = Math.floor(seconds / 60)
  return <Readout value={text} label={`Workout time ${minutes} minutes`} color={color} cue="clock" size={size} />
}

function Cell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <YStack flex={1} px="$4" pt="$3" pb="$4" gap="$1">
      <Overline>{title}</Overline>
      {children}
    </YStack>
  )
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

type CellSpec = { title: string; value: string; label: string; clock?: boolean }

/** The two readouts for a state. */
function cellSpecs(model: TodayLabModel): CellSpec[] {
  const w = model.workout
  const s = model.state
  const next = model.upcoming[0]
  if ((s === 'ready' || s === 'locked') && w) {
    return [
      { title: 'Exercises', value: pad2(w.exerciseCount), label: `${w.exerciseCount} ${exercisesWord(w.exerciseCount)}` },
      ...(w.minutes ? [{ title: 'Minutes', value: pad2(w.minutes), label: `About ${w.minutes} minutes` }] : []),
    ]
  }
  if (s === 'live' && model.live) {
    const on = Math.min(model.live.total, model.live.doneCount + 1)
    const elapsed = formatWorkoutClock(model.live.elapsedMinutes * 60)
    return [
      { title: 'Clock', value: elapsed, label: 'Workout time', clock: true },
      { title: 'Exercise', value: `${on}/${model.live.total}`, label: `Exercise ${on} of ${model.live.total}` },
    ]
  }
  if (s === 'done' && model.final) {
    const secs = model.final.durationSeconds
    const n = model.final.exerciseCount
    return [
      ...(secs ? [{ title: 'Time', value: formatWorkoutClock(secs), label: `Workout time ${Math.round(secs / 60)} minutes` }] : []),
      { title: 'Exercises', value: `${n}/${n}`, label: `All ${n} ${exercisesWord(n)} done` },
    ]
  }
  if (s === 'rest' && next) {
    return [
      { title: `Next · ${next.dayShort}`, value: pad2(next.date), label: `Next session ${next.dayName} the ${next.date}` },
      ...(next.exerciseCount
        ? [{ title: 'Exercises', value: pad2(next.exerciseCount), label: `${next.exerciseCount} ${exercisesWord(next.exerciseCount)}` }]
        : []),
    ]
  }
  return []
}

function Cells({ model, words }: { model: TodayLabModel; words: ColorTokens }) {
  const width = cellWidth(useContentWidth())
  const specs = cellSpecs(model)
  if (specs.length === 0) return null
  // One size for both readouts, set by the widest: they sit on one baseline.
  // A clock is sized for its widest form ("88:88").
  const size = Math.min(...specs.map((c) => readoutSize(c.clock ? '88:88' : c.value, width)))
  return (
    <XStack>
      {specs.map((c, i) => (
        <React.Fragment key={c.title}>
          {i > 0 ? <YStack width={1} bg={wordsAt({ words }, DIVIDER_OPACITY)} /> : null}
          <Cell title={c.title}>
            {c.clock ? (
              <LiveClockReadout model={model} color={words} size={size} />
            ) : (
              <Readout value={c.value} label={c.label} color={words} cue={model.state} size={size} />
            )}
          </Cell>
        </React.Fragment>
      ))}
    </XStack>
  )
}

/** The lower third: one key and one line. */
function ticker(model: TodayLabModel, sport: string): { key: string; text: string } | null {
  const next = model.upcoming[0]
  const nextLine = next ? `${next.dayShort.charAt(0)}${next.dayShort.slice(1).toLowerCase()} ${next.date} · ${next.name}` : null
  switch (model.state) {
    case 'ready': {
      const first = model.stops[0]?.name
      if (!first) return nextLine ? { key: 'Up next', text: nextLine } : null
      const word = pregameWord(sport)
      return word === 'Pre-game' ? { key: 'First up', text: first } : { key: word, text: `${first} first` }
    }
    case 'live':
      return model.live?.nextName ? { key: 'Now', text: model.live.nextName } : null
    case 'done':
      return nextLine ? { key: 'Next', text: nextLine } : null
    case 'rest':
      return next ? { key: 'Next', text: next.name } : { key: 'Today', text: 'Recover. Nothing scheduled.' }
    case 'locked':
      return { key: 'Why', text: model.locked?.text ?? 'This session opens after your check-in.' }
    case 'setup':
      return { key: 'Start', text: 'Answer a few questions and your first session shows up here.' }
  }
}

function title(model: TodayLabModel): string {
  if (model.state === 'rest') return 'Rest day'
  if (model.state === 'setup') return 'Your season starts here'
  return model.workout?.name ?? ''
}

function ScoreboardInner({ model, sport, scheme, starting, actions = {}, testID = 'today-scoreboard' }: TodayDirectionProps) {
  const roles = useSystemRoles({ sport, scheme })
  const top = useTopPad()
  const hairline = wordsAt(roles, DIVIDER_OPACITY)
  const live = model.state === 'live'
  const paused = live && (model.live?.clock ? model.live.clock.pausedAt !== undefined : true)
  const tick = ticker(model, sport)
  const status = live && paused ? 'Live · paused' : STATUS[model.state]

  return (
    <LabScreen sport={sport} scheme={scheme} ground={roles.instrumentBackground} onSelectTab={actions.onSelectTab} testID={testID}>
      <YStack pt={top} px="$4" pb="$5" gap="$5">
        <XStack items="center" justify="space-between" accessible accessibilityRole="header" accessibilityLabel={`${model.dateLabel}${model.week ? `, week ${model.week}` : ''}`}>
          <Overline>{model.dateLabel}</Overline>
          {model.week ? <Overline numeric>{`Week ${model.week}`}</Overline> : null}
        </XStack>

        {/* The board. Its face is the sport's board colour; one hairline frame. */}
        <Rise distance={12}>
          <YStack
            testID={`${testID}-board`}
            bg={roles.boardSurface}
            rounded={RADIUS_ROLES.sheet}
            borderWidth={1}
            borderColor={hairline}
            overflow="hidden"
            style={NO_SELECT}
          >
            <XStack px="$4" py="$2.5" items="center" justify="space-between" borderBottomWidth={1} borderColor={hairline}>
              <XStack
                items="center"
                gap="$2"
                px="$2"
                py="$1"
                rounded="$2"
                bg={live ? roles.marker : 'transparent'}
                borderWidth={live ? 0 : 1}
                borderColor={hairline}
                accessible
                accessibilityRole="text"
                accessibilityLabel={status}
              >
                {live ? <YStack width={6} height={6} rounded={3} bg={roles.buttonLabel} aria-hidden /> : null}
                <Overline color={live ? 'buttonLabel' : 'words'} opacity={1} testID={`${testID}-status`}>
                  {status}
                </Overline>
              </XStack>
              <Overline numeric>{model.phase ? model.phase : ''}</Overline>
            </XStack>

            <YStack px="$4" pt="$4" pb="$1">
              <Rise cue={model.state} delay={STAGGER_MS}>
                <Headline size={34} color={roles.words} weight="700" accessibilityRole="header" testID={`${testID}-title`}>
                  {title(model)}
                </Headline>
              </Rise>
            </YStack>

            <Cells model={model} words={roles.words} />

            {tick ? (
              <XStack px="$4" py="$3" gap="$3" items="baseline" borderTopWidth={1} borderColor={hairline}>
                <Overline color="marker" opacity={1} minW={56}>
                  {tick.key}
                </Overline>
                <Body flex={1} fontWeight="600" testID={`${testID}-ticker`}>
                  {tick.text}
                </Body>
              </XStack>
            ) : null}
          </YStack>
        </Rise>

        {model.checkIn ? (
          <YStack>
            <Body fontWeight="600">{`Your ${model.checkIn.phase} block is over`}</Body>
            <TextAction label="Check in" onPress={actions.onOpenCheckIn} testID={`${testID}-check-in`} />
          </YStack>
        ) : null}

        <Rise delay={STAGGER_MS * 4} cue={model.state}>
          <LabActions model={model} sport={sport} scheme={scheme} starting={starting} actions={actions} testID={testID} />
        </Rise>

        {model.upcoming.length > 0 && model.state !== 'setup' ? (
          <YStack gap="$2" testID={`${testID}-schedule`}>
            <Overline>Schedule</Overline>
            {model.upcoming.map((u) => (
              <Pressable
                key={`${u.dayShort}-${u.date}`}
                onPress={() => actions.onOpenUpNext?.(u.templateId)}
                accessibilityRole="button"
                accessibilityLabel={`${u.dayName} ${u.date}: ${u.name}${u.meta ? `, ${u.meta}` : ''}`}
                style={ROW_PRESS}
              >
                <XStack minH={52} items="center" gap="$4" borderTopWidth={1} borderColor={hairline} pointerEvents="none">
                  <XStack width={72} items="baseline" gap="$1.5">
                    <Overline>{u.dayShort}</Overline>
                    <Headline size={28} color={roles.words} tabular>
                      {String(u.date)}
                    </Headline>
                  </XStack>
                  <YStack flex={1}>
                    <Body fontWeight="600">{u.name}</Body>
                    {u.meta ? <Supporting numeric>{u.meta}</Supporting> : null}
                  </YStack>
                </XStack>
              </Pressable>
            ))}
          </YStack>
        ) : null}
      </YStack>
    </LabScreen>
  )
}

export function ScoreboardToday(props: TodayDirectionProps) {
  return (
    <SystemThemeProvider sport={props.sport} scheme={props.scheme}>
      <ScoreboardInner {...props} />
    </SystemThemeProvider>
  )
}
