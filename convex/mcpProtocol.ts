/**
 * The MCP surface a chat client (Claude, ChatGPT) talks to.
 *
 * Plain JSON-RPC over Streamable HTTP, stateless: every POST carries one
 * message and gets one JSON response. No Convex imports here, so the protocol
 * can be tested without a database. `convex/http.ts` supplies `callTool`.
 */
import { HOME_GEAR } from '../lib/trainingEquipment'

export const SERVER_INFO = { name: 'asrafit', version: '0.2.0' } as const

/** Newest first. A client asking for a version not listed gets the newest. */
export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'] as const

export const INSTRUCTIONS = [
  "AsraFit is the athlete's own training program. The app built it from intake, and it stays the coach.",
  'State a phase, week, day, workout, or exercise only when a tool returned it in this turn. Never guess one.',
  'The app calls the phases Build (GPP), Train (SPP) and Sharpen (SSP). Use those names with the athlete.',
  'Sets, reps, target weights and maxes come from the app. Report them as returned; do not work out your own. All weights are in pounds.',
  'If a tool says assistant access is off, tell the athlete where to turn it on and stop. Do not call another tool until they say it is on.',
  'If read_program returns no program, say intake is not finished and stop. Do not invent a program.',
  'To change anything: call the preview tool, show the athlete what it returned, and wait for a clear yes.',
  'Call the matching commit tool with the same arguments, version unchanged, and accepted: true only after that yes. If it returns stale, something changed since: preview again and show the new result. Any other reason means nothing was saved: say so.',
  'Dates and weekdays come from the tools. Do not work out which date a weekday falls on; read_schedule lists them.',
  'These stay in the app: logging sets, saving a max, starting or finishing a workout, changing sets, reps or weights, easier or harder versions, skill level, phase, and the check-in.',
].join('\n')

const phase = { type: 'string', enum: ['GPP', 'SPP', 'SSP'] } as const
const slot = {
  type: 'object',
  properties: {
    phase,
    week: { type: 'integer', minimum: 1, description: 'Week of the phase, starting at 1' },
    day: { type: 'integer', minimum: 1, description: 'Training day of the week, starting at 1' },
  },
  required: ['phase', 'week', 'day'],
  additionalProperties: false,
} as const

/** Optional on a read. Without them a read uses the UTC day. */
const day = {
  today: { type: 'string', description: "Athlete's local date (YYYY-MM-DD), if known." },
  timezoneOffsetMinutes: {
    type: 'integer',
    description:
      'UTC minus local time in minutes (480 for UTC−8). Supply when known so dates match the app.',
  },
} as const

const range = {
  from: { type: 'string', description: 'First date (YYYY-MM-DD)' },
  to: { type: 'string', description: 'Last date (YYYY-MM-DD), included' },
} as const

/** Required on a change that depends on today: the server never assumes UTC. */
const timezone = {
  timezoneOffsetMinutes: {
    type: 'integer',
    minimum: -840,
    maximum: 720,
    description:
      "UTC minus the athlete's local time, in minutes (480 for UTC−8, -120 for UTC+2). Ask for their time zone or city if you don't know it; never guess.",
  },
} as const

const reorder = {
  sessionId: { type: 'string' },
  slot,
  exerciseOrder: { type: 'array', items: { type: 'integer', minimum: 0 } },
  ...day,
} as const

const trainingDays = {
  days: {
    type: 'array',
    items: {
      type: 'string',
      enum: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
    },
    minItems: 1,
    maxItems: 7,
    description: 'Every weekday the athlete wants to train, not only the ones that change',
  },
  answers: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string', description: "The question's id" },
        answer: { type: 'string', enum: ['keep', 'plan'] },
      },
      required: ['id', 'answer'],
      additionalProperties: false,
    },
    description: "The athlete's answers to the preview's questions",
  },
} as const

const equipment = {
  setup: { type: 'string', enum: ['gym', 'home', 'bodyweight'] },
  gear: {
    type: 'array',
    items: { type: 'string', enum: HOME_GEAR },
    description: 'All the gear the athlete has, for home only',
  },
} as const

