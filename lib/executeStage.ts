/**
 * What the athlete is doing on Execute, on top of the session itself: one value,
 * so two of them can't be true at once.
 *
 * `edit` is changing the workout's exercises: from the queue, or from Finish
 * while a change is still saving, and back to the queue.
 *
 * `leaving` lasts from "Pause and exit" (or Back from the warm-up, or Finish
 * later) until the pause saves or fails. The pause already carries the log, so
 * nothing may be logged and the athlete can't step back in: only `stay`, sent
 * when the pause fails, ends it. Before this was a state, "Keep going" closed
 * the dialog under a pause still on its way, and the next set was lost.
 */
export type ExecuteStage = 'lift' | 'queue' | 'edit' | 'info' | 'askPause' | 'leaving'

export type ExecuteEvent =
  | 'openQueue'
  | 'openEdit'
  | 'openInfo'
  | 'askPause'
  | 'close'
  | 'leave'
  | 'stay'

const MOVES: Record<ExecuteStage, Partial<Record<ExecuteEvent, ExecuteStage>>> = {
  lift: {
    openQueue: 'queue',
    openEdit: 'edit',
    openInfo: 'info',
    askPause: 'askPause',
    leave: 'leaving',
  },
  queue: { close: 'lift', openEdit: 'edit' },
  edit: { close: 'queue' },
  info: { close: 'lift' },
  askPause: { close: 'lift', leave: 'leaving' },
  leaving: { stay: 'lift' },
}

/** The stage after an event. An event the stage doesn't take changes nothing. */
export const nextExecuteStage = (stage: ExecuteStage, event: ExecuteEvent): ExecuteStage =>
  MOVES[stage][event] ?? stage
