import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { withSent, type Kept, type SyncEvent, type Unsaved } from '../lib/draftSync'
import { draftOf } from '../lib/keptDrafts'
import { keptDrafts } from '../lib/keptDraftsStorage'
import type { EquipmentSetup } from '../lib/trainingEquipment'
import { athleteDayOf } from '../lib/trainingScreens'
import { isSame, placeKey, type Draft } from '../lib/workoutDraft'
import {
  editingStep,
  openEditing,
  startOf,
  toSave,
  type Editing,
  type EditingEvent,
} from '../lib/workoutEditing'
import { workoutStep, type WorkoutEvent } from '../lib/workoutScreenState'
import type { WorkoutSlot } from '../lib/workoutSlot'
import { useOfflineLine } from './useOffline'
import { useScreenFocused } from './useScreenFocused'
import { useSlow } from './useSlow'

/** After the last tap, before a run of them is saved. */
const SAVE_AFTER_MS = 600
/** A save this old didn't get through. Its answer still counts if it comes. */
const NO_ANSWER_MS = 10_000
/** Taps further apart than this are two changes, so two Undos. */
const RUN_ENDS_MS = 1500

/** What this phone kept of one visit's workout, once its storage has answered. */
interface Phone {
  visit: string
  device: string
  kept: Kept | null
}

interface Heading {
  to: EquipmentSetup
  /** What Home brings back from then on, when they ever chose it. */
  homeGear?: readonly string[]
}

const NOTHING_SENT = { visit: null, drafts: [] }

interface Open {
  visit: string
  editing: Editing
  /** The copy it is saved for. Kept while another place's plan loads. */
  slot: WorkoutSlot | null
}

/**
 * The workout as the athlete changes it: loads its plan and what was saved,
 * keeps every change on the phone until the server has it, and saves it. Null
 * while it loads; `isGone` when there is nothing to change here (the slot holds
 * another workout, or it is above the athlete's level).
 */
