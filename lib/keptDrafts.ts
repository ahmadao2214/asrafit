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
  forget(workout: string): Promise<void>
}

/** What a kept change belongs to: one athlete's copy of one workout. */
export const draftOf = (userId: string, templateId: string, slot: SlotRef | undefined) =>
  `${userId}:${templateId}:${slot ? slotKey(slot) : ''}`

const draftKey = (workout: string) => `workoutDraft.${workout.replace(/[^\w.-]/g, '_')}`
const partKey = (workout: string, i: number) => `${draftKey(workout)}.${i}`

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

  const forget = async (workout: string) => {
    const parts = Number(await storage.getItem(draftKey(workout))) || 0
    await storage.removeItem(draftKey(workout))
    for (let i = 0; i < parts; i++) await storage.removeItem(partKey(workout, i))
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
    read: (workout) =>
      inTurn(async () => {
        try {
          const parts = Number(await storage.getItem(draftKey(workout))) || 0
          if (parts === 0) return null
          const text = await Promise.all(
            Array.from({ length: parts }, (_, i) => storage.getItem(partKey(workout, i)))
          )
          // The rest can still read as a draft, only not as the athlete's
          if (text.includes(null)) return null
          return JSON.parse(text.join('')) as Kept
        } catch {
          return null
        }
      }),
    keep: (workout, draft) =>
      inTurn(async () => {
        await forget(workout)
        // Letters outside plain English are written as codes, so a letter is a byte
        const text = JSON.stringify(draft).replace(
          /[\u0080-\uffff]/g,
          (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`
        )
        const parts = Math.ceil(text.length / PART)
        for (let i = 0; i < parts; i++) {
          await storage.setItem(partKey(workout, i), text.slice(i * PART, (i + 1) * PART))
        }
        // Last, so a half-written draft is never read
        await storage.setItem(draftKey(workout), String(parts))
      }),
    forget: (workout) => inTurn(() => forget(workout)),
  }
}
