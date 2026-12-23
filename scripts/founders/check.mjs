#!/usr/bin/env node
/**
 * Opens the founder page in Chromium with invented people and checks what a founder sees.
 *
 *   node scripts/founders/check.mjs                 # check
 *   node scripts/founders/check.mjs --out <folder>  # check, and keep screenshots and a video
 *
 * Clerk and Convex are played here, so it needs no account and touches no real data. The
 * page runs with the same headers and routes as production.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { VERCEL_CONFIG } from '../release/deploy-web.mjs'

const PUBLIC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public')
const TYPES = { '.html': 'text/html', '.mjs': 'text/javascript', '.css': 'text/css' }
const DAY = 86_400_000
const TABS = ['Go/no-go', 'Overview', 'Usage']

/** Answers a request the way the Vercel routes do. */
function serve() {
  const server = http.createServer((req, res) => {
    let url = new URL(req.url, 'http://x').pathname
    for (const route of VERCEL_CONFIG.routes) {
      if (route.handle || !new RegExp(`^${route.src}$`).test(url)) continue
      for (const [name, value] of Object.entries(route.headers ?? {})) res.setHeader(name, value)
      if (route.dest === '/founders/index.html') url = route.dest
    }
    const file = path.join(PUBLIC, url)
    if (!file.startsWith(PUBLIC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream')
    fs.createReadStream(file).pipe(res)
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

const FEATURES = 'screens today program history profile settings science opened started paused left'
const counts = (values) =>
  Object.fromEntries(FEATURES.split(' ').map((key) => [key, values[key] ?? 0]))

const box = (text, done = false, parent = false) => ({ text, done, parent })

/** The checklist as it was before the founders decided: no Go heading, boxes still open. */
const UNDECIDED = [
  {
    title: 'Before inviting friends and family',
    rank: 2,
    groups: [
      {
        title: 'Azhar',
        checks: [
          box('Fix installation', false, true),
          box('Open the TestFlight link on an iPad', true),
          box('Scan the QR and install on Android'),
        ],
      },
      {
        title: 'Greg',
        checks: [box('Approve training', false, true), box('Timed drills', true), box('Warm-ups')],
      },
    ],
  },
  {
    title: 'Run the 48-hour test',
    rank: 2,
    groups: [{ title: '', checks: [box('iPhone'), box('Android')] }],
  },
]
const GO = 'Go for beta · decided Dec 22'
const DECIDED = [
  {
    title: GO,
    rank: 2,
    groups: [
      { title: '', checks: [box('Pick a flyer', true), box('Post it'), box('Send the email')] },
    ],
  },
  { title: 'Reference', rank: 3, groups: [] },
]
const HOLD = 'Hold · decided Dec 23'
const ticked = (sections) =>
  JSON.parse(JSON.stringify(sections), (key, value) => (key === 'done' ? true : value))
/** A newer Hold above the Go and an old checklist with every box ticked. */
const HELD = [{ title: HOLD, rank: 2, groups: [] }, ...DECIDED, ...ticked(UNDECIDED)]
const withSections = (data, sections) => ({
  ...data,
  launch: { status: 'ok', data: { url: 'https://app.notion.com/', sections } },
})

/** Invented athletes. One name is an attack, to prove names are shown as text. */
export function sampleData(now = Date.now()) {
  const names = [
    'Riley Sample',
    'Jordan Example',
    'Casey Placeholder',
    'Avery Demo',
    'Morgan Specimen',
    '',
    '<img src=x onerror=alert(1)>',
    'Test Phone',
  ]
  const people = names.map((name, i) => ({
    id: `sampleaccount${String(i).padStart(4, '0')}`,
    name,
    ours: name === 'Test Phone',
    createdAt: now - (20 - i) * DAY,
    setupAt: i === 5 ? null : now - (18 - i) * DAY,
  }))
  const finishes = [[0.05, 2, 4], [1, 3], [2], [], [], [], [], [0.1]]
  const training = people.map((person, i) => ({
    id: person.id,
    opened: i < 4 ? finishes[i].length + 1 : 0,
    week1: i < 3 ? 1 : 0,
    week2: i < 2 ? 1 : 0,
    finishes: finishes[i].map((ago) => now - ago * DAY),
  }))
  const pacificDay = (at) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(at)
  const usage = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 2],
    [2, 1],
    [3, 0],
    [3, 5],
    [4, 3],
    [6, 9],
  ].map(([who, ago]) => ({
    userId: people[who].id,
    day: pacificDay(now - ago * DAY),
    seenAt: now - ago * DAY,
    counts: counts({
      screens: 6 - who / 2,
      today: 2,
      program: who % 2,
      history: ago % 2,
      opened: 1,
    }),
  }))
  const sample = {
    at: now,
    people,
    training,
    bugs: [
      {
        userId: people[1].id,
        isNew: true,
        severity: 'blocking',
        platform: 'ios',
        at: now - DAY / 5,
      },
      { userId: null, isNew: false, severity: 'minor', platform: 'web', at: now - 3 * DAY },
      { userId: people[7].id, isNew: true, severity: 'minor', platform: 'ios', at: now - DAY },
    ],
    help: [{ topic: 'support', at: now - 2 * DAY }],
    waitlist: [
      ['athlete_18_plus', 'sample.athlete@example.com', 1],
      ['athlete_14_17', 'sample.teen@example.com', 2, 'sample.parent@example.com'],
      ['parent', 'another.parent@example.com', 3],
      ['athlete_18_plus', 'our.own.test@example.test', 4],
    ].map(([role, email, ago, parentEmail = null]) => ({
      role,
      email,
      parentEmail,
      ours: email.endsWith('.test'),
      at: now - ago * DAY,
    })),
    usage: { status: 'ok', data: usage },
    errors: { status: 'not_connected' },
    work: {
      status: 'ok',
      data: {
        issues: {
          more: false,
          items: [
            {
              number: 12,
              title: 'Example: swap keeps the skipped lift',
              labels: ['P1', 'area:product'],
            },
            {
              number: 14,
              title: 'Example: review warm-ups',
              labels: ['P2', 'greg', 'area:programming'],
            },
            { number: 16, title: 'Example: tidy the settings', labels: ['area:product'] },
          ],
        },
        open: { more: false, items: [{ number: 15, title: 'Example: keyboard fix', draft: true }] },
        merged: { more: true, items: [{ number: 13, title: 'Example: sign-in fix', at: now }] },
      },
    },
  }
  return withSections(sample, DECIDED)
}

/** Stands in for Clerk's script: signed in, with a code still to confirm. */
const FAKE_CLERK = `window.Clerk = {
  loaded: true, user: { id: 'u' }, load: async () => {}, addListener(fn) { window.__clerkChanged = fn }, signOut() { window.__signedOut = true },
  mountSignIn(node) { node.textContent = 'Clerk sign-in' },
  session: {
    getToken: async () => window.__token ?? 'stale',
    startVerification: async () => ({ supportedFirstFactors: [{ strategy: 'email_code', emailAddressId: 'e', safeIdentifier: 'f***@example.test' }] }),
    prepareFirstFactorVerification: async () => {},
    attemptFirstFactorVerification: async ({ code }) => { if (code !== '424242') throw new Error('wrong'); window.__token = 'fresh'; return { status: 'complete' } },
  },
}`

async function play(context, state) {
  await context.route('https://clerk.asrafit.app/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: state.signedOut ? `${FAKE_CLERK};window.Clerk.session = null` : FAKE_CLERK,
      headers: { 'Access-Control-Allow-Origin': '*' },
    })
  )
  await context.route('https://*.convex.site/founders', (route) => {
    const token = route.request().headers().authorization
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization',
    }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (state.answer) return route.fulfill({ ...state.answer, headers })
    if (token !== 'Bearer fresh')
      return route.fulfill({ status: 403, headers, json: { error: 'needs_code' } })
    return route.fulfill({ headers, json: state.data })
  })
}

