/**
 * Today lab (design exploration, dev only): one view-model that all three
 * Today directions read, so each direction is judged on the same data.
 *
 * It is built from the shapes the shipping Today already uses (TodayData,
 * TodayPausedData, the program calendar), plus three things the shipping card
 * doesn't carry: the session's lift names, the next two sessions, and the week
 * around today. Every count comes from data. Season length is undecided, so
 * nothing here counts weeks down.
 */
import { formatWorkoutClock } from '../hooks/useSessionClock'
import { activeSeconds } from './sessionTiming'
import type { SportSlug } from './sportTokens'
import {
  isoDate,
  sessionMeta,
  type CalendarDataInput,
  type TodayData,
  type TodayPausedData,
  type UpNextData,
} from './trainingScreens'
import type { PhaseName } from './todayScorebug'

/** The four states every direction answers, plus the two sketched ones. */
export type TodayLabState = 'ready' | 'live' | 'done' | 'rest' | 'locked' | 'setup'

export const TODAY_LAB_STATES: readonly TodayLabState[] = [
  'ready',
  'live',
  'done',
  'rest',
  'locked',
  'setup',
]

export type TodayLabStopStatus = 'done' | 'next' | 'later'

/** One exercise of today's session: a stop on the play, a line on the board. */
export interface TodayLabStop {
  readonly id: string
  readonly name: string
  readonly status: TodayLabStopStatus
}

/** One day of the week around today. */
export interface TodayLabDay {
  /** "M", "T", "W" … the week runs Monday to Sunday. */
  readonly letter: string
  readonly date: number
  readonly isToday: boolean
  /** A session is planned that day. */
  readonly training: boolean
  /** Every session planned that day is done. */
  readonly done: boolean
}

/** A session after today, for the rest day and the Up next line. */
export interface TodayLabUpcoming {
  /** "Friday" */
  readonly dayName: string
  /** "FRI" */
  readonly dayShort: string
  readonly date: number
  readonly name: string
  readonly exerciseCount: number | null
  readonly minutes: number | null
  /** "40 min · 5 exercises" */
  readonly meta: string
  readonly templateId?: string
}

/** The session clock, for the live state. */
export interface TodayLabClock {
  readonly startedAt: number
  readonly pausedAt?: number
  readonly pausedSeconds?: number
}

