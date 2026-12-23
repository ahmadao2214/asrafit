import { identityCutoverOpen } from './authHelpers'
import { cleanContact } from './contact'
import { FOUNDER_PATH, founderPage, founderPreflight } from './founderPage'
import { bugRateKey, parseSignedOutBug } from './bugIntake'
import { cleanSignup } from './waitlist'
import { verifySvixSignature } from './clerkWebhook'
import { httpRouter, type FunctionReference } from 'convex/server'
import { httpAction } from './_generated/server'
import type { ActionCtx } from './_generated/server'
import { internal } from './_generated/api'
import { ACCESS_OFF_MESSAGE, isAccessOff } from './assistantAccess'
import {
  handleMessage,
  PARSE_ERROR,
  TOOLS,
  ToolRefusal,
  type CallTool,
  type ToolName,
} from './mcpProtocol'
import {
  CORS_HEADERS,
  MCP_PATH,
  RESOURCE_METADATA_PATH,
  assistantAuthorizationReady,
  protectedResourceMetadata,
  resourceUrl,
  unauthorizedHeader,
  type McpEnv,
} from './mcpAuth'
import {
  bearerToken,
  introspectOpaqueToken,
  isOpaqueToken,
  issuerJwks,
  verifyAccessToken,
} from './clerkOAuth'

const env = (): McpEnv => ({
  MCP_RESOURCE_URL: process.env.MCP_RESOURCE_URL,
  CONVEX_SITE_URL: process.env.CONVEX_SITE_URL,
  CLERK_JWT_ISSUER_DOMAIN: process.env.CLERK_JWT_ISSUER_DOMAIN,
})

/**
 * Each tool runs an internal chat-hands function as the athlete whose Clerk
 * OAuth token was verified for this request. Convex validators reject
 * malformed arguments. Built per request; nothing is shared between calls.
 * The sign-in alone reads nothing: each function refuses until the athlete
 * allows assistant access in the app.
 */
function toolsFor(ctx: ActionCtx, clerkId: string): CallTool {
  const run = toolRunner(ctx, clerkId)
  return async (name, args) => {
    try {
      return await run(name, args)
    } catch (error) {
      // A tool error, not a 401: signing in again wouldn't help
      if (isAccessOff(error)) throw new ToolRefusal(ACCESS_OFF_MESSAGE, { cause: error })
      throw error
    }
  }
}

/** A read or a preview is a query, so it can't change anything. */
const TOOL_FUNCTIONS: {
  [Name in ToolName]: FunctionReference<
    Name extends `commit_${string}` ? 'mutation' : 'query',
    'internal'
  >
} = {
  read_program: internal.chatHands.readProgram,
  read_today: internal.chatHands.readToday,
  read_day: internal.chatHands.readDay,
  read_schedule: internal.chatPlan.readSchedule,
  read_history: internal.chatPlan.readHistory,
  read_exercise: internal.chatPlan.readExercise,
  preview_reorder: internal.chatHands.previewReorder,
  commit_reorder: internal.chatHands.commitReorder,
  preview_swap: internal.chatHands.previewSwap,
  commit_swap: internal.chatHands.commitSwap,
  preview_move: internal.chatChanges.previewMove,
  commit_move: internal.chatChanges.commitMove,
  preview_training_days: internal.chatChanges.previewTrainingDays,
  commit_training_days: internal.chatChanges.commitTrainingDays,
  preview_equipment: internal.chatChanges.previewEquipment,
  commit_equipment: internal.chatChanges.commitEquipment,
  preview_today: internal.chatChanges.previewToday,
  commit_today: internal.chatChanges.commitToday,
}

const isCommit = (name: ToolName) => name.startsWith('commit_')

function toolRunner(ctx: ActionCtx, clerkId: string): CallTool {
  return async (name, args) => {
    const known = Object.keys(TOOLS.find((tool) => tool.name === name)!.inputSchema.properties)
    const given = Object.fromEntries(known.map((key) => [key, args[key]]))
    // The verified athlete goes last, so no argument can name another one
    const call = { ...given, clerkId }
    const run = TOOL_FUNCTIONS[name]
    const result = isCommit(name)
      ? await ctx.runMutation(run as FunctionReference<'mutation', 'internal'>, call)
      : await ctx.runQuery(run as FunctionReference<'query', 'internal'>, call)
    if (name !== 'read_program') return result
    return result
      ? { program: result }
      : { program: null, message: 'No program yet: intake is not finished in the app.' }
  }
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS, ...headers },
  })

