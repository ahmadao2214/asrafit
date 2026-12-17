import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { convexTest } from 'convex-test'
import { convexModules } from '../../jest/convexModules'
import { api, internal } from '../_generated/api'
import type { FeedbackCounts } from '../feedbackNotificationTables'
import { nextFeedbackDigestAt, recordFeedbackNotification } from '../feedbackNotifications'
import schema from '../schema'

const modules = convexModules()
const code = readFileSync(join(__dirname, '../../scripts/feedback/Code.gs'), 'utf8')
const endpoint = 'https://script.google.com/macros/s/example/exec'
const secret = 'unit-test-only-'.repeat(3)
const site = 'https://app.example.invalid'
const config = {
  CONVEX_CLOUD_URL: site,
  FEEDBACK_RELAY_DEPLOYMENT_URL: site,
  FEEDBACK_RELAY_URL: endpoint,
  FEEDBACK_RELAY_SECRET: secret,
}
const originalFetch = globalThis.fetch
const originalEnv = Object.keys(config).map((key) => [key, process.env[key]] as const)
const cutoff = Date.parse('2026-03-08T16:00:00Z')
const minute = 60_000

// Drive the actual Apps Script in memory, including its verification of the
// signature produced by the Convex action. No Google or network calls.
function mockRelay() {
  const settings: Record<string, string> = {
    FEEDBACK_RELAY_SECRET: secret,
    FEEDBACK_RECIPIENT_1: 'one@example.test',
    FEEDBACK_RECIPIENT_2: 'two@example.test',
  }
  const properties = {
    getProperty: (key: string) => settings[key],
    getProperties: () => ({ ...settings }),
    setProperty: (key: string, value: string) => (settings[key] = value),
    deleteProperty: (key: string) => delete settings[key],
  }
  const lock = { tryLock: jest.fn(() => true), releaseLock: jest.fn() }
  const mail = { sendEmail: jest.fn(), getRemainingDailyQuota: jest.fn(() => 100) }
  const post = runInNewContext(code + '\ndoPost', {
    Date,
    PropertiesService: { getScriptProperties: () => properties },
    LockService: { getScriptLock: () => lock },
    MailApp: mail,
    Utilities: {
      computeHmacSha256Signature: (body: string, key: string) =>
        createHmac('sha256', key).update(body).digest(),
      base64Encode: (bytes: Buffer) => bytes.toString('base64'),
    },
    ContentService: {
      createTextOutput: (value: string) => ({ setMimeType: () => JSON.parse(value) }),
      MimeType: { JSON: 'application/json' },
    },
  })
  const submit = (body: unknown) =>
    post({ postData: { type: 'application/json', contents: JSON.stringify(body) } })
  const fetch = jest.fn(async (_url: unknown, init?: RequestInit) =>
    Response.json(submit(JSON.parse(String(init?.body))))
  )
  globalThis.fetch = fetch
  return { submit, mail, settings, lock, fetch }
}

let nowMs: number
function setTime(timestamp: number) {
  nowMs = timestamp
}

function fixture() {
  const t = convexTest(schema, modules)
  const relay = mockRelay()
  const drain = () => t.finishAllScheduledFunctions(jest.runAllTimers)
  return {
    ...relay,
    t,
    drain,
    record: (category: keyof FeedbackCounts) =>
      t.run((ctx) => recordFeedbackNotification(ctx, category, Date.now())),
    rows: () => t.run((ctx) => ctx.db.query('feedback_notification_batches').collect()),
    tick: async (now: number) => {
      setTime(now)
      await t.mutation(internal.feedbackNotifications.dispatchDue, {})
      await drain()
    },
  }
}

beforeEach(() => {
  Object.assign(process.env, config)
  jest.useFakeTimers({ doNotFake: ['Date', 'nextTick', 'setImmediate', 'queueMicrotask'] })
  jest.spyOn(Date, 'now').mockImplementation(() => nowMs)
  setTime(cutoff - minute)
})

afterEach(() => {
  jest.useRealTimers()
  globalThis.fetch = originalFetch
  for (const [key, value] of originalEnv) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  jest.restoreAllMocks()
})

