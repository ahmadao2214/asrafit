import { APP_NAME } from './appName'

/**
 * The athlete's permission for an outside AI assistant to read and change
 * their program through the MCP connector. The app shows the disclosure below
 * and the server checks the saved answer before every read and write.
 *
 * Change the version whenever the connector shares something new or the
 * disclosure's meaning changes: an older answer then no longer counts, and the
 * athlete is asked again. `.2` ended every yes from before access was limited
 * to adults.
 */
export const ASSISTANT_ACCESS_VERSION = '2026-12-16.3'

/** The last answer. Nothing else about an assistant is kept. */
export type AssistantAccess = { version: string; allowedAt: number; revokedAt?: number }

/** True only for a yes to the current disclosure that hasn't been taken back. */
export function assistantAccessAllowed(access: AssistantAccess | null | undefined): boolean {
  return !!access && access.version === ASSISTANT_ACCESS_VERSION && access.revokedAt === undefined
}

/** Where an athlete's age group is saved. `unknown`: old rows can hold retired values. */
export type AssistantAgeRecords = {
  programAgeGroup: unknown
  /** From the intake the program links to, only if it is the athlete's own. */
  intakeAgeGroup: unknown
  termsAcceptedAt?: number
  /** Set with `termsAcceptedAt` when the athlete accepted the terms as 14–17. */
  guardianConsentAcknowledgedAt?: number
}

const isAdult = (ageGroup: unknown) => ageGroup === '18-35' || ageGroup === '36+'

/**
 * Assistant access is for adults during the pilot. Every record has to say
 * adult: a missing, retired ("18+") or disagreeing one counts as not adult.
 */
export function assistantAgeEligible(records: AssistantAgeRecords): boolean {
  const { termsAcceptedAt, guardianConsentAcknowledgedAt } = records
  // An adult's later acceptance moves only termsAcceptedAt, so this is the last answer
  const lastAcceptedAsYouth =
    guardianConsentAcknowledgedAt !== undefined &&
    guardianConsentAcknowledgedAt >= (termsAcceptedAt ?? 0)
  return isAdult(records.programAgeGroup) && isAdult(records.intakeAgeGroup) && !lastAcceptedAsYouth
}

/** What the athlete reads before allowing access. Keep it true of convex/chatHands.ts. */
export const ASSISTANT_DISCLOSURE = [
  {
    id: 'reads',
    heading: 'What it can read',
    body: 'Your training phase, week and day, skill level and sport category. Your workouts: the exercises, their order, and which ones you’ve started or finished. It can’t read sets, reps, weights or your maxes.',
  },
  {
    id: 'changes',
    heading: 'What it can change',
    body: 'The order of today’s exercises, and which days two workouts fall on. It’s told to show you each change and wait for your yes.',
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
