/**
 * The words on the Training days sheet and on Profile's Training days row
 * (docs/profile-progression/TRAINING_DAYS.md). The server works out what a
 * choice of days does (convex/trainingDaysChange.ts); this only says it.
 */
import type {
  ConflictAnswer,
  ConflictChoice,
  TrainingDaysPreview,
  trainingDaysNow,
} from '../convex/trainingDaysChange'
import { DAY_FULL, DAY_SHORT } from './firstRunStory'
import { phaseWord } from './sportScreen'
import { shortDateLabel } from './trainingScreens'

export type { ConflictAnswer, ConflictChoice, TrainingDaysPreview }
export type TrainingDaysNow = ReturnType<typeof trainingDaysNow>
export type DayConflict = TrainingDaysPreview['conflicts'][number]
export type AnsweredConflict = { conflict: DayConflict; answer: ConflictChoice }
type Exception = TrainingDaysPreview['exceptions'][number]

export const KEEP_ONE_DAY = 'Keep at least one day. Add another before you take this one off.'
export const NOT_SAVED =
  'Not saved. Your training days have not changed. Check your connection and try again.'
export const PLAN_MOVED_ON =
  'Not saved. Your plan changed while this was open. Check the new dates, then save again.'
export const CANNOT_CHANGE = 'Your training days can’t be changed right now.'
export const STILL_SAVING =
  'Still saving your training days. Check your connection and keep the app open.'
export const STILL_LOADING = 'Still loading your workouts. Check your connection.'

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]

/** "a", "a and b", "a, b and c" */
const and = (items: readonly string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
const workoutCount = (n: number) => `${n} workout${n === 1 ? '' : 's'}`
const fromISO = (iso: string) => {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day)
}
/** "Mon, Dec 28" */
const longDay = (iso: string) => shortDateLabel(fromISO(iso))
/** "Dec 28" */
const shortDay = (iso: string) => longDay(iso).split(', ')[1]
const daysApart = (from: string, to: string) =>
  Math.round((fromISO(to).getTime() - fromISO(from).getTime()) / 86_400_000)
const dayList = (days: readonly number[]) =>
  days.length === 7 ? 'every day' : and(days.map((day) => DAY_SHORT[day]))

export const sameDays = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((day) => b.includes(day))

/** The choice after a tap. Null when it would leave no day. */
export function toggleDay(days: readonly number[], day: number): number[] | null {
  if (!days.includes(day)) return [...days, day].sort((a, b) => a - b)
  return days.length === 1 ? null : days.filter((d) => d !== day)
}

/** The days a new choice starts from: the last ones chosen, even if they haven't begun. */
export const chosenDays = (now: TrainingDaysNow) => now.waiting.at(-1)?.days ?? now.days

/**
 * The seven days in the order the first new week runs through them, so its
 * dates only go down the list. `everyDay` is the preview of all seven: it
 * tells the order when a check-in sets the date. Empty until it is known, so
 * the days never change places under a finger.
 */
export function dayOrder(preview?: TrainingDaysPreview, everyDay?: TrainingDaysPreview): number[] {
  const startDate = preview?.firstWeek.startDate
  const first = startDate ? fromISO(startDate).getDay() : everyDay?.workouts[0]?.weekday
  return first === undefined ? [] : ALL_DAYS.map((i) => (first + i) % 7)
}

export interface DayRow {
  day: number
  selected: boolean
  /** The workout on this day in the first new week, once it is known. */
  workout: { slot: number; name: string; date: string; change: string } | null
  /** What a screen reader says for the row. */
  spoken: string
}

function dayRow(day: number, selected: boolean, preview?: TrainingDaysPreview): DayRow {
  const found = selected ? preview?.workouts.find((w) => w.chosenDay === day) : undefined
  if (!found) return { day, selected, workout: null, spoken: DAY_FULL[day] }
  const { weekday, previousWeekday: was } = found
  // A workout moved by hand can sit on another day than the one it belongs to
  const date = !found.date
    ? ''
    : weekday === day
      ? shortDay(found.date)
      : `on ${longDay(found.date)}`
  const wasOn = found.change === 'moved' && was !== null && was !== weekday ? was : null
  const change = (names: readonly string[]) =>
    found.change === 'added' ? 'added to your week' : wasOn === null ? '' : `was ${names[wasOn]}`
  return {
    day,
    selected,
    workout: { slot: found.day, name: found.name, date, change: change(DAY_SHORT) },
    spoken: [DAY_FULL[day], found.name, date, change(DAY_FULL)].filter(Boolean).join(', '),
  }
}