describe('feedback notification scheduling', () => {
  it('uses the next Pacific 09:00 across both DST transitions and the year boundary', () => {
    for (const [before, after] of [
      ['2026-03-07T17:00Z', '2026-03-08T16:00Z'],
      ['2026-10-31T16:00Z', '2026-11-01T17:00Z'],
      ['2026-12-31T17:00Z', '2027-01-01T17:00Z'],
    ]) {
      expect(nextFeedbackDigestAt(Date.parse(before) - 1)).toBe(Date.parse(before))
      expect(nextFeedbackDigestAt(Date.parse(before))).toBe(Date.parse(after))
      expect(nextFeedbackDigestAt(Date.parse(after) - 1)).toBe(Date.parse(after))
    }
  })

  it('matches the Los Angeles time zone on every day from 2026 through 2030', () => {
    const pacific = new Intl.DateTimeFormat('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: 'America/Los_Angeles',
    })
    const day = 1440 * minute
    for (let start = Date.UTC(2026, 0, 1); start < Date.UTC(2031, 0, 1); start += day) {
      const next = nextFeedbackDigestAt(start)
      if (next < start || next >= start + day || pacific.format(next) !== '09:00') {
        throw new Error('Unexpected cutoff on ' + new Date(start).toISOString())
      }
    }
  })

  it('keeps missing credentials, mismatched E2E deployments and untrusted URLs inert', async () => {
    const f = fixture()
    for (const overrides of [
      { FEEDBACK_RELAY_URL: '' },
      { FEEDBACK_RELAY_SECRET: 'short' },
      { CONVEX_CLOUD_URL: 'https://e2e.example.invalid' },
      { FEEDBACK_RELAY_URL: 'https://script.google.com.example.test/macros/s/bad/exec' },
    ]) {
      Object.assign(process.env, config, overrides)
      await f.record('blocking')
      await f.record('rating')
    }
    await f.tick(cutoff)
    expect(await f.rows()).toEqual([])
    expect(f.fetch).not.toHaveBeenCalled()
  })

  it('keeps text, markers and identities out of each alert and digest from actual submissions', async () => {
    const f = fixture()
    const clerkId = 'synthetic-private'
    const userId = await f.t.run((ctx) =>
      ctx.db.insert('users', {
        clerkId,
        name: 'Test',
        email: 'private@example.test',
        createdAt: Date.now(),
      })
    )
    const asUser = f.t.withIdentity({ subject: clerkId })
    const context = { platform: 'ios' as const, screenRoute: 'profile', appVersion: '1.0.0' }
    const content = { title: 'private summary', details: 'private@example.test' }
    await asUser.mutation(api.feedback.submitRating, {
      stars: 3,
      trigger: 'profile_manual',
      note: 'private note',
      context,
    })
    await asUser.mutation(api.feedback.submitBugReport, {
      ...content,
      severity: 'minor',
      source: 'profile',
      context,
    })
    await asUser.mutation(api.feedback.submitFeatureRequest, {
      ...content,
      category: 'other',
      context,
    })
    await f.t.mutation(internal.feedback.recordSignedOutBug, {
      sourceKey: 'synthetic-source',
      receiptKey: 'synthetic-receipt',
      ...content,
      ...context,
      severity: 'blocking',
      control: 'screen',
    })
    await f.drain()
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(1)
    await f.tick(cutoff)
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(2)
    expect(f.mail.sendEmail.mock.calls[1][0].body).toBe(
      'Ratings: 1\nBug reports: 1\nFeature requests: 1'
    )
    const exported = JSON.stringify([
      f.fetch.mock.calls,
      await f.rows(),
      f.mail.sendEmail.mock.calls,
    ])
    for (const field of [userId, 'private', 'profile', 'platform', 'stars', 'sessionId'])
      expect(exported).not.toContain(field)
  })

  it('reserves the last two recipient slots for the digest when blocking reports spike', async () => {
    const f = fixture()
    f.mail.getRemainingDailyQuota.mockReturnValue(2)
    await f.record('blocking')
    await f.drain()
    expect(f.mail.sendEmail).not.toHaveBeenCalled()
    await f.record('bug_report')
    await f.tick(cutoff)
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(1)
    expect(f.mail.sendEmail.mock.calls[0][0].subject).toBe('AsraFit daily feedback')
  })

  it('sends blocking immediately and only one combined daily email to the fixed pair', async () => {
    const f = fixture()
    await f.record('rating')
    await f.record('feature_request')
    await f.record('bug_report')
    await f.record('rating')
    await f.record('blocking')
    await f.drain()
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(1)
    expect(f.mail.sendEmail).toHaveBeenCalledWith({
      to: 'one@example.test',
      bcc: 'two@example.test',
      subject: 'AsraFit blocking bug',
      body: 'Blocking bugs: 1',
    })
    await f.tick(cutoff - 1)
    expect(f.fetch).toHaveBeenCalledTimes(1)
    await f.tick(cutoff)
    await f.record('rating')
    await f.tick(cutoff + minute)
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(2)
    expect(f.mail.sendEmail.mock.calls[1][0].body).toBe(
      'Ratings: 2\nBug reports: 1\nFeature requests: 1'
    )
    const [url, init] = f.fetch.mock.calls[1]
    expect(url).toBe(endpoint)
    expect(JSON.parse(String(init?.body))).toEqual({
      nonce: expect.stringMatching(/^[0-9a-f]{32}$/),
      timestamp: cutoff,
      counts: { rating: 2, feature_request: 1, bug_report: 1, blocking: 0 },
      signature: expect.any(String),
    })
    expect((await f.rows()).map((row) => row.state)).toEqual(['sent', 'sent', 'pending'])
  })

  it('does not dispatch empty batches or send after configuration is removed', async () => {
    const f = fixture()
    await f.tick(cutoff)
    await f.record('blocking')
    delete process.env.FEEDBACK_RELAY_SECRET
    await f.drain()
    expect(f.fetch).not.toHaveBeenCalled()
    const [batch] = await f.rows()
    process.env.FEEDBACK_RELAY_SECRET = secret
    await f.t.run((ctx) => ctx.db.patch(batch._id, { counts: { ...batch.counts, blocking: 0 } }))
    await f.tick(cutoff + minute)
    expect(f.fetch).not.toHaveBeenCalled()
    expect((await f.rows())[0].state).toBe('failed')
  })

  it('leases once, recovers a crashed action and ignores stale completions', async () => {
    const f = fixture()
    await f.record('bug_report')
    const [{ _id: batchId }] = await f.rows()
    const args = { batchId, nonce: 'a'.repeat(32) }
    const { claim, finish } = internal.feedbackNotifications
    expect(await f.t.mutation(claim, args)).toBeNull()
    setTime(cutoff)
    expect(await f.t.mutation(claim, args)).toMatchObject({ attempt: 1 })
    expect(await f.t.mutation(claim, args)).toBeNull()
    setTime(cutoff + 10 * minute)
    expect(await f.t.mutation(claim, { batchId, nonce: 'b'.repeat(32) })).toMatchObject({
      attempt: 2,
      nonce: args.nonce,
    })
    await f.t.mutation(finish, { batchId, attempt: 1, result: 'sent' })
    expect((await f.rows())[0].state).toBe('pending')
    await f.tick(cutoff + 20 * minute)
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(1)
  })
})