/** What a save takes beside its preview's arguments. */
const agreed = {
  version: { type: 'string', description: 'From the preview the athlete said yes to' },
  accepted: { type: 'boolean', description: "true only after the athlete's yes to that preview" },
} as const

const read = { readOnlyHint: true, destructiveHint: false, openWorldHint: false } as const
const write = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const

type Tool = {
  name: `${'read' | 'preview' | 'commit'}_${string}`
  title: string
  description: string
  inputSchema: {
    type: 'object'
    properties: object
    required?: readonly string[]
    additionalProperties: false
  }
  annotations: object
}

/**
 * The one list of tools. `convex/http.ts` maps each name to its function, and
 * a call passes on only the arguments named here.
 */
export const TOOLS = [
  {
    name: 'read_program',
    title: 'Read program',
    description:
      "The athlete's plan: sport, skill level, current phase, week and day, weeks per phase, unlocked phases, season start, training days (newTrainingDays: ones already chosen that start later; startsOn is null when that is with the next phase), equipment, and their maxes for the main lifts. checkInDue: true means the phase is finished and the athlete has to do the check-in in the app before the next one opens. Returns program: null when intake is not finished.",
    inputSchema: { type: 'object', properties: day, additionalProperties: false },
    annotations: read,
  },
  {
    name: 'read_today',
    title: "Read today's workout",
    description:
      "Today's workout as the app shows it: name, slot, minutes, equipment, the warm-up (always done first, in this order), and the main exercises in the athlete's current order, each with sets, reps and target weight. targetWeightLb is null when the exercise has none or the athlete has no max for it; the athlete then picks a weight by effort. targetWeightIsEstimate: true means the app guessed it from a related lift's max: say about, and that it is a starting point to adjust. weightIsEachHand: true means it is the weight of each of two dumbbells. repsRange, when set, replaces reps: any number from least to most, chosen by effort, because the weight is not the planned one or there is none. plannedWeightLb, when set, is the weight the plan wants and the athlete doesn't own; targetWeightLb is the one of theirs to use. equipmentChange, when set, says which exercise the athlete lacks gear or the right weights for (reason): replaced: true means this one stands in for it, false means it does not. Present the warm-up and the main exercises as separate groups. status is in_progress when a workout was already started (it stays today's workout even if its calendar slot was swapped since), not_started, finished (already done today: say so, do not offer it again), or none on a day with no workout (read_schedule has the next one). Each main exercise has an index: a fixed id for that exercise in this workout, not its position. A reorder lists those indexes. sessionId is set only when status is in_progress; a reorder then needs it instead of the slot.",
    inputSchema: { type: 'object', properties: day, additionalProperties: false },
    annotations: read,
  },
  {
    name: 'read_day',
    title: 'Read a day',
    description:
      'The workout on one slot of the plan (phase, week, day; week and day start at 1), with its date, and the same details as read_today. It includes any swap or move already saved. A finished workout also has logged: the sets the athlete recorded for each lift. status is not_started, in_progress, finished, or none for a slot with no workout. locked: true means that phase is not unlocked yet; say so and do not describe it.',
    inputSchema: {
      type: 'object',
      properties: { slot, ...day },
      required: ['slot'],
      additionalProperties: false,
    },
    annotations: read,
  },
  {
    name: 'read_schedule',
    title: 'Read the schedule',
    description:
      'The plan by date, up to 6 weeks a call: each workout with its name, slot, minutes and status. Leave out from and to for the next two weeks. canMove is null when the workout has to stay; otherwise preview_move takes any date from canMove.from on, in any week or month. locked: true means that phase is not unlocked yet; say so and do not describe it. A date not listed is a rest day. reason: bad_dates means a date that does not exist, or from is after to.',
    inputSchema: {
      type: 'object',
      properties: { ...range, ...day },
      additionalProperties: false,
    },
    annotations: read,
  },
  {
    name: 'read_history',
    title: 'Read past workouts',
    description:
      'Finished workouts by date, newest first, up to 12 weeks a call, with the sets, reps, weight and effort (rpe, out of 10) the athlete logged for each lift. Leave out from and to for the last four weeks. reason: bad_dates means a date that does not exist, or from is after to. A lift with no sets was not logged. finishedInPlan and weeksOnPlan count the whole plan: weeksOnPlan is the streak the athlete sees: weeks in a row with a workout on at least half the planned days. One short week does not end it, and two in a row do.',
    inputSchema: {
      type: 'object',
      properties: { ...range, ...day },
      additionalProperties: false,
    },
    annotations: read,
  },
  {
    name: 'read_exercise',
    title: 'Read form tips',
    description:
      "The app's own form tips for one exercise. Take exerciseId from another tool's answer.",
    inputSchema: {
      type: 'object',
      properties: { exerciseId: { type: 'string' } },
      required: ['exerciseId'],
      additionalProperties: false,
    },
    annotations: read,
  },
  {
    name: 'preview_reorder',
    title: 'Preview a reorder',
    description:
      "Shows a workout with its main exercises in a new order. Name the workout by sessionId (from read_today) when it is in progress, or by slot when it hasn't started; never both. exerciseOrder lists the index of every main exercise from read_today or read_day, each exactly once, in the new order; copy the indexes, do not renumber them. The warm-up does not move and is not listed. Changes nothing. valid: false gives a reason: bad_order (expectedIndexes lists the indexes it must contain), session_or_slot, no_session, in_progress (use its sessionId), completed, locked, empty_slot or no_program. Otherwise show the result and ask the athlete to accept. Pass version to commit_reorder unchanged.",
    inputSchema: {
      type: 'object',
      properties: reorder,
      required: ['exerciseOrder'],
      additionalProperties: false,
    },
    annotations: read,
  },
  {
    name: 'commit_reorder',
    title: 'Save a reorder',
    description:
      'Saves the main-exercise order the athlete accepted. Pass the same arguments and the version from preview_reorder. A workout not started yet opens in this order in the app, where the athlete can still drag it; moving another workout into that slot later drops the order.',
    inputSchema: {
      type: 'object',
      properties: { ...reorder, ...agreed },
      required: ['exerciseOrder', 'version', 'accepted'],
      additionalProperties: false,
    },
    annotations: write,
  },
  {
    name: 'preview_swap',
    title: 'Preview a swap',
    description:
      'Shows what swapping two calendar slots in the same phase would do. slotA and slotB each give the workout there before and after the swap. Changes nothing. valid: false gives a reason: different_phases (swaps stay within one phase), locked (that phase is not unlocked), same_slot, empty_slot (a rest day), completed (a workout already done in this block stays put), out_of_range (a week past the end of the phase), or no_program. Only calendar slots move: inProgressWorkout, when set, is a workout already started and it stays as it is. If valid, show before and after for both slots and ask the athlete to accept.',
    inputSchema: {
      type: 'object',
      properties: { slotA: slot, slotB: slot },
      required: ['slotA', 'slotB'],
      additionalProperties: false,
    },
    annotations: read,
  },
  {
    name: 'commit_swap',
    title: 'Save a swap',
    description:
      'Swaps the two slots the athlete accepted. Pass the same slots and the version from preview_swap. accepted must be true only after the athlete said yes to that preview. reason: stale means the calendar changed; preview again.',
    inputSchema: {
      type: 'object',
      properties: {
        slotA: slot,
        slotB: slot,
        ...agreed,
      },
      required: ['slotA', 'slotB', 'version', 'accepted'],
      additionalProperties: false,
    },
    annotations: write,
  },
  {
    name: 'preview_move',
    title: 'Preview a move',
    description:
      'Shows what moving one workout to another date would do. Use it when the athlete names a date or weekday ("move Thursday to Saturday"); use preview_swap to exchange two workouts in any weeks of a phase. It can go to any date from today on. Take slot from read_schedule. If another workout is on that date, the two trade places: tradesWith says where it goes. A move into the dates of a locked phase starts that phase later. Changes nothing. valid: false gives a reason: past_date, bad_date, date_completed (a finished workout is on that date, or, for a trade, on the date this one leaves), completed, missed_trade (a missed workout can only go to a free day), in_progress (finish or end the open workout first), locked, different_phases (the two only trade within a phase), no_change, bad_slot, empty_slot or no_timezone.',
    inputSchema: {
      type: 'object',
      properties: { slot, date: { type: 'string', description: 'YYYY-MM-DD' }, ...timezone },
      required: ['slot', 'date', 'timezoneOffsetMinutes'],
      additionalProperties: false,
    },
    annotations: read,
  },
  {
    name: 'commit_move',
    title: 'Save a move',
    description:
      'Saves the move the athlete accepted. Pass the same arguments and the version from preview_move.',
    inputSchema: {
      type: 'object',
      properties: {
        slot,
        date: { type: 'string', description: 'YYYY-MM-DD' },
        ...timezone,
        ...agreed,
      },
      required: ['slot', 'date', 'timezoneOffsetMinutes', 'version', 'accepted'],
      additionalProperties: false,
    },
    annotations: write,
  },
  {
    name: 'preview_training_days',
    title: 'Preview new training days',
    description:
      "Shows what training on other weekdays would do, from the first week it can start in. firstWeek lists that week's workouts; movedOrSwapped lists workouts that stay where the athlete put them. waitsForCheckIn: true means the new days start with the next phase, after the check-in in the app. Changes nothing. reason: unanswered means a workout the athlete moved or swapped doesn't fit: ask each of the questions (keep leaves their change in place, plan follows the new days; each answer shows the week it gives), then preview again with every answer. Other reasons: bad_days, bad_answers, no_change, program_paused, no_program or no_timezone. Never answer a question for the athlete.",
    inputSchema: {
      type: 'object',
      properties: { ...trainingDays, ...timezone },
      required: ['days', 'timezoneOffsetMinutes'],
      additionalProperties: false,
    },
    annotations: read,
  },
  {
    name: 'commit_training_days',
    title: 'Save new training days',
    description:
      'Saves the training days the athlete accepted. Pass the same arguments, answers included, and the version from preview_training_days.',
    inputSchema: {
      type: 'object',
      properties: { ...trainingDays, ...timezone, ...agreed },
      required: ['days', 'timezoneOffsetMinutes', 'version', 'accepted'],
      additionalProperties: false,
    },
    annotations: write,
  },
  {
    name: 'preview_equipment',
    title: 'Preview an equipment change',
    description:
      "Shows what training with other equipment would do: gym, home with the gear listed, or bodyweight. It applies to every workout not started yet, until the athlete changes it back, so say so. nextWorkout.changes lists the exercises that differ in the next one: before and after, and stillNeeds when there is no replacement for gear they don't have; null means they can't be listed. Changes nothing. valid: false gives a reason: unknown_gear (only the listed gear exists), no_gear (home needs at least one; with none it is bodyweight), gear_only_at_home, no_change or no_program.",
    inputSchema: {
      type: 'object',
      properties: equipment,
      required: ['setup'],
      additionalProperties: false,
    },
    annotations: read,
  },
  {
    name: 'commit_equipment',
    title: 'Save an equipment change',
    description:
      'Saves the equipment the athlete accepted. Pass the same arguments and the version from preview_equipment.',
    inputSchema: {
      type: 'object',
      properties: { ...equipment, ...agreed },
      required: ['setup', 'version', 'accepted'],
      additionalProperties: false,
    },
    annotations: write,
  },
  {
    name: 'preview_today',
    title: 'Preview a pick for today',
    description:
      'Shows what picking another unfinished workout for today would do. The pick is for the date returned only and moves nothing by itself. When the athlete starts a workout planned for later, the app moves it up to today and each workout between one later, so say so; to change the plan itself use preview_move or preview_swap. Leave out slot to clear a pick and go back to the plan. before and after are what Today shows. Changes nothing. valid: false gives a reason: in_progress (finish or end the open workout first), completed, locked, empty_slot, above_level, other_copy (the same workout has an earlier unfinished week, which Today would show instead: offer that one), moved, unavailable, no_change, no_program or no_timezone.',
    inputSchema: {
      type: 'object',
      properties: { slot, ...timezone },
      required: ['timezoneOffsetMinutes'],
      additionalProperties: false,
    },
    annotations: read,
  },
  {
    name: 'commit_today',
    title: 'Save a pick for today',
    description:
      'Saves the pick for today the athlete accepted, or clears it. Pass the same arguments and the version from preview_today.',
    inputSchema: {
      type: 'object',
      properties: { slot, ...timezone, ...agreed },
      required: ['timezoneOffsetMinutes', 'version', 'accepted'],
      additionalProperties: false,
    },
    annotations: write,
  },
] as const satisfies readonly Tool[]

