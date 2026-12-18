import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { SPORTS as SEEDED_SPORTS } from '../convex/seedData'
import { launchBrowser } from '../scripts/verify/pw-runner.mjs'

// Opening a page in a real browser can pass Jest's 5-second default on a busy CI runner.
jest.setTimeout(30000)

let browser
let page

beforeAll(async () => {
  browser = await launchBrowser()
})

beforeEach(async () => {
  page = await browser.newPage({ reducedMotion: 'reduce' })
  // A stuck step fails with Playwright's reason (hidden, covered, moving) before Jest's 30-second limit.
  page.setDefaultTimeout(10000)
  // Run the actual inline planner and workout scripts without fetching clips or contacting the API.
  // Serve the fonts: without them a wide fallback headline covers the workout's buttons on Linux.
  const preview = 'https://landing.test/?preview=1'
  await page.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url())
    if (route.request().url() === preview)
      return route.fulfill({ path: join(__dirname, 'index.html') })
    if (/^\/fonts\/\w+\.[0-9a-f]{16}\.woff2$/.test(pathname))
      return route.fulfill({ path: join(__dirname, pathname) })
    return route.abort()
  })
  await page.goto(preview)
  await page.evaluate(() => document.fonts.ready)
})

afterEach(async () => {
  await page?.close()
})

// The drills swap only once their section is near the screen, as when a visitor scrolls to it.
async function showDrills() {
  await page.locator('.progression').scrollIntoViewIfNeeded()
  await page.waitForFunction(() => near)
}
const drillSources = () =>
  page.evaluate(() => [...drills, illustration].map((v) => v.getAttribute('src')))
afterAll(async () => {
  await browser?.close()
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
  expect(await page.textContent('#endTitle')).toBe('Session so far')
  await page.click('#load')
  await page.fill('#editReps', '12')
  await page.fill('#lbs', '42.5')
  await page.click('#editForm button')
  expect(await page.textContent('#log')).toBe('Update set')
  await page.click('#log')
  expect(await page.textContent('#sessionCount')).toBe('1 / 3')
  expect(await page.textContent('#breakdown')).toContain('12 reps · 42.5 lb')
  await page.click('#back')
  await page.click('#later')
  expect(await page.textContent('#sessionCount')).toBe('0 / 3')
  await page.click('#earlier')
  expect(await page.textContent('#startWorkout')).toBe('Resume workout')
  expect(await page.textContent('#lineup')).toContain('Logged · 12 reps · 42.5 lb')
  await page.click('#startWorkout')
  expect(await page.textContent('#exercise')).toBe('Box jump')
})

// Selector order, training category, athlete and finishing move for each sport.
const SPORTS = [
  ['Basketball', 2, 'man', 'Dunk'],
  ['Volleyball', 2, 'woman', 'Spike'],
  ['Soccer', 1, 'man', 'Upper 90'],
  ['Tennis', 3, 'woman', 'Forehand winner'],
  ['Football', 4, 'man', 'Touchdown catch'],
  ['Badminton', 3, 'woman', 'Jump smash'],
  ['Track (Distance)', 1, 'woman', 'Final straight'],
  ['Baseball', 3, 'man', 'Home run'],
  ['Softball', 3, 'woman', 'Home run'],
]

test('both selectors list the nine sports in order and stay in step', async () => {
  const names = SPORTS.map(([name]) => name)
  const picked = () => page.evaluate(() => [$('sport').value, $('exampleSport').value])
  for (const id of ['#sport', '#exampleSport']) {
    const options = await page.locator(`${id} option`).allTextContents()
    expect(options.filter((name) => name !== 'Your sport')).toEqual(names)
  }
  expect(await picked()).toEqual(['Basketball', 'Basketball'])
  await page.selectOption('#sport', 'Softball')
  expect(await picked()).toEqual(['Softball', 'Softball'])
  await page.selectOption('#exampleSport', 'Volleyball')
  expect(await picked()).toEqual(['Volleyball', 'Volleyball'])
  expect(await page.textContent('#supported-sports p')).toContain('You can try nine sports here.')
})

test('each demo category matches the one the app seeds', async () => {
  const demo = await page.evaluate(() => Object.entries(sports))
  expect(demo).toEqual(SPORTS.map(([name, category]) => [name, category]))
  const seeded = new Map(SEEDED_SPORTS.map((sport) => [sport.name, sport.gppCategoryId]))
  expect(demo.filter(([name, category]) => seeded.get(name) !== category)).toEqual([])
})