describe('authenticated Apps Script delivery', () => {
  it('reuses the receipt after a lost reply without sending again or logging errors', async () => {
    const f = fixture()
    const log = jest.spyOn(console, 'error').mockImplementation(() => {})
    f.fetch.mockImplementationOnce(async (_, init) => {
      f.submit(JSON.parse(String(init?.body)))
      throw new Error('private network error')
    })
    await f.record('blocking')
    await f.drain()
    await f.tick(cutoff)
    expect(f.fetch).toHaveBeenCalledTimes(2)
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(1)
    expect((await f.rows())[0]).toMatchObject({ state: 'sent', attempts: 2 })
    expect(log).not.toHaveBeenCalled()
  })

  it('rejects unsigned changes, stale payloads, extra fields, empty and mixed counts', async () => {
    const f = fixture()
    await f.record('rating')
    await f.tick(cutoff)
    const request = JSON.parse(String(f.fetch.mock.calls[0][1]?.body))
    const { counts } = request
    for (const change of [
      { signature: 'x'.repeat(44) },
      { counts: { ...counts, rating: 3 } },
      { email: 'extra@example.test' },
      { counts: { ...counts, note: 'private' } },
      { counts: { ...counts, rating: 0 } },
      { counts: { ...counts, blocking: 1 } },
      { counts: { ...counts, rating: -1 } },
    ]) {
      expect(f.submit({ ...request, ...change }).result).toBe('rejected')
    }
    setTime(cutoff + 6 * minute)
    expect(f.submit(request).result).toBe('rejected')
    expect(f.lock.tryLock).toHaveBeenCalledTimes(1)
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(1)
  })

  it('waits a day for two recipient slots and then delivers once', async () => {
    const f = fixture()
    f.mail.getRemainingDailyQuota.mockReturnValueOnce(1)
    await f.record('rating')
    await f.tick(cutoff)
    expect((await f.rows())[0]).toMatchObject({ state: 'pending', lastResult: 'quota' })
    await f.tick(cutoff + 1439 * minute)
    expect(f.fetch).toHaveBeenCalledTimes(1)
    expect(f.mail.sendEmail).not.toHaveBeenCalled()
    await f.tick(cutoff + 1440 * minute)
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(1)
    expect((await f.rows())[0].state).toBe('sent')
  })

  it('recovers from lock contention and expires only old relay receipts', async () => {
    const f = fixture()
    const expired = 'feedback_' + 'c'.repeat(32)
    const recent = 'feedback_' + 'd'.repeat(32)
    f.settings[expired] = 'reserved:' + (cutoff - 49 * 60 * minute)
    f.settings[recent] = 'sent:' + (cutoff - 40 * 60 * minute)
    f.lock.tryLock.mockReturnValueOnce(false)
    await f.record('blocking')
    await f.drain()
    expect(f.mail.sendEmail).not.toHaveBeenCalled()
    expect(f.lock.releaseLock).not.toHaveBeenCalled()
    await f.tick(cutoff)
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(1)
    expect(f.lock.releaseLock).toHaveBeenCalledTimes(1)
    expect(f.settings[expired]).toBeUndefined()
    expect(f.settings[recent]).toBeDefined()
  })

  it('stops on persistent quota exhaustion before receipts can expire', async () => {
    const f = fixture()
    f.fetch.mockResolvedValueOnce(new Response(null, { status: 429 }))
    f.mail.getRemainingDailyQuota.mockReturnValue(0)
    await f.record('rating')
    await f.tick(cutoff)
    await f.tick(cutoff + 1440 * minute)
    await f.tick(cutoff + 2880 * minute)
    expect(f.fetch).toHaveBeenCalledTimes(2)
    expect(f.mail.sendEmail).not.toHaveBeenCalled()
    expect((await f.rows())[0]).toMatchObject({ state: 'failed', lastResult: 'quota' })
  })

  it('caps retries for invalid replies, HTTP failures and unsafe redirects', async () => {
    const f = fixture()
    f.fetch
      .mockResolvedValueOnce(new Response('sign in'))
      .mockResolvedValueOnce(Response.json({ result: 'sent', nonce: 'wrong' }))
      .mockResolvedValueOnce(new Response('error', { status: 503 }))
      .mockResolvedValueOnce(Response.redirect('https://example.test/'))
    await f.record('rating')
    for (const delay of [0, 1, 6, 36, 90]) await f.tick(cutoff + delay * minute)
    expect(f.fetch).toHaveBeenCalledTimes(4)
    expect((await f.rows())[0]).toMatchObject({ state: 'failed', lastResult: 'retry' })
  })

  it('retrieves a ContentService reply by GET without forwarding the signed body', async () => {
    const f = fixture()
    const location = 'https://script.googleusercontent.com/macros/echo?example'
    f.fetch.mockImplementationOnce(async (_, init) => {
      const reply = f.submit(JSON.parse(String(init?.body)))
      f.fetch.mockResolvedValueOnce(Response.json(reply))
      return Response.redirect(location)
    })
    await f.record('blocking')
    await f.drain()
    expect(f.fetch.mock.calls[1]).toEqual([
      location,
      { redirect: 'error', signal: expect.anything() },
    ])
    expect((await f.rows())[0].state).toBe('sent')
  })

  it('refuses duplicate recipients and treats ambiguous send failures as terminal', async () => {
    const f = fixture()
    f.settings.FEEDBACK_RECIPIENT_2 = 'ONE@example.test'
    await f.record('blocking')
    await f.drain()
    expect(f.mail.sendEmail).not.toHaveBeenCalled()
    f.settings.FEEDBACK_RECIPIENT_2 = 'two@example.test'
    f.mail.sendEmail.mockImplementationOnce(() => {
      throw new Error('unknown mail outcome')
    })
    await f.record('blocking')
    await f.drain()
    const request = JSON.parse(String(f.fetch.mock.calls[1][1]?.body))
    expect(f.submit(request).result).toBe('uncertain')
    expect(f.mail.sendEmail).toHaveBeenCalledTimes(1)
    expect((await f.rows()).map((row) => row.lastResult)).toEqual(['rejected', 'uncertain'])
  })
})
