import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchBrowser } from '../scripts/verify/pw-runner.mjs'

// Opening a page in a real browser can pass Jest's 5-second default on a busy CI runner.
jest.setTimeout(30000)

let browser
let page

beforeAll(async () => {
  browser = await launchBrowser()
})

const PREVIEW = 'https://landing.test/?preview=1'
// Serve the fonts: without them a wide fallback headline covers the workout's buttons on Linux.
const SERVED = /^\/(fonts\/\w+\.[0-9a-f]{16}\.woff2|assets\/demo\/[0-9a-f]{16}\.js)$/

// Runs the page's own scripts without fetching clips or contacting the API. `requests` gets every path asked for.
const serve = (target, requests = []) =>
  target.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url())
    requests.push(pathname)
    if (route.request().url() === PREVIEW)
      return route.fulfill({ path: join(__dirname, 'index.html') })
    if (SERVED.test(pathname)) return route.fulfill({ path: join(__dirname, pathname) })
    return route.abort()
  })

async function openLanding(options, beforeLoad) {
  const tab = await browser.newPage(options)
  await beforeLoad?.(tab)
  // A stuck step fails with Playwright's reason (hidden, covered, moving) before Jest's 30-second limit.
  tab.setDefaultTimeout(10000)
  await serve(tab)
  await tab.goto(PREVIEW)
  await tab.evaluate(() => document.fonts.ready)
  return tab
}

beforeEach(async () => {
  page = await openLanding({ reducedMotion: 'reduce' })
})

afterEach(async () => {
  await page?.close()
})

afterAll(async () => {
  await browser?.close()
})

test.each([
  [1440, 900],
  [1280, 720],
])('the hero fits in the first %i × %i viewport with reduced motion', async (width, height) => {
  const tab = await openLanding({ viewport: { width, height }, reducedMotion: 'reduce' })
  try {
    const actual = await tab
      .locator('.copy h1, .copy button[data-access]')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const { top, bottom, height } = element.getBoundingClientRect()
          return {
            element: element.tagName,
            inView: height > 0 && top >= 0 && bottom <= innerHeight,
          }
        })
      )
    expect(actual).toEqual([
      { element: 'H1', inView: true },
      { element: 'BUTTON', inView: true },
    ])
  } finally {
    await tab.close()
  }
})

test('the weekly plan keeps at least one day and carries that schedule into the month', async () => {
  const selected = () => page.locator('#days [aria-pressed=true]').allTextContents()
  expect(await selected()).toEqual(['Mon', 'Wed', 'Fri'])
  expect(await page.locator('#grid .train').count()).toBe(3)
  for (const name of ['Wednesday', 'Friday', 'Monday']) {
    await page.getByRole('button', { name, exact: true }).click()
  }
  expect(await page.textContent('#notice')).toBe('Keep one training day.')
  expect(await selected()).toEqual(['Mon'])
  expect(await page.locator('#grid .train').count()).toBe(1)
  await page.click('#month')
  // The first scheduled Monday can be in the following month.
  expect(await page.locator('#grid.month .train[data-dow="1"]').count()).toBeGreaterThan(0)
  expect(await page.locator('#grid .train:not([data-dow="1"])').count()).toBe(0)
  await page.click('#week')
  expect(await page.locator('#grid.week .train').count()).toBe(1)
})

test('updating a logged set replaces its reps and load only in the selected workout', async () => {
  await page.click('#openLift')
  await page.click('#startWorkout')
  await page.click('#log')
  expect(await page.textContent('#did')).toBe('1 set of 3 · 10 reps')
  await page.click('#plus')
  await page.click('#plus')
  await page.click('#load')
  await page.fill('input.lb', '42.5')
  await page.press('input.lb', 'Enter')
  expect(await page.textContent('#log')).toBe('Update set')
  await page.click('#log')
  expect(await page.textContent('#sessionCount')).toBe('1 / 3')
  expect(await page.textContent('#live')).toContain('12 reps · 42.5 lb')
  expect(await page.textContent('#did')).toBe('1 set of 3 · 42.5 lb top set')
  await page.click('#back')
  await page.click('#later')
  expect(await page.textContent('#sessionCount')).toBe('0 / 3')
  await page.click('#earlier')
  expect(await page.textContent('#startWorkout')).toBe('Resume workout')
  expect(await page.textContent('#lineup')).toContain('Logged · 12 reps · 42.5 lb')
  await page.click('#startWorkout')
  expect(await page.textContent('#exercise')).toBe('Romanian deadlift')
})

