/**
 * What the phone keeps about workout changes: a random name for itself, so the
 * server can tell two phones apart, and each change the server doesn't have yet.
 */
import { slotKey, type SlotRef } from '../convex/blockCompletion'
import type { Kept } from './draftSync'
import { createKeptValues, type KeptValues, type TextStorage } from './keptValues'

const DEVICE_KEY = 'workoutDevice'

export interface KeptDrafts extends Pick<KeptValues<Kept>, 'read' | 'keep' | 'forget'> {
  device(): Promise<string>
}

/** What a kept change belongs to: one athlete's copy of one workout. */
export const draftOf = (userId: string, templateId: string, slot: SlotRef | undefined) =>
  `${userId}:${templateId}:${slot ? slotKey(slot) : ''}`

/** `newId`: a random id for a phone that has none. */
export function createKeptDrafts(storage: TextStorage, newId: () => string): KeptDrafts {
  let device: Promise<string> | null = null
  const { read, keep, forget } = createKeptValues<Kept>(storage, 'workoutDraft')

  return {
    device: () =>
      (device ??= (async () => {
        const known = await storage.getItem(DEVICE_KEY).catch(() => null)
        if (known) return known
        const made = newId()
        await storage.setItem(DEVICE_KEY, made).catch(() => undefined)
        return made
      })()),
    read,
    keep,
    forget,
  }
}