test.each(['whiteboard', 'chalkboard'])(
  'one athlete stays with each sport through its workout, drills and finish on the %s',
  async (board) => {
    if (board === 'chalkboard') await page.click('#boardSwitch')
    await showDrills()
    const finishes = new Set()
    for (const [sport, , athlete, finish] of SPORTS) {
      await page.selectOption('#exampleSport', sport)
      const demo = await page.evaluate(() => {
        const dark = theme === 'chalkboard'
        const womens = new Set(Object.values(womensFrames).flatMap((v) => [v.light, v.dark]))
        const mens = new Set(Object.values(frames).flatMap((v) => [v.light, v.dark]))
        const who = (src) => (womens.has(src) ? 'woman' : mens.has(src) ? 'man' : 'missing')
        // Every lift the planner can schedule for this sport, not only the first week.
        const lifts = [...schedule.values()].flatMap((day) => day.order.map(clip))
        const rows = [...document.querySelectorAll('#lineup img')]
        return {
          finish: $('skill').textContent,
          label: $('skillScene').getAttribute('aria-label'),
          scene: $('skillScene').getAttribute('src'),
          poster: $('skillScene').getAttribute('poster'),
          expected: skills[$('sport').value][dark ? 'dark' : 'light'],
          expectedPoster: skills[$('sport').value][dark ? 'darkPoster' : 'poster'],
          athletes: [
            ...new Set([
              who($('athlete').getAttribute('src')),
              ...drills.map((v) => who(v.getAttribute('src'))),
              ...lifts.map((x) => who(dark ? x.dark : x.light)),
            ]),
          ],
          themed: drills.every(
            (v) =>
              v.getAttribute('src') ===
              footage(v.dataset.slug, $('sport').value)[dark ? 'dark' : 'light']
          ),
          posters: [
            $('athlete').poster,
            ...drills.map((v) => v.poster),
            ...rows.map((img) => img.src),
          ].filter(
            (src) => !/^data:image\/(?:webp|png)|\/assets\/exercises\/[0-9a-f]{16}\.webp$/.test(src)
          ),
          drills: drills.map((v) => v.nextElementSibling.textContent),
        }
      })
      expect({ sport, finish: demo.finish, athletes: demo.athletes }).toEqual({
        sport,
        finish,
        athletes: [athlete],
      })
      expect(demo.label).toContain(`${sport} · ${finish}. `)
      expect(demo.label).not.toMatch(/\b(wom[ae]n|m[ae]n|female|male|girls?|boys?)\b/i)
      expect([demo.scene, demo.poster]).toEqual([demo.expected, demo.expectedPoster])
      expect(demo.themed).toBe(true)
      expect(demo.posters).toEqual([])
      expect(demo.drills.filter((name) => !name)).toEqual([])
      finishes.add(demo.scene)
    }
    // Softball and Baseball both hit a home run, with their own swings.
    expect(finishes.size).toBe(SPORTS.length)
  }
)

test('Soccer and Track share the approved sprint with different athletes', async () => {
  const clips = await page.evaluate(() =>
    [frames.sprint, womensFrames.sprint, skills['Track (Distance)']].map(({ light, dark, n }) => ({
      light,
      dark,
      n,
    }))
  )
  // Pin the approved Max stride, so restoring an older video fails here.
  expect(clips).toEqual([
    {
      light: '/assets/exercises/f9f83e9254802977.mp4',
      dark: '/assets/exercises/f0b06073d48b7629.mp4',
      n: 150,
    },
    {
      light: '/assets/exercises/c2d2b2da29c9e7ae.mp4',
      dark: '/assets/exercises/7b4edff616cfb7cf.mp4',
      n: 150,
    },
    {
      light: '/assets/exercises/611266b7934baf47.mp4',
      dark: '/assets/exercises/06a86c672be29ac1.mp4',
      n: 180,
    },
  ])
  await showDrills()
  for (const [sport, sprint] of [
    ['Soccer', clips[0]],
    ['Track (Distance)', clips[1]],
  ]) {
    await page.selectOption('#exampleSport', sport)
    expect(await page.evaluate(() => drills[2].getAttribute('src'))).toBe(sprint.light)
  }
})