export interface TodayLabModel {
  readonly state: TodayLabState
  /** "Wednesday, Nov 25" */
  readonly dateLabel: string
  /** "Wednesday" */
  readonly weekday: string
  /** "Nov" */
  readonly month: string
  /** 25 */
  readonly day: number
  /** The plan week, or null with no program. */
  readonly week: number | null
  readonly phase: PhaseName | null
  /** Today's session. Null on a rest day and with no program. */
  readonly workout: {
    readonly name: string
    readonly minutes: number | null
    readonly exerciseCount: number
  } | null
  /** The session's exercises in order. Empty when the names aren't known yet. */
  readonly stops: readonly TodayLabStop[]
  /** Live (paused or under way): how far along. */
  readonly live: {
    readonly doneCount: number
    readonly total: number
    readonly elapsedMinutes: number
    readonly clock: TodayLabClock | null
    /** The exercise the athlete comes back to. */
    readonly nextName: string | null
  } | null
  /** Done today: what was done. */
  readonly final: {
    readonly exerciseCount: number
    /** Whole seconds the finished session took, when the server saved it. */
    readonly durationSeconds: number | null
  } | null
  /** The next sessions after today, at most two. */
  readonly upcoming: readonly TodayLabUpcoming[]
  /** Monday to Sunday around today. Empty when the calendar isn't loaded. */
  readonly weekDays: readonly TodayLabDay[]
  /** Today's workout is in a phase that isn't open yet. */
  readonly locked: { readonly text: string; readonly actionLabel?: string } | null
  /** A finished phase waiting on the check-in. */
  readonly checkIn: { readonly phase: PhaseName } | null
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

/** Monday of the week that holds `date` (a training week reads Monday to Sunday). */
export function mondayOf(date: Date): Date {
  const back = (date.getDay() + 6) % 7
  return addDays(date, -back)
}

/** The week around today from the program calendar: planned and done days. */
export function weekDaysFrom(
  calendar: CalendarDataInput | null | undefined,
  now: Date
): TodayLabDay[] {
  if (!calendar) return []
  const monday = mondayOf(now)
  const todayISO = isoDate(now)
  return Array.from({ length: 7 }, (_, offset) => {
    const date = addDays(monday, offset)
    const iso = isoDate(date)
    const workouts = calendar[iso]?.workouts ?? []
    return {
      letter: DAY_LETTERS[date.getDay()],
      date: date.getDate(),
      isToday: iso === todayISO,
      training: workouts.length > 0,
      done: workouts.length > 0 && workouts.every((w) => w.isCompleted),
    }
  })
}

/**
 * The next `count` sessions after today that aren't done, aren't locked and
 * aren't today's workout, from the program calendar.
 */
export function upcomingFrom(
  calendar: CalendarDataInput | null | undefined,
  now: Date,
  excludeTemplateId?: string,
  count = 2
): TodayLabUpcoming[] {
  if (!calendar) return []
  const todayISO = isoDate(now)
  const out: TodayLabUpcoming[] = []
  for (const iso of Object.keys(calendar).filter((d) => d > todayISO).sort()) {
    const workout = calendar[iso].workouts.find(
      (w) => !w.isCompleted && !w.isLocked && w.templateId !== excludeTemplateId
    )
    if (!workout) continue
    const [y, m, d] = iso.split('-').map(Number)
    const date = new Date(y, m - 1, d)
    const minutes = workout.estimatedDurationMinutes > 0 ? workout.estimatedDurationMinutes : null
    out.push({
      dayName: WEEKDAYS[date.getDay()],
      dayShort: WEEKDAYS[date.getDay()].slice(0, 3).toUpperCase(),
      date: date.getDate(),
      name: workout.name,
      exerciseCount: workout.exerciseCount > 0 ? workout.exerciseCount : null,
      minutes,
      meta: sessionMeta({ minutes, exerciseCount: workout.exerciseCount }),
      templateId: workout.templateId,
    })
    if (out.length >= count) break
  }
  return out
}

/** The shipping Up next row as a one-item upcoming list (when there's no calendar). */
export function upcomingFromUpNext(upNext: UpNextData | null | undefined): TodayLabUpcoming[] {
  if (!upNext) return []
  const count = /(\d+) exercise/.exec(upNext.meta)
  const minutes = /(\d+) min/.exec(upNext.meta)
  return [
    {
      dayName: upNext.dayName,
      dayShort: upNext.dayShort,
      date: upNext.date,
      name: upNext.name,
      exerciseCount: count ? Number(count[1]) : null,
      minutes: minutes ? Number(minutes[1]) : null,
      meta: upNext.meta,
      templateId: upNext.templateId,
    },
  ]
}

/** Lift names in order: the first not done is next once any is done or the session is live. */
export function stopsFrom(names: readonly string[], doneCount: number, live: boolean): TodayLabStop[] {
  return names.map((name, index) => ({
    id: `stop-${index}`,
    name,
    status: index < doneCount ? 'done' : index === doneCount && live ? 'next' : 'later',
  }))
}

export interface TodayLabInput {
  now: Date
  /** The shipping Today data (no paused session). */
  today?: TodayData | null
  /** The shipping Today paused data. Wins over `today`. */
  paused?: TodayPausedData | null
  /** Main lift names of today's workout, in order (ready, done). */
  liftNames?: readonly string[]
  clock?: TodayLabClock | null
  locked?: { text: string; actionLabel?: string } | null
  upcoming?: readonly TodayLabUpcoming[]
  weekDays?: readonly TodayLabDay[]
  /** Seconds the finished session took. */
  finalSeconds?: number | null
}

function dateParts(now: Date) {
  return { weekday: WEEKDAYS[now.getDay()], month: MONTHS[now.getMonth()], day: now.getDate() }
}

/** The lab's one model from the shipping Today data. */
export function todayLabFrom(input: TodayLabInput): TodayLabModel {
  const { now, paused, today } = input
  const base = {
    ...dateParts(now),
    upcoming: input.upcoming ?? upcomingFromUpNext(today?.upNext),
    weekDays: input.weekDays ?? [],
    checkIn: today?.checkIn ?? null,
  }

  if (paused) {
    const stops: TodayLabStop[] = paused.lifts.map((lift) => ({
      id: lift.id,
      name: lift.name,
      status: lift.status,
    }))
    return {
      ...base,
      state: 'live',
      dateLabel: paused.dateLabel,
      week: paused.scorebug?.week ?? null,
      phase: paused.scorebug?.phase ?? null,
      workout: { name: paused.workoutName, minutes: null, exerciseCount: paused.total },
      stops,
      live: {
        doneCount: paused.doneCount,
        total: paused.total,
        elapsedMinutes: paused.elapsedMinutes,
        clock: input.clock ?? null,
        nextName: paused.lifts.find((l) => l.status === 'next')?.name ?? null,
      },
      final: null,
      locked: null,
      checkIn: null,
    }
  }

  const data: TodayData = today ?? {
    dateLabel: `${base.weekday}, ${base.month} ${base.day}`,
    scorebug: null,
    workout: null,
    upNext: null,
  }
  const workout = data.workout
  const state: TodayLabState = !data.scorebug
    ? 'setup'
    : !workout
      ? 'rest'
      : workout.done
        ? 'done'
        : input.locked
          ? 'locked'
          : 'ready'
  const names = input.liftNames ?? []
  return {
    ...base,
    state,
    dateLabel: data.dateLabel,
    week: data.scorebug?.week ?? null,
    phase: data.scorebug?.phase ?? null,
    workout: workout
      ? { name: workout.name, minutes: workout.minutes, exerciseCount: workout.exerciseCount }
      : null,
    stops: stopsFrom(names, state === 'done' ? names.length : 0, false),
    live: null,
    final:
      state === 'done' && workout
        ? { exerciseCount: workout.exerciseCount, durationSeconds: input.finalSeconds ?? null }
        : null,
    locked: state === 'locked' ? (input.locked ?? null) : null,
  }
}

/** Seconds on the live clock right now (stands still while paused). */
export function liveSeconds(clock: TodayLabClock | null | undefined, nowMs: number): number | null {
  if (!clock) return null
  return activeSeconds(clock, nowMs)
}

/** "18:42", or the elapsed minutes as "18:00" when the clock isn't known. */
export function liveClockText(model: TodayLabModel, nowMs: number): string {
  const seconds = liveSeconds(model.live?.clock, nowMs)
  return formatWorkoutClock(seconds ?? (model.live?.elapsedMinutes ?? 0) * 60)
}

// ─────────────────────────────────────────────────────────────────────────────
// DIRECTION HELPERS (pure, so they're tested here)
// ─────────────────────────────────────────────────────────────────────────────

/** Barlow Condensed ExtraBold, uppercase: average advance as a share of the size. */
const POSTER_ADVANCE = 0.5

/**
 * The poster headline's size: as big as the longest word allows across
 * `width`, between `min` and `max` points. A long name gets a smaller face,
 * never a broken word.
 */
export function posterFontSize(text: string, width: number, max = 96, min = 44): number {
  const words = text.split(/\s+/).filter(Boolean)
  const longest = Math.max(1, ...words.map((w) => w.length))
  const fit = Math.floor(width / (longest * POSTER_ADVANCE))
  // A name of many words also steps down, so it stays within three lines.
  const lines = Math.ceil(text.length / Math.max(1, Math.floor(width / (fit * POSTER_ADVANCE))))
  const stepped = lines > 3 ? Math.floor(fit * (3 / lines)) : fit
  // Never above the size the longest word fits at: a word never breaks.
  return Math.min(fit, Math.max(min, Math.min(max, stepped)))
}

/** The sport's own word for the start of a game, where it reads naturally. */
export function pregameWord(sport: SportSlug | string): string {
  switch (sport) {
    case 'basketball':
      return 'Tip-off'
    case 'soccer':
    case 'football':
    case 'rugby':
      return 'Kickoff'
    case 'ice-hockey':
    case 'field-hockey':
    case 'lacrosse':
      return 'Face-off'
    case 'track-sprints-jumps':
    case 'track-distance':
    case 'cross-country':
    case 'swimming':
      return 'On your marks'
    case 'baseball':
    case 'softball':
      return 'First pitch'
    default:
      return 'Pre-game'
  }
}

export type Pt = { x: number; y: number }

/**
 * Stops of a coach's play down a board `width` × `height`: the route snakes
 * from side to side, top to bottom, inside `pad`. One stop per exercise.
 */
export function playStops(count: number, width: number, height: number, pad = 36): Pt[] {
  const n = Math.max(1, count)
  const left = pad + 8
  const right = width - pad - 8
  const top = pad
  const bottom = height - pad
  if (n === 1) return [{ x: width / 2, y: (top + bottom) / 2 }]
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1)
    // Three lanes, so a long session zigzags instead of ping-ponging edge to edge.
    const lane = [0.18, 0.82, 0.5, 0.18, 0.82][i % 5]
    return { x: left + (right - left) * (i === n - 1 ? 0.5 : lane), y: top + (bottom - top) * t }
  })
}

