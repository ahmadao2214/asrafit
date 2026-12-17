import { convexTest } from 'convex-test'
import { convexModules } from '../../jest/convexModules'
import { internal } from '../_generated/api'
import schema from '../schema'
import { bugRateKey } from '../bugIntake'

const fresh = () => convexTest(schema, convexModules())
const example = {
  title: ' Cannot sign in ',
  details: 'Code expired',
  severity: 'blocking',
  platform: 'web',
  screenRoute: 'sign_in',
  control: 'screen',
  appVersion: '1.0.0',
}
function send(
  t: ReturnType<typeof fresh>,
  body: unknown,
  address = '192.0.2.1',
  nonce: string = crypto.randomUUID()
) {
  return t.fetch('/bug-report', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': address,
      'Idempotency-Key': nonce,
    },
    body: JSON.stringify(body),
  })
}

describe('signed-out bug reports', () => {
  const secret = process.env.BUG_REPORT_RATE_LIMIT_SECRET
  beforeEach(() => {
    process.env.BUG_REPORT_RATE_LIMIT_SECRET = 'synthetic-test-only'
  })
  afterEach(() => {
    if (secret === undefined) delete process.env.BUG_REPORT_RATE_LIMIT_SECRET
    else process.env.BUG_REPORT_RATE_LIMIT_SECRET = secret
  })

  it('accepts a minimal report and returns no record identifier', async () => {
    const t = fresh()
    const preflight = await t.fetch('/bug-report', { method: 'OPTIONS' })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*')
    const res = await send(t, example)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
    const [row] = await t.run((ctx) => ctx.db.query('bug_reports').collect())
    expect(row).toMatchObject({
      title: 'Cannot sign in',
      status: 'new',
      source: 'screen',
      severity: 'blocking',
      isInternal: false,
    })
    expect(row.context).toEqual({ screenRoute: 'sign_in', appVersion: '1.0.0', platform: 'web' })
    expect(row).not.toHaveProperty('userId')
    expect(row).not.toHaveProperty('posthogSessionId')
  })

  it('acknowledges a retry without another report, even after a network change', async () => {
    const t = fresh()
    const nonce = crypto.randomUUID()
    expect((await send(t, example, undefined, 'bad-key')).status).toBe(400)
    expect((await send(t, example, undefined, nonce)).status).toBe(200)
    expect((await send(t, example, '192.0.2.5', nonce)).status).toBe(200)
    expect(await t.run((ctx) => ctx.db.query('bug_reports').collect())).toHaveLength(1)
    const counters = await t.run((ctx) => ctx.db.query('waitlist_rate_limits').collect())
    expect(counters.map((c) => c.count)).toEqual([1, 1, 1])
    expect(JSON.stringify(counters)).not.toContain(nonce)
    expect((await send(t, { ...example, details: 'New details' }, undefined, nonce)).status).toBe(
      200
    )
    expect(await t.run((ctx) => ctx.db.query('bug_reports').collect())).toHaveLength(2)
  })

  it('expires only signed-out reports at 90 days, even after recent triage', async () => {
    const t = fresh()
    const now = Date.UTC(2026, 11, 16)
    const cutoff = now - 90 * 24 * 60 * 60 * 1000
    const ids = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {
        name: 'Test',
        email: 'test@example.com',
        clerkId: 'synthetic',
        createdAt: 0,
      })
      const fields = {
        title: 'Title',
        details: 'Details',
        severity: 'minor',
        source: 'screen',
        status: 'in_progress',
        isInternal: false,
        updatedAt: now,
        context: { platform: 'web', screenRoute: 'today', appVersion: '1.0.0' },
      } as const
      return [
        await ctx.db.insert('bug_reports', { ...fields, createdAt: cutoff - 1, status: 'fixed' }),
        await ctx.db.insert('bug_reports', { ...fields, createdAt: cutoff }),
        await ctx.db.insert('bug_reports', { ...fields, createdAt: cutoff + 1 }),
        await ctx.db.insert('bug_reports', { ...fields, createdAt: cutoff - 1, userId }),
      ]
    })
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now)
    try {
      expect(await t.mutation(internal.feedback.expireSignedOutBugs, {})).toBe(2)
      expect(await t.mutation(internal.feedback.expireSignedOutBugs, {})).toBe(0)
      const remaining = await t.run((ctx) => ctx.db.query('bug_reports').collect())
      expect(remaining.map((r) => r._id).sort()).toEqual(ids.slice(2).sort())
    } finally {
      clock.mockRestore()
    }
  })

  it('rejects unknown fields and never echoes credentials or form contents', async () => {
    const t = fresh()
    for (const input of [
      { userId: 'private' },
      { posthogSessionId: 'private' },
      { intake: { sport: 'private' } },
      { screenRoute: '/?token=private' },
      { appVersion: 'private@example.org' },
      { control: 'private' },
      { platform: 'other' },
      { title: ' ' },
      { details: 'x'.repeat(2001) },
      { severity: 'other' },
    ]) {
      const res = await send(t, { ...example, ...input })
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ ok: false })
    }
    expect((await send(t, { ...example, details: 'x'.repeat(17000) })).status).toBe(413)
    expect(await t.run((ctx) => ctx.db.query('bug_reports').collect())).toHaveLength(0)
  })

  it('uses short-lived source limits without storing the address and enforces a global limit', async () => {
    const t = fresh()
    for (let i = 0; i < 5; i++) expect((await send(t, example)).status).toBe(200)
    for (let i = 0; i < 100; i++) expect((await send(t, example)).status).toBe(429)
    expect((await send(t, example, '192.0.2.2')).status).toBe(200)
    const keys = await t.run((ctx) => ctx.db.query('waitlist_rate_limits').collect())
    expect(JSON.stringify(keys)).not.toContain('192.0.2.')
    const global = keys.find((r) => r.key === 'bug-submissions-global')!
    expect(global.count).toBe(6)
    await t.run((ctx) => ctx.db.patch(global._id, { count: 100 }))
    expect((await send(t, example, '192.0.2.3')).status).toBe(429)
    expect(await t.run((ctx) => ctx.db.query('bug_reports').collect())).toHaveLength(6)
    delete process.env.BUG_REPORT_RATE_LIMIT_SECRET
    expect(await bugRateKey('192.0.2.1')).toBe(await bugRateKey(null))
  })
})
