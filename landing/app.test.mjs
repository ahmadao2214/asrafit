/** @jest-environment jsdom */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ACCESS_CONFIG } from './config.mjs'

const source = readFileSync(join(__dirname, 'index.html'), 'utf8')
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
const success = { ok: true, json: async () => ({ ok: true }) }

function load(path = '/', fetch = jest.fn(async () => success), userAgent = 'Desktop') {
  // Each page owns its event listeners. Run the shipped script with a synthetic
  // origin and fetch, leaving the workout animation and its timers out of jsdom.
  const page = document.implementation.createHTMLDocument()
  page.documentElement.innerHTML = source
  const el = (id) => page.getElementById(id)
  const click = (selector) => page.querySelector(selector).click()
  for (const dialog of page.querySelectorAll('dialog')) {
    dialog.showModal = () => {
      dialog.open = true
    }
    dialog.close = () => {
      dialog.open = false
    }
  }
  el('rescue').scrollIntoView = jest.fn()
  const run = new Function(
    'document',
    'location',
    'fetch',
    'matchMedia',
    'AbortSignal',
    'navigator',
    el('beta-access').textContent
  )
  run(
    page,
    new URL(path, ACCESS_CONFIG.landingUrl),
    fetch,
    () => ({ matches: true }),
    {
      timeout: jest.fn(),
    },
    { userAgent }
  )
  const submit = (email, role = 'athlete_18_plus') => {
    el('role').value = role
    el('role').onchange()
    el('email').value = email
    click('[value="free_beta_only"]')
    el('submitSignup').click()
  }
  return { page, el, click, submit, fetch }
}

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

test('a referred signup posts once, includes the parent email and shows all install links', async () => {
  const { page, el, click, submit, fetch } = load('/?ref=gym-flyer&utm_source=ad')
  click('[data-access]')
  expect(el('access').open).toBe(true)
  el('parentEmail').value = 'parent@example.test'
  submit('Athlete@example.test', 'athlete_14_17')
  el('submitSignup').click()
  await settle()
  expect(fetch).toHaveBeenCalledTimes(1)
  const [url, request] = fetch.mock.calls[0]
  expect(url).toBe('https://fleet-mallard-22.convex.site/waitlist')
  expect(request.method).toBe('POST')
  expect(JSON.parse(request.body)).toMatchObject({
    email: 'athlete@example.test',
    role: 'athlete_14_17',
    parentEmail: 'parent@example.test',
    intent: 'free_beta_only',
    source: 'gym-flyer',
    website: '',
    updateToken: expect.stringMatching(/^[a-f0-9]{64}$/),
  })
  expect(el('links').hidden).toBe(false)
  for (const [key, { url }] of Object.entries(ACCESS_CONFIG.channels)) {
    expect(page.querySelector(`[data-route="${key}"]`).getAttribute('href')).toBe(url)
  }
  expect(localStorage.getItem('betaUnlockedLive')).toBe('true')
})

test.each(['preview', 'motion-lab'])('%s mode opens the beta without saving anything', (mode) => {
  const { el, click, submit, fetch } = load(`/?${mode}=1`)
  click('[data-access]')
  submit('preview@example.test')
  expect(el('links').hidden).toBe(false)
  expect(fetch).not.toHaveBeenCalled()
  expect(localStorage.getItem('betaUnlockedLive')).toBeNull()
})

test.each([
  ['iPhone', 'ios'],
  ['Android', 'android'],
  ['Desktop', 'web'],
])(
  'an existing #access bookmark opens the right primary choice on %s without posting',
  (ua, primary) => {
    const { el, fetch } = load('/?ref=gym-flyer#access', undefined, ua)
    expect(el('routes').querySelector('a.main').dataset.route).toBe(primary)
    expect(el('access').open).toBe(true)
    expect(el('signup').hidden).toBe(true)
    expect(el('links').hidden).toBe(false)
    expect(fetch).not.toHaveBeenCalled()
  }
)

test.each(['web', 'ios', 'android'])('desktop keeps the %s code available to scan', (channel) => {
  const { el, click } = load('/#access')
  const selector = `a[data-route="${channel}"]`
  const link = el('routes').querySelector(selector)
  expect(link.target).toBe('_blank')
  expect(link.relList.contains('noopener')).toBe(true)
  const navigate = jest.fn()
  link.addEventListener('click', navigate)
  click(`button[data-code="${channel}"]`)
  expect(navigate).not.toHaveBeenCalled()
  expect(el('rescue').hidden).toBe(false)
  expect(el('url').value).toBe(ACCESS_CONFIG.channels[channel].url)
  expect(el('code').querySelector('svg')).not.toBeNull()
})

test('a failed request keeps the email and retry token and uses utm_source without ref', async () => {
  const fetch = jest.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce(success)
  const { el, click, submit } = load('/?utm_source=team', fetch)
  click('[data-access]')
  submit('retry@example.test')
  await settle()
  expect(el('problem').hidden).toBe(false)
  expect(el('email').value).toBe('retry@example.test')
  el('submitSignup').click()
  await settle()
  const [first, retry] = fetch.mock.calls.map(([, request]) => JSON.parse(request.body))
  expect(retry.source).toBe('team')
  expect(retry.updateToken).toBe(first.updateToken)
  expect(el('links').hidden).toBe(false)
})

test.each(['success', 'http-error', 'network-error'])(
  'a superseded signup leaves the current form alone after %s',
  async (outcome) => {
    const requests = []
    const fetch = jest.fn(
      () => new Promise((resolve, reject) => requests.push({ resolve, reject }))
    )
    const { el, click, submit } = load('/', fetch)
    click('[data-access]')
    submit('first@example.test')
    el('skip').click()
    click('#access [data-close]')
    click('[data-access]')
    expect(el('submitSignup').disabled).toBe(false)
    submit('second@example.test')
    if (outcome === 'network-error') requests[0].reject(new Error('Offline'))
    else requests[0].resolve(outcome === 'success' ? success : { ok: false })
    await settle()
    expect(el('signup').hidden).toBe(false)
    expect(el('problem').hidden).toBe(true)
    expect(el('submitSignup').disabled).toBe(true)
    expect(el('email').value).toBe('second@example.test')
    requests[1].resolve(success)
    await settle()
    expect(el('links').hidden).toBe(false)
  }
)
