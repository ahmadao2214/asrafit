import { join } from 'node:path'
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
  // Run the actual inline planner and workout scripts without fetching clips or contacting the API.
  const preview = 'https://landing.test/?preview=1'
  await page.route('**/*', (route) =>
    route.request().url() === preview
      ? route.fulfill({ path: join(__dirname, 'index.html') })
      : route.abort()
  )
  await page.goto(preview)
})

afterEach(async () => {
  await page?.close()
})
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

test('Soccer and Track share the sprint while keeping their own finishing moves', async () => {
  const finishSources = new Set()
  for (const [sport, finish] of [
    ['Soccer', 'Upper 90'],
    ['Track (Distance)', 'Final straight'],
  ]) {
    await page.selectOption('#exampleSport', sport)
    const demo = await page.evaluate((selected) => {
      const sprint = drills.find((video) => video.dataset.slug === 'sprint')
      return {
        finish: document.getElementById('skill').textContent,
        video: document.getElementById('skillScene').getAttribute('src'),
        expectedVideo: skills[selected].light,
        sprint: sprint?.getAttribute('src'),
        source: frames.sprint.light,
        poster: sprint?.getAttribute('poster') === frames.sprint.poster,
      }
    }, sport)
    expect(demo.video).toBe(demo.expectedVideo)
    finishSources.add(demo.video)
    expect(demo.finish).toBe(finish)
    expect(demo.sprint).toBe(demo.source)
    expect(demo.poster).toBe(true)
  }
  expect(finishSources.size).toBe(2)
  // Pin the approved Max clips, so restoring an older video fails here.
  const clips = await page.evaluate(() =>
    [frames.sprint, skills['Track (Distance)']].map(({ light, dark }) => ({ light, dark }))
  )
  expect(clips).toEqual([
    {
      light: '/assets/exercises/f9f83e9254802977.mp4',
      dark: '/assets/exercises/f0b06073d48b7629.mp4',
    },
    {
      light: '/assets/exercises/98841fcb868ca6e5.mp4',
      dark: '/assets/exercises/9a814c90bbd3f42e.mp4',
    },
  ])
})