async function check(base, out) {
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch()
  const size = { width: 390, height: 844 }
  const open = async (state, options = {}, fakeClock = false) => {
    const context = await browser.newContext({
      viewport: size,
      timezoneId: 'Asia/Tokyo',
      ...options,
    })
    await play(context, state)
    const page = await context.newPage()
    if (fakeClock) await page.clock.install()
    const problems = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('dialog', () => problems.push('a name ran as code'))
    page.on('console', (message) => {
      // The sample refusals are expected; a blocked script or style is not
      if (message.type() === 'error' && !/status of 40[13]/.test(message.text()))
        problems.push(message.text())
    })
    await page.goto(`${base}/founders`)
    return { context, page, problems }
  }
  // A full-page picture resizes the page, which would show in the video
  const shot = (page, name) =>
    out && page.screenshot({ path: path.join(out, `${name}.png`), fullPage: page.video() === null })
  const pause = (page, ms = 1100) => (out ? page.waitForTimeout(ms) : undefined)
  try {
    const data = sampleData()
    const state = { data }
    const video = out && { recordVideo: { dir: out, size } }
    const { context, page, problems } = await open(state, video)

    // The extra step, with a wrong code first
    await page.getByRole('button', { name: 'Email me a code' }).click()
    await page.getByLabel(/Code sent to/).fill('111111')
    await page.getByRole('button', { name: 'Open the page' }).click()
    await page.getByText('That code didn’t work').waitFor()
    await pause(page)
    assert.equal(await page.getByText('Riley').count(), 0)
    await page.getByLabel(/Code sent to/).fill('424242')
    await page.getByRole('button', { name: 'Open the page' }).click()

    // Go/no-go opens first
    await page.getByRole('heading', { name: GO, level: 1 }).waitFor()
    assert.deepEqual(await page.getByRole('tab').allInnerTexts(), TABS)
    await page.getByText('2 launch steps left').waitFor()
    assert.equal(await page.getByText('1 of 3 ticked').count(), 1)
    assert.equal(
      await page.locator('#work-line').innerText(),
      '3 open issues (1 P0/P1) · 1 active PR · 1+ merged in 7d'
    )
    await pause(page, 1600)

    // The live work sits under it, on the same tab
    const work = page.locator('#work-section')
    assert.match(
      await work.locator('section', { hasText: 'Waiting on a founder' }).innerText(),
      /Example: review warm-ups\s+P2\s+Greg/
    )
    assert.match(
      await work.locator('section', { hasText: 'In progress' }).innerText(),
      /Example: keyboard fix\s+Draft/
    )
    await work.getByText('Example: sign-in fix').waitFor()
    assert.equal(await page.getByText('GitHub has more than this page reads').count(), 1)
    await shot(page, '1-go-no-go')
    await page.locator('#results').scrollIntoViewIfNeeded()
    const search = page.getByLabel('Search issues')
    const area = page.getByLabel('Area')
    const priority = page.getByLabel('Priority')
    const shown = () => page.locator('#results small').allInnerTexts()
    const total = () => page.locator('#count').innerText()
    assert.equal(await total(), '3 open')
    await pause(page)
    await search.fill('warm')
    assert.deepEqual([await shown(), await total()], [['#14 · Programming'], '1 of 3'])
    await pause(page)
    await search.fill('#16')
    assert.deepEqual(await shown(), ['#16 · Product'])
    await search.fill('')
    await area.selectOption('Product')
    assert.deepEqual(await shown(), ['#12 · Product', '#16 · Product'])
    await pause(page)
    await priority.selectOption('P1')
    assert.deepEqual(await shown(), ['#12 · Product'])
    await shot(page, '1-go-no-go-filtered')
    await pause(page)
    await priority.selectOption('No priority')
    assert.deepEqual(await shown(), ['#16 · Product'])
    await area.selectOption('All')
    await priority.selectOption('P0')
    assert.deepEqual([await shown(), await total()], [[], '0 of 3'])
    await priority.selectOption('All')
    assert.equal(await total(), '3 open')
    await pause(page)

    // Refresh brings new data and keeps the choices, even for an area with no issues left
    const refreshed = async (next) => {
      state.data = { ...next, at: state.data.at + 60_000 }
      const stamp = await page.locator('#stamp').innerText()
      await page.getByRole('button', { name: /^Refresh/ }).click()
      await page.waitForFunction(
        (old) => document.querySelector('#stamp').textContent !== old,
        stamp
      )
    }
    const choices = async () => [
      await search.inputValue(),
      await area.inputValue(),
      await priority.inputValue(),
    ]
    await search.fill('swap')
    await area.selectOption('Product')
    await priority.selectOption('P1')
    await pause(page)
    await refreshed(data)
    await page.locator('#results').scrollIntoViewIfNeeded()
    assert.deepEqual(await choices(), ['swap', 'Product', 'P1'])
    assert.deepEqual([await shown(), await total()], [['#12 · Product'], '1 of 3'])
    await shot(page, '1-go-no-go-filters-kept')
    await pause(page, 1600)
    const fewer = structuredClone(data)
    fewer.work.data.issues.items = fewer.work.data.issues.items.filter(
      ({ number }) => number === 14
    )
    await refreshed(fewer)
    assert.deepEqual(await choices(), ['swap', 'Product', 'P1'])
    assert.deepEqual([await shown(), await total()], [[], '0 of 1'])
    await refreshed(data)
    await search.fill('')
    await area.selectOption('All')
    await priority.selectOption('All')
    assert.equal(await total(), '3 open')

    await page.getByRole('tab', { name: 'Overview' }).click()
    await pause(page)
    const finished = page.locator('#metrics button').nth(1)
    assert.match(await finished.innerText(), /^3\s*Finished a workout/)
    await finished.click()
    const people = page.locator('.people li')
    assert.deepEqual(await people.locator('b').allInnerTexts(), [
      'Riley Sample',
      'Jordan Example',
      'Casey Placeholder',
    ])
    await shot(page, '2-overview')
    await pause(page, 1600)
    await finished.click()
    assert.equal(await people.count(), 0)
    const bugs = page.getByRole('button', { name: /Bug reports/ })
    assert.match(await bugs.innerText(), /1 new\s+1 already reviewed/)
    await bugs.click()
    assert.deepEqual(await people.locator('b').allInnerTexts(), ['Jordan Example', 'Signed out'])
    await pause(page, 1600)
    assert.match(await page.getByRole('link', { name: /App errors/ }).innerText(), /Unknown/)
    await page.getByLabel('Include founder and test accounts').check()
    assert.match(await finished.innerText(), /^4/)
    assert.match(await bugs.innerText(), /2 new/)
    await page.getByLabel('Include founder and test accounts').uncheck()

    // Each bar opens its own list, and the button in use keeps its focus as the page redraws
    const inUse = () => page.evaluate(() => document.activeElement?.dataset.key)
    const today = page.locator('#active .col').last()
    await today.locator('i.t').click()
    assert.match(await page.locator('.people header').innerText(), /finished a workout/)
    await today.click()
    await today.focus()
    await page.keyboard.press('Enter')
    assert.match(await page.locator('.people header').innerText(), /used the app/)
    assert.match(await inUse(), /^active-/)
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: /^Refresh/ }).waitFor()

    await page.getByRole('tab', { name: 'Usage' }).click()
    const volume = page.locator('#volume .col').last()
    await volume.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('button', { name: 'Close list' }).press('Enter')
    assert.match(await inUse(), /^volume-/)
    await volume.click()
    await page.locator('#p2').getByRole('button', { name: '7 days' }).press('Enter')
    assert.equal(await inUse(), 'p2-7')
    await page.locator('#p2').getByRole('button', { name: '28 days' }).click()
    await page.getByRole('button', { name: /^Today/ }).click()
    // Shown as text, not run
    assert.ok((await people.locator('b').allInnerTexts()).includes('<img src=x onerror=alert(1)>'))
    await shot(page, '3-usage')
    await pause(page, 1600)
    await page.getByRole('button', { name: /^Athletes/ }).click()
    assert.deepEqual(await people.locator('b').allInnerTexts(), [
      'sample.athlete@example.com',
      'sample.teen@example.com',
    ])
    assert.match(
      await people.last().innerText(),
      /Age 14 to 17 · Parent: sample\.parent@example\.com/
    )
    await people.last().scrollIntoViewIfNeeded()
    await shot(page, '3-waitlist')
    await pause(page, 1600)
    await page.getByRole('button', { name: /^Parents/ }).click()
    assert.deepEqual(await people.locator('b').allInnerTexts(), ['another.parent@example.com'])
    const withOurs = page.getByLabel('Include founder and test accounts')
    await withOurs.check()
    await page.getByRole('button', { name: /^Athletes/ }).click()
    assert.match(await people.last().innerText(), /our\.own\.test@example\.test\s*Ours/)
    await withOurs.uncheck()

    // Without the Go heading the old gate decides, and a refresh is enough to see it
    await page.getByRole('tab', { name: 'Go/no-go' }).click()
    const refresh = async (sections, heading) => {
      state.data = withSections(data, sections)
      await page.getByRole('button', { name: /^Refresh/ }).click()
      await page.getByRole('heading', { name: heading, level: 1 }).waitFor()
      await page.evaluate(() => scrollTo(0, 0))
    }
    await refresh(UNDECIDED, 'Hold')
    await page.getByText('No invites until every box before inviting is ticked').waitFor()
    assert.equal(await page.getByText('2 of 6 ticked').count(), 1)
    assert.equal(await work.getByText('Example: sign-in fix').count(), 1)
    await shot(page, '4-hold')
    await pause(page, 1600)
    await refresh(ticked(UNDECIDED), 'Every box is ticked')

    // A newer Hold wins over the Go and the ticked checklist below it
    await refresh(HELD, HOLD)
    const decision = page.locator('#launch-section section').first()
    assert.match(
      await decision.innerText(),
      /^Hold · decided Dec 23\s+Invites are paused until the decision changes in Notion\s+Open in Notion$/
    )
    assert.equal(await page.getByText('6 of 6 ticked').count(), 1)
    for (const wrong of [
      'Every box is ticked',
      'You can both decide on invites',
      /needs one heading/,
    ])
      assert.equal(await page.getByText(wrong).count(), 0, `Hold also says ${wrong}`)
    await shot(page, '4-hold-decided')
    await pause(page, 2200)
    // The same with nothing else on the page
    await refresh(HELD.slice(0, 1), HOLD)
    await page.getByText('Invites are paused until the decision changes in Notion').waitFor()

    // A Go with no boxes under it has no steps to count
    await refresh([{ title: 'Go', rank: 2, groups: [] }], 'Go')
    await page.getByText('Decision recorded in Notion').waitFor()
    await refresh(ticked(DECIDED), GO)
    await page.getByText('Every launch step is ticked').waitFor()
    await pause(page, 1600)

    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 })
      for (const name of TABS) {
        await page.getByRole('tab', { name }).click()
        const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
        assert.ok(extra <= 0, `${name} is ${extra}px too wide at ${width}`)
        if (name === TABS[0]) await shot(page, `7-width-${width}`)
      }
    }
    assert.deepEqual(problems, [])
    await context.close()

    // Long names and titles wrap on a small phone
    const long = structuredClone(data)
    long.people[0].name = 'x'.repeat(50)
    long.waitlist[0].email = `${'x'.repeat(60)}@example.com`
    long.launch.data.sections[0].groups[0].checks[1].text = 'convex/__tests__/'.repeat(8)
    long.launch.data.sections[0].title = `Go for ${'x'.repeat(60)}`
    for (const { items } of Object.values(long.work.data))
      for (const item of items) item.title = 'app/components/workout/'.repeat(8)
    const small = await open(
      { data: long, answer: { json: long } },
      { viewport: { width: 320, height: 700 } }
    )
    for (const name of TABS) {
      await small.page.getByRole('tab', { name }).click()
      if (name === 'Overview') await small.page.locator('#metrics button').nth(1).click()
      if (name === 'Usage') await small.page.getByRole('button', { name: /^Athletes/ }).click()
      if (name === TABS[0]) await small.page.getByLabel('Search issues').waitFor()
      const wide = await small.page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll('.people ol, .scroll, #results')]
          .filter((node) => node.scrollWidth > node.clientWidth)
          .map((node) => node.className || node.id || 'page')
      )
      assert.deepEqual(wide, [], `long text overflows on ${name}`)
      await shot(small.page, `6-long-${name.replace(/\W/g, '')}`)
    }
    await small.context.close()

    // What everyone else sees
    const cases = [
      [{ signedOut: true }, 'Clerk sign-in'],
      [
        { answer: { status: 403, body: '{"error":"not_founder"}' } },
        'This page is for the founders',
      ],
      [{ answer: { status: 503, body: '{"error":"unavailable"}' } }, 'The page didn’t load'],
    ]
    for (const [state, text] of cases) {
      const other = await open(state)
      await other.page.getByText(text).waitFor()
      await other.context.close()
    }

    // Another account takes over: names go at once, before the server answers
    const swap = { data }
    const shared = await open(swap)
    await shared.page.getByRole('button', { name: 'Email me a code' }).click()
    await shared.page.getByLabel(/Code sent to/).fill('424242')
    await shared.page.getByRole('button', { name: 'Open the page' }).click()
    await shared.page.getByLabel('Search issues').fill('warm')
    await shared.page.getByLabel('Area').selectOption('Programming')
    await shared.page.getByLabel('Priority').selectOption('P2')
    await shared.page.getByRole('tab', { name: 'Overview' }).click()
    await shared.page.getByLabel('Include founder and test accounts').check()
    await shared.page.locator('#p1').getByRole('button', { name: '28 days' }).click()
    await shared.page.locator('#metrics button').nth(1).click()
    await shared.page.getByText('Riley Sample').waitFor()
    swap.answer = { status: 401, body: '{"error":"signed_out"}' }
    const left = await shared.page.evaluate(() => {
      window.__clerkChanged({ session: { id: 'someone-else' } })
      return document.body.textContent.includes('Riley')
    })
    assert.equal(left, false, 'names stayed on screen after the account changed')
    // Clerk still has a session, so its form would bounce back here forever
    await shared.page.getByRole('button', { name: 'Sign in again' }).waitFor()
    // The next founder starts from the first tab, not from the last person's choices
    swap.answer = undefined
    await shared.page.evaluate(() => window.__clerkChanged({ session: { id: 'another-founder' } }))
    await shared.page.getByRole('heading', { name: GO, level: 1 }).waitFor()
    assert.deepEqual(
      await shared.page.evaluate(() =>
        ['search', 'area', 'priority'].map((id) => document.getElementById(id).value)
      ),
      ['', '', '']
    )
    assert.equal(await shared.page.locator('#count').innerText(), '3 open')
    await shared.page.getByRole('tab', { name: 'Overview' }).click()
    const start = await shared.page.evaluate(() => [
      document.querySelector('#ours input').checked,
      document.querySelector('#p1 [aria-pressed=true]').textContent,
    ])
    assert.deepEqual(start, [false, '7 days'])
    await shared.context.close()

    // Left open, the page closes by itself; a server that says no closes it too
    const idle = { data, answer: { json: data } }
    const left15 = await open(idle, {}, true)
    const names = () => left15.page.evaluate(() => document.body.textContent.includes('Riley'))
    const openNames = async () => {
      await left15.page.getByRole('tab', { name: 'Overview' }).click()
      await left15.page.locator('#metrics button').nth(1).click()
      assert.equal(await names(), true)
    }
    await openNames()
    await left15.page.clock.runFor('10:00')
    await left15.page.keyboard.press('Shift')
    await left15.page.clock.runFor('10:00')
    assert.equal(await names(), true, 'the page closed while in use')
    await left15.page.clock.runFor('06:00')
    assert.equal(await names(), false, 'names stayed on screen while away')
    await left15.page.getByRole('button', { name: 'Open again' }).click()
    await openNames()
    idle.answer = { status: 503, body: '{"error":"unavailable"}' }
    await left15.page.getByRole('button', { name: /^Refresh/ }).click()
    await left15.page.getByText('The page didn’t load').waitFor()
    assert.equal(await names(), false, 'names stayed on screen after a refusal')
    idle.answer = { json: data }
    await left15.page.getByRole('button', { name: 'Try again' }).click()
    await left15.page.getByRole('button', { name: 'Sign out' }).click()
    assert.equal(await left15.page.evaluate(() => window.__signedOut), true)
    await left15.context.close()

    // A service that fails reads as unknown, never as zero
    const unknown = { ...data, usage: { status: 'failed' }, launch: { status: 'failed' } }
    const dark = await open({ data: unknown, answer: { json: unknown } }, { colorScheme: 'dark' })
    // Notion down: it holds, and GitHub's work still shows
    await dark.page.getByText('The Notion checklist isn’t showing').waitFor()
    await dark.page.getByRole('heading', { name: 'Hold', level: 1 }).waitFor()
    await dark.page.getByText('Example: keyboard fix').waitFor()
    assert.equal(await dark.page.locator('#count').innerText(), '3 open')
    await shot(dark.page, '5-notion-down-dark')
    await dark.page.getByRole('tab', { name: 'Overview' }).click()
    assert.match(await dark.page.locator('#metrics button').first().innerText(), /^Unknown/)
    await shot(dark.page, '5-unknown-dark')
    assert.deepEqual(dark.problems, [])
    await dark.context.close()

    // GitHub down, or a backend older than the page: the decision and checklist still show
    for (const work of [{ status: 'failed' }, undefined]) {
      const other = { ...data, work }
      const down = await open({ data: other, answer: { json: other } }, { colorScheme: 'dark' })
      await down.page.getByText('The work in progress isn’t showing').waitFor()
      await down.page.getByRole('heading', { name: GO, level: 1 }).waitFor()
      assert.equal(await down.page.getByText('1 of 3 ticked').count(), 1)
      assert.equal(await down.page.locator('#work-line').count(), 0)
      await shot(down.page, '5-github-down-dark')
      assert.deepEqual(down.problems, [])
      await down.context.close()
    }
  } finally {
    await browser.close()
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--out')
  const out = at > 0 ? path.resolve(process.argv[at + 1]) : undefined
  if (out) fs.mkdirSync(out, { recursive: true })
  const server = await serve()
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    await check(base, out)
    console.log('Founder page: every check passed')
  } finally {
    server.close()
  }
}