test('tapping another exercise while typing a load saves it and switches', async () => {
  await page.click('#openLift')
  await page.click('#startWorkout')
  await page.click('#load')
  await page.fill('input.lb', '95')
  await page.click('.logrow:nth-child(3)')
  expect(await page.textContent('#exercise')).toBe('Reverse lunge')
  await page.click('.logrow:nth-child(1)')
  expect(await page.textContent('#loadLabel')).toBe('95 lb')
})

test('Escape leaves the load as it was', async () => {
  await page.click('#openLift')
  await page.click('#startWorkout')
  await page.click('#load')
  await page.fill('input.lb', '95')
  await page.press('input.lb', 'Escape')
  expect(await page.textContent('#loadLabel')).toBe('Add load')
})

// Menu order, and the athlete who stays with each sport.
const SPORTS = [
  ['Basketball', 'man'],
  ['Volleyball', 'woman'],
  ['Soccer', 'man'],
  ['Tennis', 'woman'],
  ['Football', 'man'],
  ['Badminton', 'woman'],
  ['Pickleball', 'man'],
  ['Running', 'woman'],
  ['Baseball', 'man'],
  ['Softball', 'woman'],
]

test('the menu lists the ten sports in order and starts on Soccer', async () => {
  const options = await page.locator('#sport option').allTextContents()
  expect(options).toEqual(SPORTS.map(([name]) => name))
  expect(await page.inputValue('#sport')).toBe('Soccer')
  expect(await page.textContent('#supported-sports p')).toContain('You can try ten sports here.')
})

test.each(['chalkboard', 'whiteboard'])(
  'one athlete stays with each sport through every lift it can plan on the %s',
  async (board) => {
    if (board === 'whiteboard') await page.click('#boardSwitch')
    for (const [sport, athlete] of SPORTS) {
      await page.selectOption('#sport', sport)
      const demo = await page.evaluate(() => {
        const { files: clips, name } = exercises[active]
        return {
          athlete: Object.keys(clips).find((who) =>
            Object.values(clips[who]).includes($('athlete').getAttribute('src'))
          ),
          themed: Object.values(clips).some(
            (own) => own[theme] === $('athlete').getAttribute('src')
          ),
          label: $('athlete').getAttribute('aria-label') === name + ' demonstration',
          stills: phone.style
            .getPropertyValue('--stills')
            .includes(files.stills[sportNow().athlete][theme]),
          // Every lift the planner can schedule for this sport, not only the first week.
          missing: [...schedule.values()]
            .flatMap((day) => day.order)
            .filter((id) => !exercises[id].files[sportNow().athlete]?.[theme]),
        }
      })
      expect({ sport, ...demo }).toEqual({
        sport,
        athlete,
        themed: true,
        label: true,
        stills: true,
        missing: [],
      })
    }
  }
)