/** "Dec 28, was Wed", as a line of its own. */
export function rowCaption({ date, change }: NonNullable<DayRow['workout']>): string {
  const line = [date, change].filter(Boolean).join(', ')
  return line.charAt(0).toUpperCase() + line.slice(1)
}

/** "In week 3, Power & Conditioning is on Sat, Jan 2." */
const exceptionLine = ({ week, name, date }: Exception) =>
  `In week ${week}, ${name} is on ${longDay(date)}.`

function introLine(preview: TrainingDaysPreview, today: string): string {
  const { startDate, endDate, phase, week } = preview.firstWeek
  if (!startDate || !endDate) {
    const name = phaseWord(phase)
    return preview.unchanged
      ? `Changes start with ${name}, after your check-in. This week stays as is.`
      : `First week: week 1 of ${name}, after your check-in. This week stays as is.`
  }
  // Nothing comes before week 1 of a phase
  const before =
    week === 1
      ? ''
      : daysApart(today, startDate) <= 7
        ? ' This week stays as is.'
        : ' The weeks before it stay as they are.'
  return preview.unchanged
    ? `Changes start ${longDay(startDate)}.${before}`
    : `First week: ${shortDay(startDate)} to ${shortDay(endDate)}.${before}`
}

const fromLine = ({ firstWeek }: TrainingDaysPreview) =>
  firstWeek.startDate ? shortDay(firstWeek.startDate) : `${phaseWord(firstWeek.phase)} on`

const totals = (before: number, after: number) =>
  before === after ? workoutCount(after) : `${before} to ${workoutCount(after)}`

export interface SheetWords {
  intro: string
  rows: DayRow[]
  leaving: { names: string[]; line: string } | null
  notes: string[]
  /** Under the list: workouts each week, then in the whole phase. */
  totals: { label: string; value: string }[]
  /** The same in one sentence, for large text or a short phone. */
  gist: string
  save: string
  /** False until the choice changes something and every question is answered. */
  canSave: boolean
}

/**
 * Everything the sheet says about a choice. `preview` can still be the last
 * choice's while the new one loads (`pending`); `saved` is the preview of the
 * days already saved.
 */
export function sheetWords({
  days,
  order,
  preview,
  saved,
  pending,
  today,
}: {
  days: readonly number[]
  order: readonly number[]
  preview?: TrainingDaysPreview
  saved?: TrainingDaysPreview
  pending: boolean
  today: string
}): SheetWords {
  const rows = order.map((day) => dayRow(day, days.includes(day), preview))
  if (!preview)
    return {
      intro: '',
      rows,
      leaving: null,
      notes: [],
      totals: [],
      gist: '',
      save: 'Save',
      canSave: false,
    }

  const { firstWeek, phaseTotal, unchanged } = preview
  const phase = phaseWord(firstWeek.phase)
  const names = preview.leaving.map((workout) => workout.name)
  const added = preview.workouts.filter((w) => w.change === 'added').map((w) => w.name)
  const question = preview.conflicts[0]
  const perWeek = totals(saved?.workoutsPerWeek ?? preview.workoutsPerWeek, preview.workoutsPerWeek)
  const inPhase = totals(saved?.phaseTotal.workouts ?? phaseTotal.workouts, phaseTotal.workouts)
  const weeks = phaseTotal.workouts / preview.workoutsPerWeek
  const some = (list: string[]) => (list.length > 2 ? workoutCount(list.length) : and(list))
  const effect =
    names.length > 0
      ? `${some(names)} ${names.length > 1 ? 'leave' : 'leaves'} from ${fromLine(preview)}.`
      : added.length > 0
        ? `${some(added)} added.`
        : `Same ${workoutCount(preview.workoutsPerWeek)}, new days.`
  const chosen = order.filter((day) => days.includes(day))
  const label =
    chosen.length === 7
      ? 'every day'
      : chosen.length > 4
        ? `${chosen.length} days`
        : chosen.map((day) => DAY_SHORT[day]).join(', ')

  return {
    intro: introLine(preview, today),
    rows,
    leaving:
      names.length > 0
        ? {
            names,
            line: `${names.length > 1 ? 'Leave' : 'Leaves'} every week from ${fromLine(preview)}.`,
          }
        : null,
    notes: unchanged
      ? ['Tap a day to add it or take it off.']
      : [
          // The first week's are in the list, and an open question's aren't settled
          ...preview.exceptions
            .filter((e) => e.week !== firstWeek.week)
            .filter((e) => !preview.conflicts.some((c) => c.week === e.week))
            .map(exceptionLine),
          'Later weeks use the same days. You can still move a workout in Program.',
        ],
    totals: [
      { label: 'Each week', value: perWeek },
      {
        label: phaseTotal.endDate
          ? `${phase}, ends ${shortDay(phaseTotal.endDate)}`
          : `${phase}, ${weeks} week${weeks === 1 ? '' : 's'}`,
        value: inPhase,
      },
    ],
    gist: question
      ? `Choose what happens in week ${question.week}.`
      : unchanged
        ? ''
        : `${effect} ${phase}: ${inPhase}.`,
    save: unchanged ? 'Save' : `Save ${label}`,
    canSave: !pending && !unchanged && !question,
  }
}