export type ToolName = (typeof TOOLS)[number]['name']

const TOOL_SET = new Set<string>(TOOLS.map((tool) => tool.name))

export type JsonRpcId = string | number
export type JsonRpcResponse =
  | { jsonrpc: '2.0'; id: JsonRpcId | null; result: unknown }
  | { jsonrpc: '2.0'; id: JsonRpcId | null; error: { code: number; message: string } }

export const PARSE_ERROR = -32700
export const INVALID_REQUEST = -32600
export const METHOD_NOT_FOUND = -32601
export const INVALID_PARAMS = -32602

export type CallTool = (
  name: ToolName,
  args: Record<string, unknown>
) => Promise<Record<string, unknown>>

/**
 * The one error whose message reaches the assistant. Throw it only with fixed
 * text written for the athlete, never with another error's message.
 */
export class ToolRefusal extends Error {}

function fail(id: JsonRpcId | null, code: number, message: string): JsonRpcResponse {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

function ok(id: JsonRpcId, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result }
}

export function negotiateVersion(requested: unknown): string {
  return (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested as string)
    ? (requested as string)
    : SUPPORTED_PROTOCOL_VERSIONS[0]
}

/**
 * Handle one JSON-RPC message. Returns null for a notification, which gets
 * HTTP 202 and no body.
 */