test('every clip and picture of the demo is in the release', async () => {
  const used = await page.evaluate(() => JSON.stringify([DEMO.exercises, files]))
  const paths = used.match(/\/assets\/[^"]+/g)
  expect(paths.length).toBeGreaterThan(190)
  expect(paths.filter((path) => !existsSync(join(__dirname, path)))).toEqual([])
})

test('each position marks its place on the field and plans its own category', async () => {
  let checked = 0
  for (const [sport] of SPORTS) {
    await page.selectOption('#sport', sport)
    const { positions = [] } = await page.evaluate(() => sportNow())
    for (const { id, name, category } of positions) {
      // Names sit close together on a small field, so tap the name itself.
      await page.click(`[data-position="${id}"] u`)
      const now = await page.evaluate(() => ({
        pressed: [...document.querySelectorAll('[data-position][aria-pressed=true]')].map(
          (b) => b.dataset.position
        ),
        zones: [...document.querySelectorAll('[data-zone][opacity="1"]')].map(
          (z) => z.dataset.zone
        ),
        role: $('workMeta').textContent.split(' · ')[0],
        lifts: session.order,
      }))
      const planned = await page.evaluate((c) => DEMO.plans[0][c][0], category)
      expect({ sport, ...now, zones: [...new Set(now.zones)] }).toEqual({
        sport,
        pressed: [id],
        zones: [id],
        role: name,
        lifts: planned,
      })
      checked++
    }
    expect(await page.locator('#ask').isVisible()).toBe(positions.length > 0)
  }
  expect(checked).toBeGreaterThan(15)
})

test('the season follows the arrow keys, week by week', async () => {
  const season = page.locator('#seasonChart')
  expect(await season.getAttribute('aria-valuetext')).toBe('Week 12, 3 of 3 workouts')
  await season.press('ArrowLeft')
  expect(await season.getAttribute('aria-valuetext')).toBe('Week 11, 3 of 3 workouts')
  for (let week = 11; week > 8; week--) await season.press('ArrowLeft')
  expect(await season.getAttribute('aria-valuetext')).toBe('Week 8, 2 of 3 workouts')
})

test('the streak follows the app’s rule: one short week burns low, two in a row put it out', async () => {
  const streak = () => page.evaluate(() => [$('count').textContent, $('risk').textContent])
  // The page fills in the weeks with its first frame.
  await page.waitForFunction(() => weeksShown === 12)
  expect(await streak()).toEqual(['12weeks', ''])
  await page.click('[data-week="12"]')
  expect(await streak()).toEqual(['11weeks', 'Train or it goes out'])
  await page.click('[data-week="11"]')
  expect(await streak()).toEqual(['Light it again', ''])
  await page.click('[data-week="12"]')
  expect(await streak()).toEqual(['11weeks', ''])
  // Two short weeks in the middle start the count again from the next one.
  await page.click('[data-week="10"]')
  expect(await streak()).toEqual(['1week', ''])
  await page.click('[data-week="10"]')
  await page.click('[data-week="11"]')
  expect(await streak()).toEqual(['12weeks', ''])
  expect(await page.getAttribute('[data-week="11"]', 'aria-label')).toBe('Week 11, trained')
  // A fire that never burned is not "again".
  for (let week = 1; week <= 12; week++) await page.click(`[data-week="${week}"]`)
  expect(await streak()).toEqual(['One more lights it', ''])
})

test('a phone rolls the ball through the positions, then keeps the one that was tapped', async () => {
  const requests = []
  const tab = await browser.newPage({
    viewport: { width: 412, height: 915 },
    hasTouch: true,
    reducedMotion: 'no-preference',
  })
  tab.setDefaultTimeout(10000)
  await serve(tab, requests)
  await tab.goto(PREVIEW)
  await tab.evaluate(() => document.fonts.ready)
  // `to` is a share of the whole scroll scene.
  const scroll = (to) =>
    tab.evaluate(async (share) => {
      scrollTo(0, start + span * share)
      while (Math.abs(progress - share) > 0.002) await new Promise(requestAnimationFrame)
      return positionNow().name
    }, to)
  try {
    expect(await tab.evaluate(() => pinned)).toBe(true)
    expect([await scroll(0), await scroll(0.045), await scroll(0.09)]).toEqual([
      'Goalkeeper',
      'Midfielder',
      'Striker',
    ])
    await scroll(0.02)
    await tab.tap('[data-position="defender"]')
    expect(await scroll(0.09)).toBe('Defender')
    // The burning ball is a second download, so it waits until the visitor is on the way to it.
    const burning = await tab.evaluate(() => files.streak)
    expect(requests).not.toContain(burning)
    await scroll(0.6)
    await tab.waitForFunction(() => burningFile && burning)
    expect(requests).toContain(burning)
    // Scrolled past in the middle of the bump, the fists have met on the way back.
    await scroll(0.7)
    await scroll(0.95)
    await tab.waitForFunction(() => !bumpFrame)
    await scroll(0.7)
    expect(await tab.evaluate(() => bump.hits)).toBe(1)
    // The scroll adds up the weeks.
    await scroll(0.93)
    const early = await tab.evaluate(() => weeksShown)
    await scroll(1)
    expect(early).toBeLessThan(6)
    expect(await tab.textContent('#count')).toBe('12weeks')
  } finally {
    await tab.close()
  }
})

test('a load typed on a phone is kept while the keyboard shrinks and scrolls the window', async () => {
  const tab = await openLanding({
    viewport: { width: 412, height: 860 },
    hasTouch: true,
    reducedMotion: 'no-preference',
  })
  const at = () => tab.evaluate(() => ({ pinned, progress: +progress.toFixed(3), y: scrollY }))
  try {
    await tab.evaluate(() => scrollTo(0, start + span * stops.get(lift)))
    await tab.waitForFunction(() => Math.abs(progress - stops.get(lift)) < 0.002)
    const before = await at()
    for (const lb of ['95', '105']) {
      await tab.tap('#load')
      await tab.setViewportSize({ width: 412, height: 560 })
      await tab.evaluate(() => scrollBy(0, 100))
      // Two frames: the scene would have moved by now.
      await tab.evaluate(
        () => new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)))
      )
      expect(await tab.evaluate(() => document.activeElement.className)).toBe('lb')
      await tab.keyboard.type(lb)
      await tab.keyboard.press('Enter')
      await tab.setViewportSize({ width: 412, height: 860 })
      await tab.waitForFunction(() => typing === null)
      await tab.waitForFunction((p) => Math.abs(progress - p) < 0.002, before.progress)
      expect(await tab.textContent('#loadLabel')).toBe(lb + ' lb')
      expect(await tab.evaluate(() => lift.inert)).toBe(false)
      expect(await at()).toEqual(before)
    }
    // Scrolling on saves the load and is not pulled back.
    await tab.tap('#load')
    await tab.fill('input.lb', '115')
    await tab.mouse.wheel(0, 400)
    await tab.waitForFunction((y) => typing === null && scrollY > y + 300, before.y)
    expect(await tab.textContent('#loadLabel')).toBe('115 lb')
  } finally {
    await tab.close()
  }
})