const challenge = (config: McpEnv, error?: 'invalid_token') =>
  json(
    { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Sign in to AsraFit first' } },
    401,
    { 'WWW-Authenticate': unauthorizedHeader(config, error) }
  )

const mcp = httpAction(async (ctx, request) => {
  const config = env()
  const audience = resourceUrl(config)
  const issuer = config.CLERK_JWT_ISSUER_DOMAIN
  if (!assistantAuthorizationReady() || !audience || !issuer) {
    return json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32603, message: 'MCP sign-in is not configured' },
      },
      503
    )
  }

  const token = bearerToken(request.headers.get('Authorization'))
  if (!token) return challenge(config)

  let verified
  try {
    const secretKey = process.env.CLERK_SECRET_KEY
    verified =
      isOpaqueToken(token) && secretKey
        ? await introspectOpaqueToken(token, { secretKey, audience })
        : await verifyAccessToken(token, { issuer, audience, getJwks: issuerJwks(issuer) })
  } catch (error) {
    // Clerk (JWKS or verify API) could not be reached. Not the client's fault, so no re-sign-in challenge.
    console.error(
      'MCP sign-in check unavailable:',
      error instanceof Error ? error.message : String(error)
    )
    return json(
      { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Sign-in check unavailable' } },
      503
    )
  }
  if (!verified.ok) {
    // The reason, never the token.
    console.warn('MCP token rejected:', verified.reason)
    return challenge(config, 'invalid_token')
  }

  let message: unknown
  try {
    message = await request.json()
  } catch {
    return json(
      { jsonrpc: '2.0', id: null, error: { code: PARSE_ERROR, message: 'Invalid JSON' } },
      400
    )
  }

  const response = await handleMessage(message, toolsFor(ctx, verified.subject))
  if (response === null) return new Response(null, { status: 202, headers: CORS_HEADERS })
  return json(response)
})

// Stateless server: no server-to-client stream and no session to end.
const notAllowed = httpAction(
  async () =>
    new Response(null, { status: 405, headers: { Allow: 'POST, OPTIONS', ...CORS_HEADERS } })
)

const preflight = httpAction(async () => new Response(null, { status: 204, headers: CORS_HEADERS }))

/** RFC 9728: tells a chat client that Clerk signs the athlete in for this endpoint. */
const resourceMetadata = httpAction(async () => {
  const metadata = assistantAuthorizationReady() && protectedResourceMetadata(env())
  if (!metadata) return json({ error: 'MCP sign-in is not configured on this deployment' }, 404)
  return json(metadata, 200, { 'Cache-Control': 'public, max-age=300' })
})

/**
 * Clients built on the 2025-03-26 spec look for the authorization server's
 * metadata on this origin. Pass Clerk's through unchanged.
 */
const authServerMetadata = httpAction(async () => {
  const issuer = env().CLERK_JWT_ISSUER_DOMAIN
  if (!assistantAuthorizationReady() || !issuer)
    return json({ error: 'Clerk issuer is not configured' }, 404)
  const upstream = await fetch(
    `${issuer.replace(/\/$/, '')}/.well-known/oauth-authorization-server`
  )
  return json(await upstream.json(), upstream.status, { 'Cache-Control': 'public, max-age=300' })
})

const http = httpRouter()
http.route({ path: MCP_PATH, method: 'POST', handler: mcp })
http.route({ path: MCP_PATH, method: 'GET', handler: notAllowed })
http.route({ path: MCP_PATH, method: 'DELETE', handler: notAllowed })
http.route({ path: MCP_PATH, method: 'OPTIONS', handler: preflight })
for (const path of [RESOURCE_METADATA_PATH, `${RESOURCE_METADATA_PATH}${MCP_PATH}`]) {
  http.route({ path, method: 'GET', handler: resourceMetadata })
  http.route({ path, method: 'OPTIONS', handler: preflight })
}
http.route({
  path: '/.well-known/oauth-authorization-server',
  method: 'GET',
  handler: authServerMetadata,
})

http.route({ path: FOUNDER_PATH, method: 'GET', handler: founderPage })
http.route({ path: FOUNDER_PATH, method: 'OPTIONS', handler: founderPreflight })

const MAX_BODY_BYTES = 4096

/**
 * Resolve CORS headers for the static landing page.
 * Defaults to `*` for preview deploys; set `LANDING_ORIGIN` (comma-separated
 * allowed origins) in production Convex env vars to restrict cross-origin POSTs.
 */
function corsHeaders(request: Request): Record<string, string> {
  const configured = (process.env.LANDING_ORIGIN ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)

  let allowOrigin = '*'
  const vary: Record<string, string> = {}
  if (configured.length > 0) {
    const reqOrigin = request.headers.get('Origin') ?? ''
    allowOrigin = configured.includes(reqOrigin) ? reqOrigin : configured[0]
    vary['Vary'] = 'Origin'
  }

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    ...vary,
  }
}

