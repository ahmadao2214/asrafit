import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { HostInstance, ScrollViewInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useMutation, useQueries, useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import type { HistoryScreenProps } from '../components/screens/record/HistoryScreen'
import type { TapeJump } from '../components/screens/record/HistoryTape'
import {
  canPick,
  chosenWeek,
  historyProgress,
  inPhase,
  phaseById,
  shownLifts,
  toggleLift,
  weekIn,
} from '../lib/historyProgress'
import {
  blockRange,
  daysNeedBlock,
  historyBlocks,
  historySessionTarget,
  type HistorySession,
  type HistorySessionRow,
} from '../lib/historyScreen'
import { dayOf } from '../lib/monthCalendar'
import { dateToDayNumber, weekOf, weekStart } from '../lib/weeksOnPlan'
import { useAppInForeground } from './appForeground'
import { useAthleteTheme } from './useAthleteTheme'
import { useAuth } from './useAuth'
import { useCrossOff } from './useCrossOff'
import { useCurrentDate } from './useCurrentDate'
import { useScreenFocused } from './useScreenFocused'

export type HistoryScreenState =
  | { kind: 'loading' }
  | { kind: 'empty'; position: string | null }
  | {
      kind: 'progress'
      props: Omit<HistoryScreenProps, 'sport' | 'scheme' | 'hostTabBar' | 'onSelectTab' | 'testID'>
    }

/** Where History can send the athlete. The route owns the router. */
export interface HistoryNavigation {
  /** A finished session's review, by session id. */
  toReview: (sessionId: string) => void
  /** A workout's detail, to resume or restart a session not finished. */
  toWorkout: (templateId: string) => void
}

/** The week another screen asked for. */
export interface AskedWeek {
  /** Any day in it, "YYYY-MM-DD". */
  day: string | undefined
  /** It is on the screen, or there is no such week. Forget it, so it can be asked for again. */
  onTaken: () => void
}

const NONE: readonly string[] = []
const NOT_SAVED = 'That didn’t save. Try again.'

type Block = HistorySessionRow[] | Error | undefined

/**
 * The last answer, while a query is skipped or asked again. `owner` is the
 * account it is for: another one never sees it.
 */
function useLast<T>(answer: T | undefined, owner: string | undefined): T | undefined {
  const [last, setLast] = useState<{ owner: string | undefined; answer: T }>()
  if (answer !== undefined && (last?.answer !== answer || last.owner !== owner)) {
    setLast({ owner, answer })
  }
  if (answer !== undefined) return answer
  return last?.owner === owner ? last?.answer : undefined
}

/**
 * Every session the athlete has, a block at a time (`historyBlocks`).
 * Undefined until each block has answered. One that failed is listed, not
 * thrown: the rest of History still stands.
 */
function useSessions(firstAt: number | null | undefined, now: Date, live: boolean) {
  // Leaving the queries out for a moment is how Convex asks again
  const [asking, setAsking] = useState(true)
  useEffect(() => setAsking(true), [asking])
  const key =
    live && asking && firstAt !== undefined
      ? firstAt === null
        ? ''
        : historyBlocks(firstAt, now.getTime()).join(',')
      : null
  const queries = useMemo(
    () =>
      Object.fromEntries(
        (key ? key.split(',') : []).map((block) => [
          block,
          { query: api.gppWorkoutSessions.getHistoryRange, args: blockRange(Number(block)) },
        ])
      ),
    [key]
  )
  const results = useQueries(queries) as Record<string, Block>
  const loaded = useMemo(() => {
    if (key === null) return undefined
    const blocks = key ? key.split(',') : []
    if (blocks.some((block) => results[block] === undefined)) return undefined
    const failed = blocks.filter((block) => results[block] instanceof Error)
    return {
      rows: blocks.flatMap((block) => {
        const rows = results[block]
        return Array.isArray(rows) ? rows : []
      }),
      failed: failed.map(Number),
      error: failed.length > 0 ? (results[failed[failed.length - 1]] as Error) : null,
    }
  }, [key, results])
  const retry = useCallback(() => setAsking(false), [])
  return { loaded, retry }
}

/** Where this week's column is, for its cross to wait until the athlete sees it lie still. */
function useNowAt() {
  const { top: covered } = useSafeAreaInsets()
  const nowRef = useRef<HostInstance>(null)
  const scrollRef = useRef<ScrollViewInstance>(null)
  const nowAt = useCallback(() => {
    if (!nowRef.current || !scrollRef.current) return null
    const column = nowRef.current.getBoundingClientRect?.()
    const frame = scrollRef.current.getBoundingClientRect?.()
    // No boxes to go by (tests): take it as seen
    if (!column || !frame) return ''
    const seen =
      column.top >= frame.top + covered - 1 &&
      column.bottom <= frame.bottom + 1 &&
      column.left >= frame.left - 1 &&
      column.right <= frame.right + 1
    return seen ? `${Math.round(column.left)} ${Math.round(column.top)}` : null
  }, [covered])
  return { nowRef, scrollRef, nowAt }
}

/**
 * History's adapter: what the athlete has done, week by week, what they have
 * picked on the screen, and where a row opens.
 */
export function useHistoryScreen(navigation: HistoryNavigation, asked: AskedWeek) {
  const { user, isLoading: authLoading } = useAuth()
  const { sport, scheme, program, sportPending } = useAthleteTheme()
  const focused = useScreenFocused()
  const inFront = useAppInForeground()
  // The athlete's local day, so weeks follow their calendar
  const now = useCurrentDate()
  const today = dayOf(now.getTime())

  // Asked for only while History is in front: every logged set changes them.
  // Until they answer again it keeps what it showed.
  const timezoneOffsetMinutes = now.getTimezoneOffset()
  const latest = useQuery(
    api.gppWorkoutSessions.getHistoryOutline,
    user && focused ? { timezoneOffsetMinutes } : 'skip'
  )
  const outline = useLast(latest, user?._id)
  // The one session Today offers to resume; every other unfinished one is listed here
  const resumable = useQuery(api.gppWorkoutSessions.getCurrentSession, user ? {} : 'skip')
  const resumableId = resumable?._id ?? null
  const sessions = useSessions(outline ? outline.firstAt : undefined, now, focused)
  const loaded = useLast(sessions.loaded, user?._id)

  // This week is what History is for, so without it there is no screen. As
  // useQuery does: the screen's error boundary takes it.
  if (loaded?.error && daysNeedBlock(weekStart(weekOf(today)), today, loaded.failed)) {
    throw loaded.error
  }

  // What the weeks are drawn from. A tick in Choose changes only `chosenLifts`,
  // and must not draw every cross and line again.
  const planKey = outline ? JSON.stringify({ ...outline, chosenLifts: null }) : null
  const plan = useMemo(
    () => (planKey === null ? null : (JSON.parse(planKey) as NonNullable<typeof outline>)),
    [planKey]
  )

  // `now` changes when the app comes back to the front, so every workout is
  // put in its week again where the athlete is now
  const progress = useMemo(
    () =>
      plan && loaded
        ? historyProgress({
            rows: loaded.rows,
            plan,
            now,
            resumableId,
            firstAt: plan.firstAt,
            failed: loaded.failed,
          })
        : null,
    [plan, loaded, now, resumableId]
  )

  const loading =
    authLoading ||
    sportPending ||
    outline === undefined ||
    resumable === undefined ||
    (outline !== null && !loaded)

  // ── What the athlete picked ──
  const [weekPicked, setWeekPicked] = useState<number | null>(null)
  const [phasePicked, setPhasePicked] = useState<number | null>(null)
  const [liftOpen, setLiftOpen] = useState<string | null>(null)
  /** The Choose sheet, and whether the ticks in it were still the app's when it opened. */
  const [choosing, setChoosing] = useState({ open: false, fresh: false })
  const [jump, setJump] = useState<TapeJump>({ week: null })
  const phase = progress && phaseById(progress, phasePicked)
  const week = progress && chosenWeek(progress, weekPicked, phase)

  const { nowRef, scrollRef, nowAt } = useNowAt()
  /** Everything back as on arrival, at one week or at this one. */
  const showWeek = useCallback(
    (to: number | null) => {
      setWeekPicked(to)
      setPhasePicked(null)
      setLiftOpen(null)
      setChoosing({ open: false, fresh: false })
      setJump({ week: to })
      scrollRef.current?.scrollTo({ y: 0, animated: false })
    },
    [scrollRef]
  )

  const finishedToday = useMemo(() => {
    const here = progress && weekIn(progress, progress.thisWeek)
    return here ? here.done.filter(({ day }) => day === today).map(({ id }) => id) : NONE
  }, [progress, today])
  const crossOff = useCrossOff({
    athleteId: user?._id,
    sessionIds: finishedToday,
    visible: focused && inFront && !loading && liftOpen === null && !choosing.open,
    nowAt,
  })

  /** The athlete has tapped, or was sent to a week, since they came to History. */
  const settled = useRef(false)
  const { day: askedDay, onTaken } = asked
  const current = latest !== undefined && sessions.loaded !== undefined
  useEffect(() => {
    if (!focused || !progress || askedDay === undefined) return
    const to = /^\d{4}-\d{2}-\d{2}$/.test(askedDay) ? weekOf(dateToDayNumber(askedDay)) : null
    const there = to === null ? undefined : weekIn(progress, to)
    const found = there !== undefined && canPick(there)
    // It can be in what hasn't been asked for since the last visit
    if (!found && !current) return
    showWeek(found ? there.week : null)
    onTaken()
  }, [focused, progress, current, askedDay, onTaken, showWeek])
  const waiting = crossOff !== null && crossOff.heldBack.length > 0
  // A cross is still to come and the athlete left another week, a phase or a
  // lift open: turn to it, once a visit. The answer can be late, so not when
  // they came for a week or have tapped something: the cross waits for them.
  const cameFor = useRef(askedDay)
  cameFor.current = askedDay
  useEffect(() => {
    if (!focused) settled.current = false
    else if (cameFor.current !== undefined) settled.current = true
    if (!focused || !waiting || settled.current) return
    settled.current = true
    showWeek(null)
  }, [focused, waiting, showWeek])

  const onWeek = useCallback(
    (to: number) => {
      settled.current = true
      setWeekPicked(to)
      // One outside the picked phase lets go of it
      setPhasePicked((id) => (progress && !inPhase(phaseById(progress, id), to) ? null : id))
    },
    [progress]
  )
  const onPhase = useCallback((id: number | null) => {
    settled.current = true
    setPhasePicked(id)
    // On its latest week, or on the latest of all
    setWeekPicked(null)
  }, [])
  const onLift = useCallback((exerciseId: string | null) => {
    settled.current = true
    setLiftOpen(exerciseId)
  }, [])

  // ── The lifts ──
  const saveLifts = useMutation(api.users.setHistoryLifts).withOptimisticUpdate(
    (store, { exerciseIds }) => {
      const args = { timezoneOffsetMinutes }
      const shown = store.getQuery(api.gppWorkoutSessions.getHistoryOutline, args)
      if (shown) {
        store.setQuery(api.gppWorkoutSessions.getHistoryOutline, args, {
          ...shown,
          chosenLifts: exerciseIds,
        })
      }
    }
  )
  const [choiceNote, setChoiceNote] = useState<string | null>(null)
  const chosenLifts = outline?.chosenLifts ?? null
  const clerkId = user?.clerkId
  const onToggleLift = async (exerciseId: string) => {
    if (!progress || !clerkId) return
    setChoiceNote(null)
    try {
      await saveLifts({
        exerciseIds: toggleLift(
          chosenLifts ?? progress.defaultLifts,
          exerciseId
        ) as Id<'exercises'>[],
        expectedClerkId: clerkId,
      })
    } catch {
      setChoiceNote(NOT_SAVED)
    }
  }
  const onChoosing = (open: boolean) => {
    settled.current = true
    setChoiceNote(null)
    // The line about the first three stays until the sheet closes, so the list doesn't jump
    setChoosing((was) => ({
      open,
      fresh: open ? chosenLifts === null && (progress?.lifts.length ?? 0) > 3 : was.fresh,
    }))
  }

  const rows = loaded?.rows
  const onOpenSession = useCallback(
    (session: HistorySession) => {
      const target = historySessionTarget(rows ?? [], session.id)
      if (target?.kind === 'review') navigation.toReview(target.sessionId)
      else if (target?.kind === 'workout') navigation.toWorkout(target.templateId)
    },
    [rows, navigation]
  )

  let state: HistoryScreenState
  if (loading) {
    state = { kind: 'loading' }
  } else if (!progress) {
    // The scene follows the position, so it waits for it: another one would show first
    state =
      program === undefined
        ? { kind: 'loading' }
        : { kind: 'empty', position: program?.position ?? null }
  } else {
    state = {
      kind: 'progress',
      props: {
        progress,
        phase,
        onPhase,
        week,
        onWeek,
        jump,
        lifts: shownLifts(progress, chosenLifts),
        choosing: choosing.open,
        onChoosing,
        chosenLifts: chosenLifts ?? progress.defaultLifts,
        freshChoice: choosing.fresh,
        onToggleLift,
        choiceNote,
        lift: progress.lifts.find(({ exerciseId }) => exerciseId === liftOpen) ?? null,
        onLift,
        onRetry: sessions.retry,
        scrollRef,
        nowRef,
        crossOff,
        onOpenSession,
      },
    }
  }

  return { sport, scheme, state }
}
