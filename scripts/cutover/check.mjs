// Only run through scripts/progression/run.sh --cutover. The launcher supplies an
// empty throwaway SQLite backend and strips all ambient cloud configuration.
import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { generateKeyPairSync, sign } from 'node:crypto'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { ConvexClient, ConvexHttpClient } from 'convex/browser'
import { anyApi as api } from 'convex/server'

const { CONVEX_SELF_HOSTED_URL: url, CONVEX_SELF_HOSTED_ADMIN_KEY: key, SITE_PORT } = process.env
assert.equal(
  process.cwd(),
  realpathSync(process.env.HOME + '/project'),
  'use the disposable launcher'
)
assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
assert.match(SITE_PORT, /^\d+$/)
const admin = new ConvexHttpClient(url, { logger: false })
admin.setAdminAuth(key)

// The backend uses its real single-provider auth.config.ts. Only the two
// identity providers are fixtures. No athlete client gets admin credentials.
const providers = []
const clients = []
async function provider() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const jwk = { ...publicKey.export({ format: 'jwk' }), use: 'sig', kid: 'local', alg: 'RS256' }
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify(
        req.url === '/keys'
          ? { keys: [jwk] }
          : {
              issuer,
              jwks_uri: issuer + '/keys',
              authorization_endpoint: issuer + '/auth',
              response_types_supported: ['code'],
              subject_types_supported: ['public'],
              id_token_signing_alg_values_supported: ['RS256'],
            }
      )
    )
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  providers.push(server)
  const issuer = 'http://127.0.0.1:' + server.address().port
  return {
    issuer,
    token(sub) {
      const now = Math.floor(Date.now() / 1000)
      const data = [
        { alg: 'RS256', kid: 'local', typ: 'JWT' },
        {
          iss: issuer,
          aud: 'convex',
          sub,
          iat: now,
          exp: now + 600,
          email: 'shared@example.invalid',
          email_verified: true,
        },
      ]
        .map((x) => Buffer.from(JSON.stringify(x)).toString('base64url'))
        .join('.')
      return data + '.' + sign('sha256', Buffer.from(data), privateKey).toString('base64url')
    },
  }
}