test('the runner is asked for again after a failed picture download', async () => {
  const tab = await browser.newPage()
  tab.setDefaultTimeout(10000)
  await tab.clock.install()
  const { runner } = JSON.parse(
    readFileSync(join(__dirname, 'index.html'), 'utf8').match(/^const files=(.*)$/m)[1]
  )
  const pictures = Object.values(runner.chalkboard)
  let down = true
  await tab.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url())
    if (route.request().url() === PREVIEW)
      return route.fulfill({ path: join(__dirname, 'index.html') })
    if (SERVED.test(pathname) || pictures.includes(pathname)) {
      if (down && pictures.includes(pathname)) return route.abort()
      return route.fulfill({ path: join(__dirname, pathname) })
    }
    return route.abort()
  })
  const painted = () =>
    tab.evaluate(() => {
      const canvas = document.getElementById('fire')
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
      return pixels.some((value, i) => i % 4 === 3 && value > 0)
    })
  try {
    await tab.goto(PREVIEW)
    await tab.evaluate(() => {
      $('sport').value = 'Running'
      $('sport').dispatchEvent(new Event('change'))
    })
    const failed = Promise.all(
      pictures.map((picture) => tab.waitForEvent('requestfailed', (r) => r.url().includes(picture)))
    )
    await tab.evaluate(() => scrollTo(0, start + span))
    await tab.clock.runFor(100)
    await failed
    expect(await painted()).toBe(false)
    // Stay on the streak: a later scroll must not be what asks again.
    await tab.clock.runFor(1000)
    expect(await painted()).toBe(false)
    down = false
    const again = tab.waitForEvent('request', (r) =>
      pictures.some((picture) => r.url().includes(picture))
    )
    await tab.clock.runFor(4000)
    await again
    await tab.waitForFunction(() => {
      const canvas = document.getElementById('fire')
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
      return pixels.some((value, i) => i % 4 === 3 && value > 0)
    })
    expect(await painted()).toBe(true)
  } finally {
    await tab.close()
  }
})

test('the burning ball is asked for again after a failed download', async () => {
  const tab = await browser.newPage()
  tab.setDefaultTimeout(10000)
  await tab.clock.install()
  await serve(tab)
  let down = true
  const { streak } = JSON.parse(
    readFileSync(join(__dirname, 'index.html'), 'utf8').match(/^const files=(.*)$/m)[1]
  )
  await tab.route('**' + streak + '*', (route) => (down ? route.abort() : route.fallback()))
  try {
    await tab.goto(PREVIEW)
    const failed = tab.waitForEvent('requestfailed', (r) => r.url().includes(streak))
    await tab.evaluate(() => scrollTo(0, start + span))
    // The clock drives the frames too.
    await tab.clock.runFor(100)
    await failed
    expect(await tab.evaluate(() => burning)).toBe(null)
    down = false
    const again = tab.waitForResponse((r) => r.url().includes(streak + '?2'))
    await tab.clock.runFor(4000)
    await again
    expect(await tab.evaluate(() => burningFile.then(() => !!burning))).toBe(true)
  } finally {
    await tab.close()
  }
})