/** A smooth route through the stops (quadratic curves through the midpoints). */
export function playPath(points: readonly Pt[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  const r = (v: number) => Math.round(v * 10) / 10
  let d = `M ${r(points[0].x)} ${r(points[0].y)}`
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    // The pen swings wide of the straight line, as a coach draws a cut.
    const cx = a.x + (b.x - a.x) * 0.15
    const cy = b.y
    d += ` Q ${r(cx)} ${r(cy)} ${r(b.x)} ${r(b.y)}`
  }
  return d
}

/** Length of the route, sampled: the draw-on dash and where each stop falls along it. */
export function playLengths(points: readonly Pt[]): { total: number; at: number[] } {
  const at: number[] = [0]
  let total = 0
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]
    const b = points[i]
    const cx = a.x + (b.x - a.x) * 0.15
    const cy = b.y
    let prev = a
    for (let s = 1; s <= 16; s++) {
      const t = s / 16
      const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * cx + t * t * b.x
      const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * cy + t * t * b.y
      total += Math.hypot(x - prev.x, y - prev.y)
      prev = { x, y }
    }
    at.push(total)
  }
  return { total, at }
}

/**
 * The stop the pen has reached: the last one when done, the next one live
 * (where the athlete comes back in), none (-1) before the start.
 */