async function settings(values) {
  const result = await fetch(url + '/api/update_environment_variables', {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: 'Convex ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      changes: Object.entries(values).map(([name, value]) => ({ name, value })),
    }),
  })
  assert.equal(result.ok, true, 'local settings update failed ' + result.status)
}
async function changeIssuer(provider) {
  await settings({ CLERK_JWT_ISSUER_DOMAIN: provider.issuer })
  await promisify(execFile)(
    './node_modules/.bin/convex',
    [
      'dev',
      '--once',
      '--env-file',
      process.env.HOME + '/env',
      '--typecheck',
      'disable',
      '--codegen',
      'disable',
    ],
    { timeout: 60000 }
  )
}
function fresh(provider, subject) {
  const client = new ConvexHttpClient(url, { logger: false })
  client.setAuth(provider.token(subject))
  return client
}
const pause = (value) => settings({ IDENTITY_CUTOVER_PAUSED: value })
const access = (value) => settings({ IDENTITY_CUTOVER_ACCESS: value })
async function see(client) {
  const user = await client.query(api.users.getCurrentUser, {})
  const program = await client.query(api.userPrograms.getCurrentUserProgram, {})
  const state = await client.query(api.userPrograms.getCurrentProgramState, {})
  const calendar = await client.query(api.workoutCalendar.getFullProgramCalendar, {})
  const progress = await client.query(api.userPrograms.getProgressSummary, {})
  const history = await client.query(api.gppWorkoutSessions.getHistory, {})
  return {
    state,
    calendar,
    progress,
    user: user?._id ?? null,
    optOut: user?.analyticsOptOut ?? null,
    program: program?._id ?? null,
    history: history.map((s) => s._id),
  }
}
const empty = {
  state: null,
  calendar: null,
  progress: null,
  user: null,
  optOut: null,
  program: null,
  history: [],
}
async function deniedWrite(client) {
  await assert.rejects(
    client.mutation(api.users.updateTelemetryPreferences, { analyticsOptOut: false }),
    /Not authenticated/
  )
}
async function denySignup(client, clerkId) {
  await assert.rejects(
    client.mutation(api.users.createUser, {
      name: 'Synthetic',
      email: 'shared@example.invalid',
      clerkId,
      role: 'client',
    }),
    /Not authenticated/
  )
}
async function subscribe(issuer, subject, expected) {
  const client = new ConvexClient(url, { logger: false })
  clients.push(client)
  let authenticated = false
  client.setAuth(
    async () => issuer.token(subject),
    (state) => {
      authenticated = state
    }
  )
  const results = []
  client.onUpdate(api.users.getCurrentUser, {}, (value) => results.push(value?._id ?? null))
  async function expectUser(value) {
    for (let attempt = 0; attempt < 150; attempt++) {
      if (authenticated && results.length && results.at(-1) === value) break
      await delay(50)
    }
    const state = client.connectionState()
    assert.equal(state.isWebSocketConnected, true)
    assert.equal(state.connectionCount, 1, 'socket reconnected')
    assert.equal(authenticated, true)
    assert.equal(results.at(-1), value, 'retained subscription did not converge')
  }
  await expectUser(expected)
  return { client, subject, expectUser, results }
}
async function heldRoutes() {
  for (const [path, status] of [
    ['/clerk-webhook', 503],
    ['/mcp', 503],
    ['/.well-known/oauth-protected-resource', 404],
  ]) {
    const res = await fetch('http://127.0.0.1:' + SITE_PORT + path, {
      method: status === 404 ? 'GET' : 'POST',
    })
    assert.equal(res.status, status, path)
  }
}
async function run() {
  const old = await provider(),
    next = await provider()
  await settings({ IDENTITY_CUTOVER_PAUSED: '0', IDENTITY_CUTOVER_ACCESS: 'open' })
  await changeIssuer(old)
  const pairs = [],
    unmatchedUsers = []
  for (let i = 0; i < 52; i++) {
    const oldId = 'user_Original' + i
    const { userId } = await admin.mutation(api.progressionFixture.seed, {
      subject: oldId,
      week: 3,
      day: 1,
      days: 2,
      weeks: 4,
      redo: i < 4 || i === 18,
    })
    if (i < 18) pairs.push({ oldId, newId: 'user_Replacement' + i, userId })
    else unmatchedUsers.push({ clerkId: oldId, userId })
  }
  const first = pairs[0],
    original = fresh(old, first.oldId)
  await original.mutation(api.users.updateTelemetryPreferences, { analyticsOptOut: true })
  const baseline = await see(original)
  assert.equal(baseline.user, first.userId)
  assert.ok(
    baseline.state &&
      baseline.calendar &&
      baseline.progress &&
      baseline.program &&
      baseline.optOut &&
      baseline.history.length === 4
  )
  const held = await see(fresh(old, unmatchedUsers[0].clerkId))
  const alternates = []
  for (const pair of pairs.slice(1, 4)) {
    const expected = await see(fresh(old, pair.oldId))
    assert.equal(expected.user, pair.userId)
    assert.equal(expected.history.length, 4)
    alternates.push({ pair, expected })
  }
  const prior = await subscribe(old, first.oldId, first.userId)
  console.log(
    'PASS baseline • signed HTTP and subscribed WebSocket, plan, preferences, four History entries'
  )
  async function maintenance(socket) {
    await pause('1')
    await socket.expectUser(null)
    socket.results.splice(0, socket.results.length - 1)
    await deniedWrite(socket.client)
    await heldRoutes()
    await access('closed')
  }
  await maintenance(prior)
  console.log('PASS pause • connected session lost access, mutation blocked, webhook held')
  const reverse = pairs.map(({ oldId, newId, userId }) => ({ oldId: newId, newId: oldId, userId }))
  async function map(records) {
    const args = { pairs: records, unmatchedUsers }
    const summary = await admin.query(api.migrations.dryRunIdentityMapping, args)
    assert.deepEqual(summary, { ready: true, matched: 18, unmatched: 34 })
    assert.deepEqual(await admin.mutation(api.migrations.applyIdentityMapping, args), summary)
  }
  async function verify(issuer, subject, previous) {
    await changeIssuer(issuer)
    const pin = JSON.stringify({
      mode: 'verify',
      issuer: issuer.issuer,
      subject,
      userId: first.userId,
    })
    await access(pin)
    const current = fresh(issuer, subject)
    assert.deepEqual(await see(current), empty)
    await pause('0')
    assert.deepEqual(await see(current), baseline)
    await deniedWrite(current)
    await heldRoutes()
    await previous.expectUser(null)
    assert.ok(previous.results.every((x) => x === null))
    await deniedWrite(previous.client)
    await denySignup(previous.client, previous.subject)
    assert.deepEqual(await see(previous.client), empty)
    const verifier = await subscribe(issuer, subject, first.userId)
    assert.deepEqual(await see(verifier.client), baseline)
    await deniedWrite(verifier.client)
    await denySignup(verifier.client, subject)
    return verifier
  }
  await map(pairs)
  const candidate = await verify(next, first.newId, prior)
  for (const subject of [pairs[1].newId, unmatchedUsers[0].clerkId, 'user_Fresh']) {
    const other = fresh(next, subject)
    assert.deepEqual(await see(other), empty)
    await deniedWrite(other)
    await denySignup(other, subject)
  }
  await assert.rejects(original.query(api.users.getCurrentUser, {}))
  assert.ok(
    (await admin.query(api.migrations.dryRunIdentityMapping, { pairs: reverse, unmatchedUsers }))
      .ready
  )
  console.log(
    'PASS candidate • 18 mapped, 34 held, one read-only verifier, other and old sessions denied'
  )
  // Each additional sign-in method gets its own pin, with a full pause
  // between fixtures. Never widen the admission rule to a list of accounts.
  async function rotatePins(provider, subjectKey, initial) {
    let active = initial
    for (const { pair, expected } of alternates) {
      await maintenance(active)
      await access(
        JSON.stringify({
          mode: 'verify',
          issuer: provider.issuer,
          subject: pair[subjectKey],
          userId: pair.userId,
        })
      )
      const current = fresh(provider, pair[subjectKey])
      assert.deepEqual(await see(current), empty)
      await pause('0')
      await active.expectUser(null)
      assert.deepEqual(await see(fresh(provider, active.subject)), empty)
      await deniedWrite(active.client)
      assert.deepEqual(await see(current), expected)
      active = await subscribe(provider, pair[subjectKey], pair.userId)
      await deniedWrite(active.client)
    }
    return active
  }
  const active = await rotatePins(next, 'newId', candidate)
  console.log(
    'PASS repin • four separate fixture accounts, one at a time with maintenance between them'
  )
  // Removing a required setting must revoke a live subscription even without a pause.
  await access(undefined)
  await active.expectUser(null)
  await deniedWrite(active.client)
  assert.deepEqual(await see(fresh(next, active.subject)), empty)
  await maintenance(active)
  await map(reverse)
  const recovery = await verify(old, first.oldId, active)
  const lastRecovery = await rotatePins(old, 'oldId', recovery)
  console.log(
    'PASS recovery • all four original accounts verified after rollback, candidate connection denied'
  )
  await maintenance(lastRecovery)
  await access('open')
  await pause('0')
  assert.deepEqual(await see(original), baseline)
  assert.deepEqual(await see(fresh(old, unmatchedUsers[0].clerkId)), held)
  await candidate.expectUser(null)
  assert.ok(candidate.results.every((x) => x === null))
  await deniedWrite(candidate.client)
  await original.mutation(api.users.updateTelemetryPreferences, { analyticsOptOut: true })
  console.log(
    'PASS reopen • original writes restored, held account intact and retired socket still denied'
  )
}
try {
  await run()
} finally {
  await Promise.all(clients.map((x) => x.close()))
  for (const server of providers) server.close()
}