export interface QuestionWords {
  text: string
  options: { answer: ConflictChoice; label: string; detail: string }[]
}

/** One week's question about workouts the athlete moved or swapped. */
export function questionWords({ week, workouts, answers }: DayConflict): QuestionWords {
  const asked = workouts.map(({ name, movedTo, reason, takenBy }) => {
    const workout = name ?? 'a workout'
    const did = movedTo
      ? `you moved ${workout} to ${longDay(movedTo)}`
      : `you swapped in ${workout}`
    return reason === 'date_taken'
      ? `${did}, and your new days put ${takenBy ?? 'another workout'} there`
      : `${did}, and your new days have no place for it`
  })
  const detail = (
    answer: DayConflict['answers'][number],
    other: DayConflict['answers'][number]
  ) => {
    const theirs = new Set(other.week.map((w) => `${w.date} ${w.templateId}`))
    const own = answer.week.filter((w) => !theirs.has(`${w.date} ${w.templateId}`))
    const line = own.map((w) => `${w.name} on ${longDay(w.date)}`)
    const later = answer.otherWeeks.map((w) => `${w.name} on ${longDay(w.date)}`)
    return [
      line.length > 0 ? `${and(line)}.` : '',
      later.length > 0 ? `In other weeks: ${and(later)}.` : '',
    ]
      .filter(Boolean)
      .join(' ')
  }
  const find = (choice: ConflictChoice) => answers.find((a) => a.answer === choice)!
  const [keep, plan] = [find('keep'), find('plan')]
  return {
    text: `In week ${week} ${asked.join('. Also ')}.`,
    options: [
      { answer: 'keep', label: 'Keep my change', detail: detail(keep, plan) },
      { answer: 'plan', label: 'Follow the new days', detail: detail(plan, keep) },
    ],
  }
}

/** The question to show: the first open one, or the last answered so it can be changed. */
export function questionToShow(
  preview: TrainingDaysPreview | undefined,
  answered: readonly AnsweredConflict[]
): { conflict: DayConflict; answer: ConflictChoice | null } | null {
  const open = preview?.conflicts.find((c) => !answered.some((a) => a.conflict.id === c.id))
  return open ? { conflict: open, answer: null } : (answered.at(-1) ?? null)
}

/** An answer, and the ones before it. Later questions depend on it, so they are asked again. */
export function withAnswer(
  answered: readonly AnsweredConflict[],
  conflict: DayConflict,
  answer: ConflictChoice
): AnsweredConflict[] {
  const at = answered.findIndex((a) => a.conflict.id === conflict.id)
  return [...answered.slice(0, at < 0 ? undefined : at), { conflict, answer }]
}

export interface TrainingDaysFacts {
  /** The row's value: "3 a week", or "4 a week from Dec 28". */
  value: string
  /** What the open row says. */
  lines: string[]
}

/** Profile's Training days row, now and after a change (`exceptions` as they are now). */
export function trainingDaysFacts(
  { days, waiting }: TrainingDaysNow,
  exceptions: readonly Exception[] = []
): TrainingDaysFacts {
  const [next] = waiting
  const from = !next ? '' : next.startDate ? ` from ${shortDay(next.startDate)}` : ' after check-in'
  return {
    value: `${(next ?? { days }).days.length} a week${from}`,
    lines: [
      `Your plan schedules ${workoutCount(days.length)} a week: ${dayList(days)}.`,
      ...waiting.map((change) =>
        change.startDate
          ? `New days start ${longDay(change.startDate)}: ${dayList(change.days)}. Until then nothing changes.`
          : `New days start after your check-in: ${dayList(change.days)}. Until then nothing changes.`
      ),
      ...exceptions.map(exceptionLine),
    ],
  }
}