export async function handleMessage(
  message: unknown,
  callTool: CallTool
): Promise<JsonRpcResponse | null> {
  if (typeof message !== 'object' || message === null || Array.isArray(message)) {
    return fail(null, INVALID_REQUEST, 'Expected one JSON-RPC message')
  }
  const { jsonrpc, id, method, params } = message as {
    jsonrpc?: unknown
    id?: unknown
    method?: unknown
    params?: unknown
  }
  if (jsonrpc !== '2.0' || typeof method !== 'string') {
    return fail(null, INVALID_REQUEST, 'Expected a JSON-RPC 2.0 request')
  }

  const isNotification = id === undefined
  if (isNotification) return null
  if (typeof id !== 'string' && typeof id !== 'number') {
    return fail(null, INVALID_REQUEST, 'id must be a string or number')
  }

  const p = (typeof params === 'object' && params !== null ? params : {}) as Record<string, unknown>

  switch (method) {
    case 'initialize':
      return ok(id, {
        protocolVersion: negotiateVersion(p.protocolVersion),
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      })
    case 'ping':
      return ok(id, {})
    case 'tools/list':
      return ok(id, { tools: TOOLS })
    case 'tools/call': {
      const name = p.name
      if (typeof name !== 'string' || !TOOL_SET.has(name)) {
        return fail(id, INVALID_PARAMS, `Unknown tool: ${String(name)}`)
      }
      const args = (
        typeof p.arguments === 'object' && p.arguments !== null ? p.arguments : {}
      ) as Record<string, unknown>
      try {
        const structuredContent = await callTool(name as ToolName, args)
        return ok(id, {
          content: [{ type: 'text', text: JSON.stringify(structuredContent) }],
          structuredContent,
          isError: false,
        })
      } catch (error) {
        // A tool that ran and failed is a result the model can read, not a protocol error.
        // Other errors can name document IDs or repeat arguments, so their text stays here.
        const text = error instanceof ToolRefusal ? error.message : 'The tool failed'
        return ok(id, { content: [{ type: 'text', text }], isError: true })
      }
    }
    default:
      return fail(id, METHOD_NOT_FOUND, `Method not found: ${method}`)
  }
}
