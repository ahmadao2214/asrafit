import { ConvexError } from 'convex/values'

/**
 * The text a feedback sheet shows when a submit fails.
 *
 * The server says why it refused with a ConvexError carrying a string (the
 * hourly limit, an empty field). Production only passes a ConvexError's data
 * to the app; any other error arrives as Convex's raw "Server Error" text,
 * which the athlete should never read, so it becomes the sheet's own fallback.
 */
export function feedbackErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ConvexError)) return fallback
  const data: unknown = error.data
  if (typeof data !== 'string') return fallback
  // Convex can hand string data across JSON-encoded
  const text = decodeQuoted(data).trim()
  return text.length > 0 ? text : fallback
}

function decodeQuoted(data: string): string {
  if (data.length < 2 || !data.startsWith('"') || !data.endsWith('"')) return data
  try {
    const parsed: unknown = JSON.parse(data)
    return typeof parsed === 'string' ? parsed : data
  } catch {
    return data
  }
}
