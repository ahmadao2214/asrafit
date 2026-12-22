import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import {
  CANNOT_CHANGE,
  KEEP_ONE_DAY,
  NOT_SAVED,
  PLAN_MOVED_ON,
  STILL_LOADING,
  chosenDays,
  dayOrder,
  questionToShow,
  questionWords,
  sameDays,
  sheetWords,
  toggleDay,
  trainingDaysFacts,
  withAnswer,
  type AnsweredConflict,
  type ConflictChoice,
  type TrainingDaysPreview,
} from '../lib/trainingDaysSheet'
import { localDayArgs } from '../lib/weeksOnPlan'
import { useCurrentDate } from './useCurrentDate'

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]
/** How long a choice can go unanswered before the sheet says it is still loading. */
const SLOW_MS = 5000

/** A choice being made in the sheet. */
interface Draft {
  days: number[]
  answered: AnsweredConflict[]
  note: string | null
}

/**
 * The athlete's training days, and the sheet that changes them (#266). The
 * server previews every choice; the save sends back the preview's fingerprint,
 * so it never writes something the athlete didn't see. A save still under way
 * goes on when the sheet closes, and Profile says so if it fails. All of it
 * belongs to one account: another one signing in drops it.
 */
export function useTrainingDays(userId: string | undefined) {
  const clock = localDayArgs(useCurrentDate())
  const now = useQuery(api.trainingDaysChange.getTrainingDays, userId ? clock : 'skip')
  const save = useMutation(api.trainingDaysChange.saveTrainingDays)

  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  /** Days were saved since the app opened, so Profile names the moved workouts too. */
  const [changed, setChanged] = useState(false)
  const inFlight = useRef<object | null>(null)

  useEffect(() => {
    inFlight.current = null
    setOpen(false)
    setDraft(null)
    setSaving(false)
    setFailed(false)
    setChanged(false)
  }, [userId])

  const savedDays = now ? chosenDays(now) : null
  const active = Boolean(userId && open && draft && savedDays)
  const answers = draft?.answered.map(({ conflict, answer }) => ({ id: conflict.id, answer }))
  const choice = useQuery(
    api.trainingDaysChange.previewTrainingDays,
    active ? { ...clock, days: draft!.days, ...(answers?.length ? { answers } : null) } : 'skip'
  )
  const saved = useQuery(
    api.trainingDaysChange.previewTrainingDays,
    active || (userId && changed && savedDays) ? { ...clock, days: savedDays! } : 'skip'
  )
  const savedPreview = saved?.status === 'ready' ? saved.preview : undefined
  // The check-in sets the date, so ask which weekday the first new week would start on
  const everyDay = useQuery(
    api.trainingDaysChange.previewTrainingDays,
    active && savedPreview?.waitsForCheckIn ? { ...clock, days: EVERY_DAY } : 'skip'
  )

  // The last answer stays on screen while the next one loads
  const [shown, setShown] = useState<TrainingDaysPreview>()
  const latest = choice?.status === 'ready' ? choice.preview : undefined
  if (latest && latest !== shown) setShown(latest)
  const preview = latest ?? shown

  const pending = active && !choice
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (!pending) return
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [pending])

  // So does the order of the days
  const [order, setOrder] = useState<number[]>([])
  const known = dayOrder(
    savedPreview ?? preview,
    everyDay?.status === 'ready' ? everyDay.preview : undefined
  )
  if (known.length > 0 && known[0] !== order[0]) setOrder(known)
  const question = draft && questionToShow(preview, draft.answered)
  const unavailable = choice !== undefined && choice.status !== 'ready'

  // A save that failed after the sheet closed is said on Profile
  const missed = failed && !open ? draft?.note : null
  const facts = now ? trainingDaysFacts(now, changed ? savedPreview?.exceptions : []) : null
  if (facts && missed) facts.lines.unshift(missed)

  const change = (next: Partial<Draft>) => {
    if (inFlight.current) return
    setFailed(false)
    setDraft((d) => d && { ...d, note: null, ...next })
  }

  return {
    loading: Boolean(userId) && now === undefined,
    /** Null without a program to change, or while it is paused. */
    facts,
    open: active,
    edit: () => {
      if (!savedDays) return
      // A save under way, or one that failed unseen, opens as it was left
      if (!inFlight.current && !failed) {
        setShown(undefined)
        setOrder([])
        setDraft({ days: [...savedDays], answered: [], note: null })
      }
      setOpen(true)
    },
    close: () => {
      setOpen(false)
      if (!inFlight.current) setFailed(false)
    },
    sheet: draft && {
      words: sheetWords({
        days: draft.days,
        order,
        preview,
        saved: savedPreview,
        pending: pending || unavailable,
        today: clock.today,
      }),
      question: question && { ...questionWords(question.conflict), answer: question.answer },
      /** Weeks answered before the question on screen. */
      earlier: draft.answered
        .filter((a) => a.conflict.id !== question?.conflict.id)
        .map((a) => a.conflict.week),
      saving,
      note: draft.note ?? (unavailable ? CANNOT_CHANGE : slow ? STILL_LOADING : null),
      retry: draft.note === NOT_SAVED,
    },
    toggle: (day: number) => {
      const days = draft && toggleDay(draft.days, day)
      if (days) change({ days, answered: [] })
      else change({ note: KEEP_ONE_DAY })
    },
    answer: (answer: ConflictChoice) => {
      if (draft && question)
        change({ answered: withAnswer(draft.answered, question.conflict, answer) })
    },
    /** Ask an earlier week again, and the ones after it. */
    reask: (week: number) => {
      const at = draft?.answered.findIndex((a) => a.conflict.week === week) ?? -1
      if (at >= 0) change({ answered: draft!.answered.slice(0, at) })
    },
    save: async () => {
      if (inFlight.current || !draft || !latest || !sameDays(latest.days, draft.days)) return
      const token = {}
      inFlight.current = token
      setSaving(true)
      setFailed(false)
      setDraft({ ...draft, note: null })
      const stop = (note: string) => {
        setFailed(true)
        setDraft((d) => d && { ...d, note })
      }
      try {
        const result = await save({
          ...clock,
          days: draft.days,
          answers: answers ?? [],
          fingerprint: latest.fingerprint,
        })
        if (inFlight.current !== token) return
        if (result.status === 'saved') {
          setChanged(true)
          setOpen(false)
        } else if (result.status === 'stale' || result.status === 'unanswered') {
          setFailed(true)
          setDraft({ ...draft, answered: [], note: PLAN_MOVED_ON })
        } else stop(CANNOT_CHANGE)
      } catch {
        if (inFlight.current === token) stop(NOT_SAVED)
      } finally {
        if (inFlight.current === token) {
          inFlight.current = null
          setSaving(false)
        }
      }
    },
  }
}

export type TrainingDaysState = ReturnType<typeof useTrainingDays>
export type TrainingDaysSheetState = NonNullable<TrainingDaysState['sheet']>