export function reachedStop(model: Pick<TodayLabModel, 'state' | 'live'>, stopCount: number): number {
  if (stopCount <= 0) return -1
  if (model.state === 'done') return stopCount - 1
  if (model.state !== 'live' || !model.live) return -1
  return Math.min(stopCount - 1, model.live.doneCount)
}

/** The share of the route drawn in the pen, from the sampled stop positions. */
export function playDrawnShare(lengths: { total: number; at: readonly number[] }, reached: number): number {
  if (reached < 0 || lengths.total <= 0) return 0
  return Math.min(1, (lengths.at[reached] ?? lengths.total) / lengths.total)
}

// ─────────────────────────────────────────────────────────────────────────────
// POSTER TUNING (the lab's Tune panel). One typed object, so the settings the
// owner lands on can ship by deleting the panel and keeping the values.
// ─────────────────────────────────────────────────────────────────────────────

/** The court on the poster's ground. Off is the current rule (no court on Today). */
export type PosterCourt = 'off' | 'faint' | 'full'
/** The sport colour. Outline is the current rule (marker on chosen items and labels only). */
export type PosterAccent = 'none' | 'outline' | 'wash'
/** What sits between the type and the court lines. Solid is the current rule (an opaque halo). */
export type PosterBacking = 'none' | 'dimmed' | 'solid'
/** What the hero says: the name huge, a giant numeral with the name smaller, or both. */
export type PosterHero = 'name' | 'numeral' | 'both'
export type PosterNumeral = 'exercises' | 'minutes'
/** The date: the week ruler (as built) or the plain date row (the current rule). */
export type PosterDate = 'ruler' | 'row'
/** Mid-workout: the poster alone, Play's route on the court, Scoreboard's clock, or both. */
export type PosterMidWorkout = 'poster' | 'route' | 'clock' | 'routeClock'
export type PosterBelow = 'nothing' | 'upNext' | 'schedule'

export interface PosterSettings {
  readonly court: PosterCourt
  /** With dimmed backing: how strong the court lines stay under the type, 0–1. */
  readonly lineStrength: number
  /** The workout name's largest size, in points (28 is the system's Display). */
  readonly headline: number
  /** REST DAY, DONE and the giant numeral, in points. */
  readonly bigWord: number
  readonly accent: PosterAccent
  /** The wash's strength on a workout day, 0–1. */
  readonly washStrength: number
  /** The light (court, wash) changes with the state; off keeps a workout day's light everywhere. */
  readonly lightByState: boolean
  readonly backing: PosterBacking
  readonly hero: PosterHero
  readonly numeral: PosterNumeral
  readonly date: PosterDate
  readonly midWorkout: PosterMidWorkout
  readonly below: PosterBelow
  readonly entrance: boolean
  readonly slowMotion: boolean
}

