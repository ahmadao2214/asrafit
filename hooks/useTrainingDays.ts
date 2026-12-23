import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import {
  CANNOT_CHANGE,
  NOT_SAVED,
  STILL_SAVING,
  TRY_AGAIN,
  chosenDays,
  keepMoves,
  sameDays,
  startMoved,
  startsLine,
  toggleDay,
  trainingDaysValue,
  type TrainingDaysPreview,
} from '../lib/trainingDaysSheet'
import { localDayArgs } from '../lib/weeksOnPlan'
import { useCurrentDate } from './useCurrentDate'

/** How long a save takes before the sheet says so. */
const SLOW_MS = 5000

/** A choice being made in the sheet. */
interface Draft {
  days: number[]
  note: string | null
}

/**
 * The athlete's training days, and the sheet that changes them (#266). The
 * server previews every choice; the save sends back the preview's fingerprint,
 * so it never starts on another date than the one shown. A save still under
 * way goes on when the sheet closes, and Profile's row says so if it fails.
 * All of it belongs to one account: another one signing in drops it.
 */
export function useTrainingDays(userId: string | undefined) {
  const clock = localDayArgs(useCurrentDate())
  const live = useQuery(api.trainingDaysChange.getTrainingDays, userId ? clock : 'skip')
  // A new day is a new question to the server. Until it answers, Profile keeps
  // yesterday's days, so the page and its open sheets stay.
  const [kept, setKept] = useState<{ userId?: string; now?: typeof live }>({})
  if (live !== undefined && (live !== kept.now || userId !== kept.userId))
    setKept({ userId, now: live })
  const now = live === undefined && kept.userId === userId ? kept.now : live
  const saveDays = useMutation(api.trainingDaysChange.saveTrainingDays)

  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  /** The save under way: the start on screen when it was tapped, and if the server has it. */
  const inFlight = useRef<{ start: string | null; sent: boolean } | null>(null)

  useEffect(() => {
    inFlight.current = null
    setOpen(false)
    setDraft(null)
    setSaving(false)
    setFailed(false)
  }, [userId])

  // Nothing left to change: it must not open by itself when a program is back
  useEffect(() => {
    if (now !== null) return
    setOpen(false)
    setFailed(false)
    // Nor may a save that hasn't gone yet go to that program
    if (!inFlight.current || inFlight.current.sent) return
    inFlight.current = null
    setSaving(false)
  }, [now])

  const savedDays = now ? chosenDays(now) : null
  const changed = Boolean(draft && savedDays && !sameDays(draft.days, savedDays))
  const choice = useQuery(
    api.trainingDaysChange.previewTrainingDays,
    userId && draft && savedDays && (open || saving) ? { ...clock, days: draft.days } : 'skip'
  )
  // A refused save returns the plan as it is, which a subscription can miss:
  // it isn't told that the day changed on the server
  const [refused, setRefused] = useState<{
    was: TrainingDaysPreview
    now: TrainingDaysPreview
  }>()
  const told = choice?.status === 'ready' ? choice.preview : undefined
  const preview = told && told === refused?.was ? refused.now : told
  const unavailable = choice !== undefined && choice.status !== 'ready'

  // The start stays on screen while the next choice loads
  const [start, setStart] = useState<string | null>()
  if (preview && preview.firstWeek.startDate !== start) setStart(preview.firstWeek.startDate)

  // Days already saved start when they were saved to, not when a new save would
  const lineStart = changed ? start : now?.waiting.at(-1)?.startDate

  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (!saving) return
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [saving])

  const send = async (
    token: NonNullable<typeof inFlight.current>,
    days: number[],
    shown: TrainingDaysPreview
  ) => {
    const seen = token.start
    const stop = (note: string | null) => {
      if (inFlight.current !== token) return
      inFlight.current = null
      setSaving(false)
      setFailed(note !== null)
      setDraft((d) => d && { ...d, note })
    }
    if (shown.firstWeek.startDate !== seen) return stop(startMoved(shown.firstWeek.startDate))
    try {
      let latest = shown
      // A preview leaves out what is already answered, so the answers add up
      const answers: ReturnType<typeof keepMoves> = []
      // The plan can change without changing anything the sheet shows, so then
      // it is sent again as it is now
      for (let tries = 0; tries < 2; tries++) {
        const { fingerprint } = latest
        answers.push(...keepMoves(latest))
        const result = await saveDays({ ...clock, days, answers: [...answers], fingerprint })
        if (inFlight.current !== token) return
        if (result.status === 'saved') {
          setOpen(false)
          return stop(null)
        }
        if (result.status !== 'stale' && result.status !== 'unanswered') return stop(CANNOT_CHANGE)
        latest = result.preview
        if (told) setRefused({ was: told, now: latest })
        const { startDate } = latest.firstWeek
        if (startDate !== seen) return stop(startMoved(startDate))
      }
      stop(TRY_AGAIN)
    } catch {
      stop(NOT_SAVED)
    }
  }

  // Save can be tapped before the preview of the last tap is here. It goes then.
  useEffect(() => {
    const token = inFlight.current
    if (!saving || !draft || !token || token.sent || !(preview || unavailable)) return
    token.sent = true
    if (preview) void send(token, draft.days, preview)
    else {
      inFlight.current = null
      setSaving(false)
      setFailed(true)
    }
  })

  const missed = open ? null : failed ? 'Not saved' : saving ? 'Saving…' : null

  return {
    loading: Boolean(userId) && now === undefined,
    /** Profile's row. Null without a program to change, or while it is paused. */
    value: now ? (missed ?? trainingDaysValue(now)) : null,
    open: Boolean(userId && open && draft && savedDays),
    edit: () => {
      if (!savedDays) return
      // A save under way, or one that failed unseen, opens as it was left
      if (!inFlight.current && !failed) {
        setStart(undefined)
        setDraft({ days: [...savedDays], note: null })
      }
      setOpen(true)
    },
    close: () => {
      setOpen(false)
      if (!inFlight.current) setFailed(false)
    },
    sheet: draft && {
      days: draft.days,
      /** Null while there is nothing new to start. */
      line: lineStart !== undefined ? startsLine(lineStart) : null,
      // Not before the first start is on screen
      canSave: changed && !unavailable && start !== undefined,
      saving,
      note: draft.note ?? (unavailable ? CANNOT_CHANGE : saving && slow ? STILL_SAVING : null),
    },
    toggle: (day: number) => {
      if (inFlight.current) return
      setFailed(false)
      setDraft((d) => d && { days: toggleDay(d.days, day), note: null })
    },
    save: () => {
      if (inFlight.current || !changed || start === undefined) return
      inFlight.current = { start, sent: false }
      setSaving(true)
      setFailed(false)
      setDraft((d) => d && { ...d, note: null })
    },
  }
}

export type TrainingDaysState = ReturnType<typeof useTrainingDays>
export type TrainingDaysSheetState = NonNullable<TrainingDaysState['sheet']>