test('a sport picked far from the drills reloads none of their clips until they come near', async () => {
  // A phone has few video decoders, and the plan sits screens above the drills.
  expect(
    await page.evaluate(
      () => document.querySelector('.progression').getBoundingClientRect().top > 2 * innerHeight
    )
  ).toBe(true)
  const before = await drillSources()
  await page.selectOption('#sport', 'Soccer')
  expect(await page.textContent('#picked')).toBe('Soccer')
  expect(await drillSources()).toEqual(before)
  await showDrills()
  expect(await drillSources()).toEqual(
    await page.evaluate(() => [
      ...pathways.Soccer[0].map((slug) => footage(slug, 'Soccer').light),
      skills.Soccer.light,
    ])
  )
})

test('a new sport recolors the summary board without reallocating its canvases', async () => {
  const sizes = () =>
    page.evaluate(() => [...document.querySelectorAll('#board canvas')].map((c) => c.width))
  const switched = await page.evaluate(() => {
    let resized = 0
    for (const key of ['width', 'height']) {
      const { get, set } = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, key)
      Object.defineProperty(HTMLCanvasElement.prototype, key, {
        configurable: true,
        get,
        set(value) {
          if (this.closest('#board')) resized++
          set.call(this, value)
        },
      })
    }
    const before = $('board').style.background
    $('sport').value = 'Soccer'
    $('sport').dispatchEvent(new Event('change'))
    return { resized, recolored: $('board').style.background !== before }
  })
  expect(switched).toEqual({ resized: 0, recolored: true })
  // A new board size still redraws at the new size.
  const wide = await sizes()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction((was) => {
    const now = [...document.querySelectorAll('#board canvas')].map((c) => c.width)
    return now.every((w, i) => w > 0 && w !== was[i])
  }, wide)
  expect(new Set(await sizes()).size).toBe(1)
})

test('shared lifts keep their timing, and every clip and poster is in the release', async () => {
  const media = await page.evaluate(() => ({
    drift: Object.keys(womensFrames).filter(
      (slug) => frames[slug] && frames[slug].n !== womensFrames[slug].n
    ),
    files: [frames, womensFrames, skills]
      .flatMap(Object.values)
      .flatMap(({ light, dark, poster, darkPoster, thumb }) => [
        light,
        dark,
        poster,
        darkPoster,
        thumb,
      ])
      .filter((src) => src && !src.startsWith('data:')),
  }))
  expect(media.drift).toEqual([])
  expect(media.files.filter((src) => !existsSync(join(__dirname, src)))).toEqual([])
})

test('Pickleball stays hidden with its demo ready to switch on', async () => {
  const demo = await page.evaluate(() => ({
    selectable: 'Pickleball' in sports,
    ready: pathways.Pickleball[0].every((slug) => footage(slug, 'Pickleball') && drillNames[slug]),
    clip: !!skills.Pickleball.light && !!skills.Pickleball.dark,
  }))
  expect(demo).toEqual({ selectable: false, ready: true, clip: true })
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
  const goblet = await page.evaluate(() => clip(active).n)
  expect(calls).toEqual(['play', 'pause', 'seek ' + (Math.round(0.6 * goblet) / 60).toFixed(2)])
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
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (!online || url.origin !== 'https://landing.test') return route.abort()
    if (url.pathname === '/') return route.fulfill({ path: join(__dirname, 'index.html') })
    if (url.pathname === '/sw.js')
      return route.fulfill({ path: join(__dirname, 'sw.js'), contentType: 'text/javascript' })
    if (url.pathname.startsWith('/fonts/'))
      return route.fulfill({ path: join(__dirname, url.pathname) })
    return route.abort()
  })
  const tab = await context.newPage()
  await tab.goto('https://landing.test/?preview=1')
  const saved = await tab.evaluate(async () => {
    await navigator.serviceWorker.ready
    const urls = async (name) => (await (await caches.open(name)).keys()).map((r) => r.url)
    return [...(await urls('asrafit-pages-1')), ...(await urls('asrafit-files-1'))]
  })
  expect(saved.map((url) => url.replace(/\.[0-9a-f]{16}\./, '.#.'))).toEqual([
    'https://landing.test/',
    'https://landing.test/fonts/BarlowCondensed.#.woff2',
    'https://landing.test/fonts/Archivo.#.woff2',
  ])
  online = false
  await tab.reload()
  expect(await tab.textContent('h1')).toContain('Earn your spot')
  await context.close()
})
