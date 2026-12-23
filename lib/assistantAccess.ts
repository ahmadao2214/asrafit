import { APP_NAME } from './appName'

/**
 * The athlete's permission for an outside AI assistant to read and change
 * their program through the MCP connector. The app shows the disclosure below
 * and the server checks the saved answer before every read and write.
 *
 * Change the version whenever the connector shares something new or the
 * disclosure's meaning changes: an older answer then no longer counts, and the
 * athlete is asked again.
 */
export const ASSISTANT_ACCESS_VERSION = '2026-12-22.1'

/** The last answer. Nothing else about an assistant is kept. */
export type AssistantAccess = { version: string; allowedAt: number; revokedAt?: number }

/** True only for a yes to the current disclosure that hasn't been taken back. */
export function assistantAccessAllowed(access: AssistantAccess | null | undefined): boolean {
  return !!access && access.version === ASSISTANT_ACCESS_VERSION && access.revokedAt === undefined
}

/** What the athlete reads before allowing access. Keep it true of the tools in convex/mcpProtocol.ts. */
export const ASSISTANT_DISCLOSURE = [
  {
    id: 'reads',
    heading: 'What it can read',
    body: 'Your plan: sport, level, season start, training days, equipment, and every workout’s date, exercises, sets, reps and weights. Your training record: your maxes, your finished workouts, and the reps, weight, time and effort you logged. It can’t read notes you typed, your gender or your age group.',
  },
  {
    id: 'changes',
    heading: 'What it can change',
    body: 'Your training days, which day a workout is on, today’s workout, the order of exercises, and your equipment. It’s told to show you each change and wait for your yes. It can’t log sets, save a max or start a workout.',
  },
  {
    id: 'recipient',
    heading: 'Who receives it',
    body: 'The company behind the assistant you connect, such as Anthropic for Claude or OpenAI for ChatGPT. It gets your account ID when you connect. Check the sign-in screen for any other details it may get, like your name, email or profile photo. Its privacy policy covers what it keeps.',
  },
  {
    id: 'stop',
    heading: 'How to stop',
    body: `Turn this off in App settings and ${APP_NAME} refuses every read and change. Turning it back on lets in any assistant that’s still signed in, so remove ones you don’t use in their own settings.`,
  },
] as const