export const HEADLINE_RANGE = { min: 28, max: 96 } as const
export const BIG_WORD_RANGE = { min: 28, max: 132 } as const
/** Slow motion stretches every duration and delay by this (the curve keeps its shape). */
export const SLOW_MOTION_FACTOR = 4

export type PosterPresetId = 'strict' | 'asBuilt' | 'boldest'

/** Every dial at what DESIGN.md allows today: the honest by-the-book Poster. */
const STRICT: PosterSettings = {
  court: 'off',
  lineStrength: 0.4,
  headline: 28,
  bigWord: 28,
  accent: 'outline',
  washStrength: 0,
  lightByState: true,
  backing: 'solid',
  hero: 'both',
  numeral: 'exercises',
  date: 'row',
  midWorkout: 'poster',
  below: 'upNext',
  entrance: true,
  slowMotion: false,
}

export const POSTER_PRESETS: Readonly<Record<PosterPresetId, PosterSettings>> = {
  strict: STRICT,
  /** The Poster as first built (c92fff40). */
  asBuilt: {
    ...STRICT,
    court: 'full',
    headline: 96,
    bigWord: 132,
    accent: 'wash',
    washStrength: 0.6,
    backing: 'none',
    date: 'ruler',
    below: 'upNext',
  },
  boldest: {
    ...STRICT,
    court: 'full',
    headline: 96,
    bigWord: 132,
    accent: 'wash',
    washStrength: 1,
    backing: 'none',
    hero: 'numeral',
    date: 'ruler',
    midWorkout: 'routeClock',
    below: 'schedule',
  },
}

export const POSTER_PRESET_NAMES: Readonly<Record<PosterPresetId, string>> = {
  strict: 'Strict rules',
  asBuilt: 'As built',
  boldest: 'Boldest',
}

function sameSettings(a: PosterSettings, b: PosterSettings): boolean {
  return (Object.keys(a) as (keyof PosterSettings)[]).every((k) => a[k] === b[k])
}

/** Which preset these settings are, or "custom" once any dial moved off one. */
export function presetOf(settings: PosterSettings): PosterPresetId | 'custom' {
  for (const id of Object.keys(POSTER_PRESETS) as PosterPresetId[]) {
    if (sameSettings(settings, POSTER_PRESETS[id])) return id
  }
  return 'custom'
}

/** The DESIGN.md rules these settings break, in plain words. Empty: by the book. */
export function rulesBroken(s: PosterSettings): string[] {
  const out: string[] = []
  if (s.court !== 'off') out.push('court on Today')
  if (s.headline > HEADLINE_RANGE.min || s.bigWord > BIG_WORD_RANGE.min) out.push('headline over 28pt')
  if (s.accent === 'wash') out.push('accent used as light (a fill)')
  if (s.court !== 'off' && s.backing !== 'solid') out.push('type on court lines without a backing')
  if (s.date === 'ruler') out.push('week ruler instead of the date row')
  if (s.midWorkout === 'route' || s.midWorkout === 'routeClock') out.push('a play on Today')
  return out
}

/** "Breaks 2 rules: court on Today, headline over 28pt" or "Breaks no rules". */
export function rulesLine(s: PosterSettings): string {
  const broken = rulesBroken(s)
  if (broken.length === 0) return 'Breaks no rules'
  return `Breaks ${broken.length} ${broken.length === 1 ? 'rule' : 'rules'}: ${broken.join(', ')}`
}

const COURT_WORD: Record<PosterCourt, string> = { off: 'Off', faint: 'Faint', full: 'Full' }
const ACCENT_WORD: Record<PosterAccent, string> = { none: 'None', outline: 'Outline', wash: 'Wash' }
const BACKING_WORD: Record<PosterBacking, string> = { none: 'no backing', dimmed: 'dimmed lines', solid: 'solid backing' }
const MID_WORD: Record<PosterMidWorkout, string> = {
  poster: 'poster only',
  route: 'route',
  clock: 'clock',
  routeClock: 'route+clock',
}
const BELOW_WORD: Record<PosterBelow, string> = { nothing: 'nothing', upNext: 'Up next', schedule: 'schedule' }
const pct = (v: number) => `${Math.round(v * 100)}%`