function waitlistJson(
  request: Request,
  status: number,
  body: unknown,
  extraHeaders: Record<string, string> = {}
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(request),
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  })
}

function extractClientIp(request: Request): string | null {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim()
  if (cfIp) return cfIp.slice(0, 64)
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first.slice(0, 64)
  }
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp.slice(0, 64)
  return null
}

/**
 * A 2,000-character message can take four UTF-8 bytes a character, and JSON
 * escaping can add more, so the support form gets a larger cap than /waitlist.
 */
const MAX_CONTACT_BODY_BYTES = 16384

/** Saved support requests per 15-minute window, across every sender. */
const MAX_CONTACT_REQUESTS_PER_WINDOW = 100

/** Read a JSON body of at most `maxBytes`: 413 when larger, 400 when it isn't JSON. */
async function readJsonBody(
  request: Request,
  maxBytes = MAX_BODY_BYTES
): Promise<{ ok: true; body: unknown } | { ok: false; status: 400 | 413 }> {
  const reader = request.body?.getReader()
  const bytes = new Uint8Array(maxBytes)
  let length = 0
  if (reader) {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (length + value.byteLength > maxBytes) {
        await reader.cancel()
        return { ok: false, status: 413 }
      }
      bytes.set(value, length)
      length += value.byteLength
    }
  }
  try {
    return { ok: true, body: JSON.parse(new TextDecoder().decode(bytes.subarray(0, length))) }
  } catch {
    return { ok: false, status: 400 }
  }
}

// The app has a separate origin from the landing site. This endpoint never
// accepts cookies or account credentials and returns no report data.
const bugHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Idempotency-Key',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
}

http.route({
  path: '/bug-report',
  method: 'OPTIONS',
  handler: httpAction(async () => new Response(null, { status: 204, headers: bugHeaders })),
})

http.route({
  path: '/bug-report',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const reply = (status: number) =>
      new Response(JSON.stringify({ ok: status === 200 }), { status, headers: bugHeaders })
    if (
      request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
    )
      return reply(415)
    const read = await readJsonBody(request, MAX_CONTACT_BODY_BYTES)
    if (!read.ok) return reply(read.status)
    const report = parseSignedOutBug(read.body)
    if (!report) return reply(400)

    const nonce = request.headers.get('Idempotency-Key')
    if (
      !nonce ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(nonce)
    )
      return reply(400)
    // A retry may arrive from a different network. Bind the receipt to this
    // draft and its random nonce, without keeping the submitted text twice.
    const fingerprint = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(JSON.stringify([nonce, report]))
    )
    const accepted = await ctx.runMutation(internal.feedback.recordSignedOutBug, {
      ...report,
      sourceKey: await bugRateKey(extractClientIp(request)),
      receiptKey:
        'bug-receipt:' +
        Array.from(new Uint8Array(fingerprint), (n) => n.toString(16).padStart(2, '0')).join(''),
    })
    return reply(accepted ? 200 : 429)
  }),
})

http.route({
  path: '/waitlist',
  method: 'OPTIONS',
  handler: httpAction(async (_ctx, request) => {
    return new Response(null, { status: 204, headers: corsHeaders(request) })
  }),
})

http.route({
  path: '/waitlist',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const read = await readJsonBody(request)
    if (!read.ok) {
      return waitlistJson(request, read.status, {
        error: read.status === 413 ? 'That sign-up is too large.' : 'Send the sign-up as JSON.',
      })
    }
    const body = read.body

    const clientIp = extractClientIp(request)
    if (clientIp) {
      const ipLimit = await ctx.runMutation(internal.waitlist.checkRateLimit, {
        key: `ip:${clientIp}`,
      })
      if (!ipLimit.allowed) {
        return waitlistJson(
          request,
          429,
          { error: 'Too many sign-up attempts. Try again in a few minutes.' },
          { 'Retry-After': String(ipLimit.retryAfterSeconds) }
        )
      }
    }

    const result = cleanSignup(body, new Date().toISOString())
    // Spam gets the same answer as a real sign-up so bots learn nothing.
    if (!result.ok && 'spam' in result) return waitlistJson(request, 200, { ok: true })
    if (!result.ok) return waitlistJson(request, 400, { error: result.error })

    const emailLimit = await ctx.runMutation(internal.waitlist.checkRateLimit, {
      key: `email:${result.value.email}`,
    })
    if (!emailLimit.allowed) {
      return waitlistJson(
        request,
        429,
        { error: 'Too many sign-up attempts. Try again in a few minutes.' },
        { 'Retry-After': String(emailLimit.retryAfterSeconds) }
      )
    }

    const token = (body as Record<string, unknown>).updateToken
    let updateTokenHash: string | undefined
    if (typeof token === 'string' && /^[0-9a-f]{64}$/.test(token)) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
      updateTokenHash = Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('')
    }
    await ctx.runMutation(internal.waitlist.record, { ...result.value, updateTokenHash })
    return waitlistJson(request, 200, { ok: true })
  }),
})

