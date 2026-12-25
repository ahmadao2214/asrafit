/** Values of any length in the phone's own storage, which takes only short ones. */
export interface TextStorage {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
}

/** The phone's own storage takes values up to 2,048 bytes. */
const PART = 1500

/** A value has two places. The new one is written beside the old one, which stays until it is whole. */
type Side = 'a' | 'b'

export interface KeptValues<T> {
  read(name: string): Promise<T | null>
  keep(name: string, value: T): Promise<void>
  /** `only`: just while what is kept is still this. */
  forget(name: string, only?: (kept: T) => boolean): Promise<void>
  /**
   * Read and written in one turn, so nothing kept in between is lost. Null lets go of it. While
   * storage can't be read the change waits in memory: what is there is never written over unseen.
   */
  change(name: string, next: (kept: T | null) => T | null): Promise<void>
  /** Held in memory, because storage hasn't taken it. */
  isUnwritten(name: string): boolean
}

/** The key that says where a value is. The names of its parts start with it. */
export const keptKey = (prefix: string, name: string) =>
  `${prefix}.${name.replace(/[^\w.-]/g, '_')}`

export function createKeptValues<T>(storage: TextStorage, prefix: string): KeptValues<T> {
  const keyOf = (name: string) => keptKey(prefix, name)
  const partKey = (name: string, side: Side, i: number) => `${keyOf(name)}.${side}${i}`
  // One at a time, so a quick keep and forget end in that order
  let queue: Promise<unknown> = Promise.resolve()
  const inTurn = <R>(work: () => Promise<R>): Promise<R> => {
    const done = queue.then(work, work)
    queue = done.catch(() => undefined)
    return done
  }

  /** Which side holds the value, and in how many parts: `a2`. */
  const marked = async (name: string) => {
    const [, side, parts] = /^([ab])(\d+)$/.exec((await storage.getItem(keyOf(name))) ?? '') ?? []
    return side ? { side: side as Side, parts: Number(parts) } : null
  }

  /** Also what a write cut short left there. From the last part, so another cut leaves no gap. */
  const clear = async (name: string, side: Side) => {
    let parts = 0
    while (typeof (await storage.getItem(partKey(name, side, parts))) === 'string') parts++
    while (parts > 0) await storage.removeItem(partKey(name, side, --parts))
  }

  /** What storage didn't take, kept for as long as the app is open. */
  const unwritten = new Map<string, T>()

  /** The changes made while storage couldn't be read, in order. */
  const waiting = new Map<string, ((kept: T | null) => T | null)[]>()

  /** What is kept. Rejects when storage can't say. */
  const look = async (name: string) => {
    const here = unwritten.get(name)
    if (here) return here
    const mark = await marked(name)
    if (!mark) return null
    const text = await Promise.all(
      Array.from({ length: mark.parts }, (_, i) => storage.getItem(partKey(name, mark.side, i)))
    )
    // The rest can still read as a value, only not as the athlete's
    if (text.some((part) => typeof part !== 'string')) return null
    try {
      return JSON.parse(text.join('')) as T
    } catch {
      return null
    }
  }
  const withWaiting = (name: string, kept: T | null) =>
    (waiting.get(name) ?? []).reduce((value, next) => next(value), kept)

  const read = async (name: string) => withWaiting(name, await look(name).catch(() => null))

  const forget = async (name: string) => {
    unwritten.delete(name)
    waiting.delete(name)
    await storage.removeItem(keyOf(name))
    await clear(name, 'a')
    await clear(name, 'b')
  }

  const keep = async (name: string, value: T) => {
    unwritten.set(name, value)
    waiting.delete(name)
    const old = (await marked(name))?.side ?? 'b'
    const side = old === 'a' ? 'b' : 'a'
    await clear(name, side)
    // Letters outside plain English are written as codes, so a letter is a byte
    const text = JSON.stringify(value).replace(
      /[\u0080-\uffff]/g,
      (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, '0')}`
    )
    const parts = Math.ceil(text.length / PART)
    for (let i = 0; i < parts; i++) {
      await storage.setItem(partKey(name, side, i), text.slice(i * PART, (i + 1) * PART))
    }
    // Only a whole value takes over from the old one
    await storage.setItem(keyOf(name), `${side}${parts}`)
    unwritten.delete(name)
    await clear(name, old)
  }

  return {
    read: (name) => inTurn(() => read(name)),
    keep: (name, value) => inTurn(() => keep(name, value)),
    change: (name, next) =>
      inTurn(async () => {
        let kept: T | null
        try {
          kept = await look(name)
        } catch (error) {
          waiting.set(name, [...(waiting.get(name) ?? []), next])
          throw error
        }
        const value = next(withWaiting(name, kept))
        if (value === null) await forget(name)
        else if (value !== kept) await keep(name, value)
      }),
    // Looked at and let go in one turn, so a change kept in between stays
    forget: (name, only) =>
      inTurn(async () => {
        const kept = only ? await read(name) : null
        if (!only || (kept && only(kept))) await forget(name)
      }),
    isUnwritten: (name) => unwritten.has(name) || waiting.has(name),
  }
}