export function useWorkoutEditing({
  userId,
  templateId,
  slot,
  heldBy = slot,
  now,
  enabled,
}: {
  userId: string | undefined
  templateId: Id<'program_templates'> | undefined
  slot: WorkoutSlot | undefined
  /** The copy it turned out to be, when none was asked for: the phone keeps the changes under it. */
  heldBy?: WorkoutSlot
  now: Date
  /** Before a start. Turned off, the changes on screen are let go. */
  enabled: boolean
}) {
  const visit = enabled && userId && templateId ? draftOf(userId, templateId, heldBy) : null
  const [phone, setPhone] = useState<Phone | null>(null)
  const [state, setState] = useState<Open | null>(null)
  const editing = state && state.visit === visit ? state.editing : null
  /** A place asked for that the phone has no plan of yet. */
  const [heading, setHeading] = useState<Heading | null>(null)

  /** What was sent without an answer yet, kept with a newer change (`Kept`). */
  const sent = useRef<{ visit: string | null; drafts: Draft[] }>(NOTHING_SENT)
  /** Start took the changes along: nothing of this visit is kept or saved any more. */
  const isTaken = useRef(false)

  useEffect(() => {
    isTaken.current = false
    if (!visit) return
    let isOver = false
    void Promise.all([keptDrafts.device(), keptDrafts.read(visit)]).then(([device, kept]) => {
      if (!isOver) setPhone({ visit, device, kept })
    })
    return () => {
      isOver = true
      setPhone(null)
      sent.current = NOTHING_SENT
      setState(null)
      setHeading(null)
    }
  }, [visit])
  const ready = phone && phone.visit === visit ? phone : null

  const place = editing?.screen.draft.place ?? ready?.kept?.draft.place
  const args = templateId && { templateId, ...(slot && { slot }), ...athleteDayOf(now) }
  const server = useQuery(
    api.workoutDrafts.forWorkout,
    ready && args ? { ...args, ...(place && { place }) } : 'skip'
  )
  const there = useQuery(
    api.workoutDrafts.forWorkout,
    editing && heading && args ? { ...args, place: heading.to } : 'skip'
  )

  const dispatch = useCallback(
    (event: EditingEvent) =>
      setState((was) => {
        if (!was) return was
        const next = editingStep(was.editing, event)
        return next === was.editing ? was : { ...was, editing: next }
      }),
    []
  )
  const act = useCallback((event: WorkoutEvent) => dispatch({ type: 'DO', event }), [dispatch])
  const sync = useCallback((event: SyncEvent) => dispatch({ type: 'SYNC', event }), [dispatch])

  useEffect(() => {
    if (!server || !ready) return
    // A try from before this visit can still arrive, also the one made as it ended
    if (sent.current.visit !== ready.visit) {
      const { kept } = ready
      const drafts = kept ? withSent(kept.sent ?? [], kept.draft) : []
      sent.current = { visit: ready.visit, drafts }
    }
    setState((was) =>
      was && was.visit === ready.visit
        ? {
            ...was,
            slot: server.slot ?? was.slot,
            editing: editingStep(was.editing, { type: 'SERVER', server, device: ready.device }),
          }
        : {
            visit: ready.visit,
            slot: server.slot,
            editing: openEditing(server, ready.device, ready.kept),
          }
    )
  }, [server, ready])

  // Another place: its plan first, then the rows move to it. A time being typed is finished
  // first, or its first figure would count as the time
  const isTyping = editing?.screen.turn.is === 'typing'
  useEffect(() => {
    if (!there || !heading || !ready || isTyping) return
    dispatch({ type: 'SERVER', server: there, device: ready.device })
    act({ type: 'PLACE', ...heading })
    setHeading(null)
  }, [there, heading, ready, isTyping, dispatch, act])
  const places = editing?.workout.places
  const setPlace = useCallback(
    (to: EquipmentSetup, homeGear?: readonly string[]) => {
      if (places?.[placeKey(to)]) {
        setHeading(null)
        act({ type: 'PLACE', to, homeGear })
      } else setHeading({ to, homeGear })
    },
    [places, act]
  )

  // ── Saving ───────────────────────────────────────────────────────────────

  const saveDraft = useMutation(api.workoutDrafts.save)
  const savedSlot = (editing && state?.slot) ?? undefined
  const status = editing?.sync
  const send = useCallback(
    async ({ draft, planKey }: Unsaved, baseVersion: number) => {
      if (!templateId || !savedSlot || !ready) return null
      const { device } = ready
      return saveDraft({
        ...athleteDayOf(new Date()),
        templateId,
        slot: savedSlot,
        draft: draft as Parameters<typeof saveDraft>[0]['draft'],
        planKey,
        baseVersion,
        device,
      })
    },
    [templateId, savedSlot, ready, saveDraft]
  )

  const waiting = status?.is === 'waiting' && !editing?.isRepeat ? status.mine : null
  useEffect(() => {
    if (!waiting || !savedSlot) return
    const timer = setTimeout(() => sync({ type: 'SEND' }), SAVE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [waiting, savedSlot, sync])

  const sending = status?.is === 'sending' ? status.mine : null
  const base = useRef(0)
  base.current = status?.version ?? 0
  const latestSend = useRef(send)
  latestSend.current = send
  /** The save on its way. Resolves to the version it made, null when it didn't get through. */
  const onItsWay = useRef<Promise<number | null>>(Promise.resolve(null))
  useEffect(() => {
    if (!sending) return
    sent.current = { visit, drafts: withSent(sent.current.drafts, sending.draft) }
    // An answer can come after another workout opened here, and it says nothing about that one
    const hear = (event: SyncEvent) =>
      setState((was) => {
        if (!was || was.visit !== visit) return was
        return { ...was, editing: editingStep(was.editing, { type: 'SYNC', event }) }
      })
    const answering = latestSend.current(sending, base.current)
    onItsWay.current = answering.then(
      (answer) => (answer?.saved ? answer.version : null),
      () => null
    )
    answering
      .then((answer) => {
        if (!answer) return
        const { current } = sent
        const drafts = current.drafts.filter((one) => !isSame(one, sending.draft))
        if (current.visit === visit) sent.current = { visit, drafts }
        hear(
          answer.saved
            ? { type: 'STORED', sent: sending, version: answer.version }
            : { type: 'REFUSED', sent: sending }
        )
      })
      .catch(() => hear({ type: 'NO_ANSWER', sent: sending }))
  }, [sending, visit])
  // With no connection the app's own line says so, and the save goes out when it is back
  const offline = useOfflineLine()
  const isLate = useSlow(sending !== null && !offline, NO_ANSWER_MS)
  useEffect(() => {
    if (isLate && sending) sync({ type: 'NO_ANSWER', sent: sending })
  }, [isLate, sending, sync])

  // On the phone from the moment it is made, so closing the app loses nothing
  const unsaved = editing ? toSave(editing) : null
  const version = status?.version ?? 0
  const isOpen = editing !== null
  useEffect(() => {
    if (!visit || !isOpen || isTaken.current) return
    void (unsaved
      ? keptDrafts
          .keep(visit, {
            ...unsaved,
            version,
            sent: sent.current.visit === visit ? sent.current.drafts : [],
          })
          .catch(() => undefined)
      : keptDrafts.forget(visit).catch(() => undefined))
  }, [visit, isOpen, unsaved, version])

  // ── Leaving, and the end of a run of taps ────────────────────────────────

  const focused = useScreenFocused()
  useEffect(() => {
    if (focused) return
    // The other tabs show this workout too, so they get it now
    act({ type: 'SETTLE' })
    act({ type: 'CLOSE' })
    sync({ type: 'SEND' })
  }, [focused, act, sync])
  const queued = status?.is === 'sending' ? status.next : null
  // As the visit was last on screen: another workout can already be there when it ends
  const last = useRef({ visit, waiting, sending, queued, version, send })
  if (isOpen) last.current = { visit, waiting, sending, queued, version, send }
  const onScreen = useRef(visit)
  onScreen.current = visit
  useEffect(
    () => () => {
      const { current: left } = last
      // The same workout can open here again (a redo), with nothing of this visit
      last.current = { ...left, visit: null }
      // Turned off, the changes are let go
      if (isTaken.current || !visit || left.visit !== visit || !onScreen.current) return
      const isOf = (change: Unsaved) => (kept: Unsaved) => isSame(kept.draft, change.draft)
      const sendLast = async (change: Unsaved, base: number) => {
        const answer = await left.send(change, base)
        // The server has it, so Today doesn't have to ask
        if (answer?.saved) await keptDrafts.forget(visit, isOf(change))
      }
      const { waiting: mine, sending: sent, queued: next } = left
      if (mine) void sendLast(mine, left.version).catch(() => undefined)
      if (!sent) return
      void onItsWay.current
        .then(async (stored) => {
          // The phone keeps it for the next visit
          if (stored === null) return
          if (!next) return keptDrafts.forget(visit, isOf(sent))
          // Changed during that save, so it goes after it, unless a later visit changed it again
          const kept = await keptDrafts.read(visit)
          if (kept && isOf(next)(kept)) await sendLast(next, stored)
        })
        .catch(() => undefined)
    },
    [visit]
  )

  const { run, draft } = editing?.screen ?? {}
  useEffect(() => {
    if (!run || run === 'none') return
    const timer = setTimeout(() => act({ type: 'QUIET' }), RUN_ENDS_MS)
    return () => clearTimeout(timer)
  }, [run, draft, act])

  /** What Start sends: the wheel stops first, so it is the workout on screen. */
  const settled = useMemo(
    () =>
      editing && ready
        ? () => {
            const screen = workoutStep(editing.workout, editing.screen, { type: 'SETTLE' })
            act({ type: 'SETTLE' })
            return { ...startOf({ ...editing, screen }), device: ready.device }
          }
        : null,
    [editing, ready, act]
  )

  return {
    editing,
    isGone: server === null,
    /** The place being loaded, which the place sheet shows as chosen. */
    heading: heading?.to ?? null,
    /**
     * What Home brings back: the gear last ticked in this workout, also when that is
     * none, else what they saved. The server says none when nothing is saved.
     */
    homeGear:
      heading?.homeGear ??
      editing?.screen.draft.homeGear ??
      (server?.homeGear?.length ? server.homeGear : undefined),
    act,
    setPlace,
    retry: () => sync({ type: 'SEND' }),
    settled,
    /** The start took the changes along: the phone lets go of its copy, before the screen moves on. */
    onStarted: () => {
      isTaken.current = true
      if (visit) void keptDrafts.forget(visit).catch(() => undefined)
    },
  }
}