http.route({
  path: '/contact',
  method: 'OPTIONS',
  handler: httpAction(async (_ctx, request) => {
    return new Response(null, { status: 204, headers: corsHeaders(request) })
  }),
})

/**
 * Support form on the landing site (landing/support). Same guards as
 * `/waitlist`: body cap, IP and per-email rate limits, honeypot.
 */
http.route({
  path: '/contact',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    const read = await readJsonBody(request, MAX_CONTACT_BODY_BYTES)
    if (!read.ok) {
      return waitlistJson(request, read.status, {
        error: read.status === 413 ? 'That message is too long.' : 'Send the request as JSON.',
      })
    }

    const tooMany = (retryAfterSeconds: number) =>
      waitlistJson(
        request,
        429,
        { error: 'Too many requests. Try again in a few minutes.' },
        { 'Retry-After': String(retryAfterSeconds) }
      )

    const clientIp = extractClientIp(request)
    if (clientIp) {
      const ipLimit = await ctx.runMutation(internal.waitlist.checkRateLimit, {
        key: `contact-ip:${clientIp}`,
      })
      if (!ipLimit.allowed) return tooMany(ipLimit.retryAfterSeconds)
    }

    const result = cleanContact(read.body)
    // Spam gets the same answer as a real request so bots learn nothing.
    if (!result.ok && 'spam' in result) return waitlistJson(request, 200, { ok: true })
    if (!result.ok) return waitlistJson(request, 400, { error: result.error })

    const emailLimit = await ctx.runMutation(internal.waitlist.checkRateLimit, {
      key: `contact-email:${result.value.email.toLowerCase()}`,
    })
    if (!emailLimit.allowed) return tooMany(emailLimit.retryAfterSeconds)

    // The IP comes from request headers and the email changes freely, so a
    // script can dodge both limits. This one caps saved requests whatever it sends.
    const globalLimit = await ctx.runMutation(internal.waitlist.checkRateLimit, {
      key: 'contact-global',
      limit: MAX_CONTACT_REQUESTS_PER_WINDOW,
    })
    if (!globalLimit.allowed) {
      console.warn('POST /contact hit its global cap; requests are being refused')
      return waitlistJson(
        request,
        429,
        {
          error:
            'The form is busy. Try again in a few minutes. To delete an account now, use Profile → App settings → Delete account in the app.',
        },
        { 'Retry-After': String(globalLimit.retryAfterSeconds) }
      )
    }

    await ctx.runMutation(internal.contact.record, result.value)
    return waitlistJson(request, 200, { ok: true })
  }),
})

/**
 * Clerk webhook. On `user.deleted` it purges the athlete's Convex records, so
 * an account deleted in the Clerk dashboard, by support, or by a
 * `deleteMyAccount` that failed after the Clerk step, still ends with no data
 * left. Every other event type is acknowledged and ignored.
 */
http.route({
  path: '/clerk-webhook',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    // Nothing is processed until traffic is open. Deliveries refused here are
    // reconciled by hand before reopening.
    if (!identityCutoverOpen()) return new Response('Maintenance', { status: 503 })
    const secret = process.env.CLERK_WEBHOOK_SECRET
    if (!secret) {
      // A misconfigured deployment must not accept unverified deletions.
      console.error('Clerk webhook: CLERK_WEBHOOK_SECRET is not set')
      return new Response('Webhook not configured', { status: 500 })
    }

    const body = await request.text()
    const verified = await verifySvixSignature(
      secret,
      {
        id: request.headers.get('svix-id'),
        timestamp: request.headers.get('svix-timestamp'),
        signature: request.headers.get('svix-signature'),
      },
      body
    )
    if (!verified.ok) {
      console.warn('Clerk webhook rejected:', verified.reason)
      if (verified.reason === 'bad_secret') {
        return new Response('Webhook not configured', { status: 500 })
      }
      return new Response('Invalid signature', { status: 401 })
    }

    let event: { type?: unknown; data?: { id?: unknown } }
    try {
      event = JSON.parse(body)
    } catch {
      return new Response('Invalid JSON', { status: 400 })
    }

    if (event.type !== 'user.deleted') return new Response(null, { status: 200 })

    const clerkId = event.data?.id
    if (typeof clerkId !== 'string' || clerkId.length === 0) {
      return new Response('Missing user id', { status: 400 })
    }

    await ctx.runMutation(internal.users.purgeAthleteRecords, { clerkId })
    return new Response(null, { status: 200 })
  }),
})

export default http