/** Every dial in one human-readable line, for Copy settings. */
export function settingsSummary(s: PosterSettings): string {
  const preset = presetOf(s)
  const parts = [
    `Poster${preset === 'custom' ? '' : ` (${POSTER_PRESET_NAMES[preset]})`}`,
    `court ${COURT_WORD[s.court]}`,
    `type ${BACKING_WORD[s.backing]}${s.backing === 'dimmed' ? ` (lines ${pct(s.lineStrength)})` : ''}`,
    `headline ${s.headline} / big word ${s.bigWord}`,
    `accent ${ACCENT_WORD[s.accent]}${s.accent === 'wash' ? ` ${pct(s.washStrength)}` : ''}${s.lightByState ? ' by state' : ' fixed'}`,
    `hero ${s.hero === 'numeral' ? `numeral (${s.numeral})` : s.hero}`,
    `date ${s.date}`,
    `mid-workout ${MID_WORD[s.midWorkout]}`,
    `below ${BELOW_WORD[s.below]}`,
    `entrance ${s.entrance ? 'on' : 'off'}`,
  ]
  return `${parts.join(' · ')}\n${rulesLine(s)}`
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

function num(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

/** Settings read back from storage: every unknown or missing dial falls back to As built. */
export function parsePosterSettings(raw: string | null | undefined): PosterSettings {
  const base = POSTER_PRESETS.asBuilt
  if (!raw) return base
  let v: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return base
    v = parsed as Record<string, unknown>
  } catch {
    return base
  }
  return {
    court: pick(v.court, ['off', 'faint', 'full'], base.court),
    lineStrength: num(v.lineStrength, 0, 1, base.lineStrength),
    headline: Math.round(num(v.headline, HEADLINE_RANGE.min, HEADLINE_RANGE.max, base.headline)),
    bigWord: Math.round(num(v.bigWord, BIG_WORD_RANGE.min, BIG_WORD_RANGE.max, base.bigWord)),
    accent: pick(v.accent, ['none', 'outline', 'wash'], base.accent),
    washStrength: num(v.washStrength, 0, 1, base.washStrength),
    lightByState: typeof v.lightByState === 'boolean' ? v.lightByState : base.lightByState,
    backing: pick(v.backing, ['none', 'dimmed', 'solid'], base.backing),
    hero: pick(v.hero, ['name', 'numeral', 'both'], base.hero),
    numeral: pick(v.numeral, ['exercises', 'minutes'], base.numeral),
    date: pick(v.date, ['ruler', 'row'], base.date),
    midWorkout: pick(v.midWorkout, ['poster', 'route', 'clock', 'routeClock'], base.midWorkout),
    below: pick(v.below, ['nothing', 'upNext', 'schedule'], base.below),
    entrance: typeof v.entrance === 'boolean' ? v.entrance : base.entrance,
    slowMotion: typeof v.slowMotion === 'boolean' ? v.slowMotion : base.slowMotion,
  }
}

/** Court line strength for a court setting (before the state's light). */
export const COURT_LINES: Readonly<Record<PosterCourt, number>> = { off: 0, faint: 0.28, full: 0.6 }

/** How each state scales a workout day's light, when the light changes by state. */
const STATE_LIGHT: Readonly<Record<TodayLabState, { board: number; wash: number; lines: number }>> = {
  ready: { board: 1, wash: 1, lines: 1 },
  live: { board: 1, wash: 1.4, lines: 1 },
  done: { board: 1, wash: 0, lines: 0.75 },
  rest: { board: 0, wash: 0, lines: 0.4 },
  locked: { board: 1, wash: 0.2, lines: 0.55 },
  setup: { board: 1, wash: 0.5, lines: 0.8 },
}

/**
 * The poster's ground for a state: how much board colour (0 is the instrument
 * ground), how strong the wash, how strong the court lines. With the court
 * off the ground is the instrument ground, as DESIGN.md has it.
 */
export function posterLight(s: PosterSettings, state: TodayLabState): { board: number; wash: number; lines: number } {
  const k = s.lightByState ? STATE_LIGHT[state] : STATE_LIGHT.ready
  const court = COURT_LINES[s.court]
  return {
    board: s.court === 'off' ? 0 : k.board,
    wash: s.accent === 'wash' ? Math.min(1, s.washStrength * k.wash) : 0,
    lines: Math.min(1, court * k.lines),
  }
}

/** The stat numerals scale with the headline; at the system's 28 they're Title size. */
export function posterStatSize(headline: number): number {
  if (headline <= HEADLINE_RANGE.min) return 24
  return Math.max(28, Math.min(64, Math.round(headline * 0.6)))
}
