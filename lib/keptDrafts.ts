/**
 * What the phone keeps about workout changes: a random name for itself, so the
 * server can tell two phones apart, and each change the server doesn't have yet.
 */
import { slotKey, type SlotRef } from '../convex/blockCompletion'
import type { Kept } from './draftSync'

interface TextStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

const DEVICE_KEY = 'workoutDevice'
/** The phone's own storage takes values up to 2,048 bytes, and a draft can be longer. */
const PART = 1500

export interface KeptDrafts {
  device(): Promise<string>
  read(workout: string): Promise<Kept | null>
  keep(workout: string, draft: Kept): Promise<void>
  /** `only`: just while what is kept is still this. */
  forget(workout: string, only?: (kept: Kept) => boolean): Promise<void>
}

/** What a kept change belongs to: one athlete's copy of one workout. */
export const draftOf = (userId: string, templateId: string, slot: SlotRef | undefined) =>
  `${userId}:${templateId}:${slot ? slotKey(slot) : ''}`

const draftKey = (workout: string) => `workoutDraft.${workout.replace(/[^\w.-]/g, '_')}`
/** A draft has two places. The new one is written beside the old one, which stays until it is whole. */
type Side = 'a' | 'b'
const partKey = (workout: string, side: Side, i: number) => `${draftKey(workout)}.${side}${i}`

/** `newId`: a random id for a phone that has none. */
export function createKeptDrafts(storage: TextStorage, newId: () => string): KeptDrafts {
  let device: Promise<string> | null = null
  // One at a time, so a quick keep and forget end in that order
  let queue: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const done = queue.then(work, work)
    queue = done.catch(() => undefined)
    return done
  }

  /** Which side holds the draft, and in how many parts: `a2`. */
  const marked = async (workout: string) => {
    const [, side, parts] =
      /^([ab])(\d+)$/.exec((await storage.getItem(draftKey(workout))) ?? '') ?? []
    return side ? { side: side as Side, parts: Number(parts) } : null
  }

  /** Also what a write cut short left there. From the last part, so another cut leaves no gap. */
  const clear = async (workout: string, side: Side) => {
    let parts = 0
    while ((await storage.getItem(partKey(workout, side, parts))) !== null) parts++
    while (parts > 0) await storage.removeItem(partKey(workout, side, --parts))
  }

  /** What storage didn't take, kept for as long as the app is open. */
  const unwritten = new Map<string, Kept>()

  const read = async (workout: string) => {
    const here = unwritten.get(workout)
    if (here) return here
    try {
      const mark = await marked(workout)
      if (!mark) return null
      const text = await Promise.all(
        Array.from({ length: mark.parts }, (_, i) =>
          storage.getItem(partKey(workout, mark.side, i))
        )
      )
      // The rest can still read as a draft, only not as the athlete's
      if (text.includes(null)) return null
      return JSON.parse(text.join('')) as Kept
    } catch {
      return null
    }
  }

  const forget = async (workout: string) => {
    unwritten.delete(workout)
    await storage.removeItem(draftKey(workout))
    await clear(workout, 'a')
    await clear(workout, 'b')
  }

  return {
    device: () =>
      (device ??= (async () => {
        const known = await storage.getItem(DEVICE_KEY).catch(() => null)
        if (known) return known
        const made = newId()
        await storage.setItem(DEVICE_KEY, made).catch(() => undefined)
        return made
      })()),
    read: (workout) => inTurn(() => read(workout)),
    keep: (workout, draft) =>
      inTurn(async () => {
        unwritten.set(workout, draft)
        const old = (await marked(workout))?.side ?? 'b'
        const side = old === 'a' ? 'b' : 'a'
        await clear(workout, side)
        // Letters outside plain English are written as codes, so a letter is a byte
        const text = JSON.stringify(draft).replace(
          /[\u0080-\uffff]/g,
          (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`
        )
        const parts = Math.ceil(text.length / PART)
        for (let i = 0; i < parts; i++) {
          await storage.setItem(partKey(workout, side, i), text.slice(i * PART, (i + 1) * PART))
        }
        // Only a whole draft takes over from the old one
        await storage.setItem(draftKey(workout), `${side}${parts}`)
        unwritten.delete(workout)
        await clear(workout, old)
      }),
    // Looked at and let go in one turn, so a change kept in between stays
    forget: (workout, only) =>
      inTurn(async () => {
        const kept = only ? await read(workout) : null
        if (!only || (kept && only(kept))) await forget(workout)
      }),
  }
}