test('switching sports keeps each sport’s plan and logged sets', async () => {
  await page.selectOption('#sport', 'Volleyball')
  await page.click('#openLift')
  const volleyball = await page.textContent('#lineup')
  await page.click('#startWorkout')
  await page.click('#log')
  expect(await page.textContent('#sessionCount')).toBe('1 / 3')
  // Switch while the workout is open, then come back to it.
  const visit = (sport) =>
    page.evaluate((name) => {
      $('sport').value = name
      $('sport').dispatchEvent(new Event('change'))
      return {
        count: $('sessionCount').textContent,
        video: $('athlete').getAttribute('src'),
        lineup: $('lineup').textContent,
      }
    }, sport)
  const tennis = await visit('Tennis')
  expect(tennis.count).toBe('0 / 3')
  expect(tennis.lineup).not.toBe(volleyball)
  const basketball = await visit('Basketball')
  expect(basketball.count).toBe('0 / 3')
  const back = await visit('Volleyball')
  expect(back.count).toBe('1 / 3')
  expect(back.lineup).toContain('Logged · 10 reps')
  expect(back.video).not.toBe(basketball.video)
})

test('a paused demo plays once to load a frame before scrolling scrubs it', async () => {
  // iOS Safari loads only the metadata of a clip that has not played, so a seek there shows nothing.
  const calls = await page.evaluate(async () => {
    const log = []
    let ready = 1
    let time = 0
    Object.defineProperty(video, 'readyState', { get: () => ready })
    Object.defineProperty(video, 'currentTime', {
      get: () => time,
      set: (t) => {
        log.push('seek ' + t.toFixed(2))
        time = t
      },
    })
    video.play = () => {
      log.push('play')
      return Promise.resolve().then(() => (ready = 4))
    }
    video.pause = () => log.push('pause')
    setFrame(0.5)
    setFrame(0.6)
    await new Promise((resolve) => setTimeout(resolve))
    return log
  })
  const expected = await page.evaluate(() => {
    const { key, frames: count } = exercises[active]
    return ((Math.round((key + 0.6) * count) % count) + 0.5) / 30
  })
  expect(calls).toEqual(['play', 'pause', 'seek ' + expected.toFixed(2)])
})

test('scrolling before the page has loaded does not start the demo clip download', async () => {
  const plays = await page.evaluate(async () => {
    let count = 0
    Object.defineProperty(video, 'readyState', { get: () => 1 })
    video.play = () => (count++, Promise.resolve())
    video.preload = 'none'
    setFrame(0.5)
    const before = count
    video.preload = 'auto'
    setFrame(0.6)
    return [before, count]
  })
  expect(plays).toEqual([0, 1])
})

test('after one visit the homepage opens from the phone, even with no connection', async () => {
  const context = await browser.newContext()
  let online = true
  let home = readFileSync(join(__dirname, 'index.html'), 'utf8')
  const files = {}
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (!online || url.origin !== 'https://landing.test') return route.abort()
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: home })
    if (url.pathname === '/sw.js')
      return route.fulfill({ path: join(__dirname, 'sw.js'), contentType: 'text/javascript' })
    const file = join(__dirname, files[url.pathname] ?? url.pathname)
    if (SERVED.test(url.pathname) && existsSync(file)) return route.fulfill({ path: file })
    return route.abort()
  })
  const tab = await context.newPage()
  await tab.goto('https://landing.test/?preview=1')
  const saved = await tab.evaluate(async () => {
    await navigator.serviceWorker.ready
    const urls = async (name) => (await (await caches.open(name)).keys()).map((r) => r.url)
    return [...(await urls('asrafit-pages-2')), ...(await urls('asrafit-files-2'))]
  })
  // The files download together, so any can finish and be cached first.
  expect(saved.map((url) => url.replace(/[0-9a-f]{16}/, '#')).sort()).toEqual([
    'https://landing.test/',
    'https://landing.test/assets/demo/#.js',
    'https://landing.test/fonts/BarlowCondensed.#.woff2',
    'https://landing.test/fonts/PlusJakartaSans.#.woff2',
  ])
  // A new release is saved with its script or not at all.
  const [script] = home.match(/\/assets\/demo\/[0-9a-f]{16}\.js(?=" as="script")/)
  const next = '/assets/demo/0123456789abcdef.js'
  const savedPageUses = (path) =>
    tab.evaluate(async (file) => (await (await caches.match('/')).text()).includes(file), path)
  home = home.replaceAll(script, next)
  const asked = context.waitForEvent('requestfailed', (r) => r.url().endsWith(next))
  await tab.reload()
  await asked
  expect(await savedPageUses(script)).toBe(true)
  files[next] = script
  await tab.reload()
  while (!(await savedPageUses(next))) await tab.waitForTimeout(50)
  online = false
  await tab.reload()
  expect(await tab.textContent('h1')).toContain('Earn your spot')
  expect(await tab.textContent('#workName')).toBe('Lower Body A')
  await context.close()
})

describe('the scroll cue', () => {
  const cue = (tab) =>
    tab.evaluate(() => {
      const el = document.getElementById('scrollCue')
      const box = el.getBoundingClientRect()
      const buttons = document.querySelector('.choices').getBoundingClientRect()
      return {
        shown: el.classList.contains('on'),
        opacity: getComputedStyle(el).opacity,
        arrows: el.querySelectorAll('svg').length,
        belowButtons: box.top - buttons.bottom,
        inView: box.top >= 0 && box.bottom <= innerHeight,
      }
    })
  const scrollTo = (tab, y) => tab.evaluate((top) => scrollTo(0, top), y)
  const shown = (tab) =>
    tab.waitForFunction(() => document.getElementById('scrollCue').classList.contains('on'))
  // The class goes first: the fade-in also starts at opacity 0.
  const gone = (tab) =>
    tab.waitForFunction(() => {
      const el = document.getElementById('scrollCue')
      return !el.classList.contains('on') && getComputedStyle(el).opacity === '0'
    })

  test.each([
    ['desktop', { width: 1440, height: 900 }],
    ['phone', { width: 412, height: 915 }],
  ])('on a %s it sits just under the buttons, in view', async (_, viewport) => {
    const tab = await openLanding({ viewport, reducedMotion: 'no-preference' })
    try {
      await shown(tab)
      const { belowButtons, inView, arrows } = await cue(tab)
      // The words say scroll; the beta button's arrow is the only one on the first screen.
      expect({ inView, arrows }).toEqual({ inView: true, arrows: 0 })
      expect(belowButtons).toBeGreaterThan(0)
      expect(belowButtons).toBeLessThan(40)
    } finally {
      await tab.close()
    }
  })

  test('leaves on scroll and comes back at the top, also after a reload', async () => {
    const tab = await openLanding({ reducedMotion: 'no-preference' })
    try {
      await shown(tab)
      await scrollTo(tab, 600)
      await gone(tab)
      await scrollTo(tab, 0)
      await shown(tab)
      await scrollTo(tab, 600)
      await gone(tab)
      await scrollTo(tab, 0)
      await tab.reload()
      await shown(tab)
    } finally {
      await tab.close()
    }
  })

  test('a scroll down and back before it appears still shows it', async () => {
    const tab = await openLanding({ reducedMotion: 'no-preference' }, (t) => t.clock.install())
    // Resolves after the page's own scroll listener has run.
    const scrolled = (top) =>
      tab.evaluate(
        (y) =>
          new Promise((done) => {
            addEventListener('scroll', done, { once: true })
            scrollTo(0, y)
          }),
        top
      )
    try {
      await scrolled(200)
      await scrolled(0)
      await tab.clock.runFor(2000)
      expect((await cue(tab)).shown).toBe(true)
    } finally {
      await tab.close()
    }
  })

  test('shows without a fade under reduced motion and still leaves on scroll', async () => {
    await shown(page)
    expect(await cue(page)).toMatchObject({ opacity: '0.8' })
    await scrollTo(page, 600)
    // No fade under reduced motion: it is gone on the next frame.
    await gone(page)
    await scrollTo(page, 0)
    await shown(page)
  })
})
