/**
 * Runs the PostHog recorder we ship with in real Chromium, over markup like ours,
 * and reads every byte it would send. Nothing leaves the page.
 */
import { join } from 'node:path'
import type { Browser } from 'playwright-core'
import { launchBrowser } from '../../scripts/verify/pw-runner.mjs'
import { buildWebPostHogConfig } from '../telemetryTransport.web'
import { WEB_REPLAY_PRIVACY } from '../webReplayPrivacy'

jest.setTimeout(30000)

const SDK = join(__dirname, '../../node_modules/posthog-js/dist/array.full.no-external.js')

// Synthetic values. Each names the surface it sits on.
const EXCLUDED = ['EXCLUDED-NAME', 'EXCLUDED-LABEL', 'EXCLUDED-INPUT', 'EXCLUDED-LATER']
const MASKED = ['PLAIN-TEXT', 'PLAIN-LABEL', 'PLAIN-INPUT', 'PLAIN-SVG', 'PLAIN-LATER']

// Only the excluded surface uses these: one from the start, one added later
const EXCLUDED_TAGS = ['"tagName":"mark"', '"tagName":"output"']

const PAGE = `<!doctype html><title>AsraFit</title><body>
  <main id="screen">
    <p>PLAIN-TEXT</p>
    <button aria-label="PLAIN-LABEL">x</button>
    <input value="PLAIN-INPUT">
    <svg><text>PLAIN-SVG</text></svg>
    <canvas width="20" height="20"></canvas>
  </main>
  <section id="excluded" data-ph-no-capture="true">
    <mark aria-label="EXCLUDED-LABEL">EXCLUDED-NAME</mark><input value="EXCLUDED-INPUT">
  </section>`

let browser: Browser

beforeAll(async () => {
  browser = await launchBrowser()
})
afterAll(async () => {
  await browser?.close()
})

/** Everything the recorder produced for the page, as one string. */
async function record(privacy: object | undefined) {
  const page = await browser.newPage()
  try {
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE })
      return route.fulfill({ contentType: 'application/json', body: '{}' })
    })
    await page.goto('https://app.test/')
    await page.addScriptTag({ path: SDK })
    return await page.evaluate(async (session_recording) => {
      const rrweb = (
        window as unknown as {
          __PosthogExtensions__: { rrweb: { record: (options: object) => () => void } }
        }
      ).__PosthogExtensions__.rrweb
      const events: unknown[] = []
      // The options posthog-js builds in _startRecorder: its fixed blockClass, then ours
      const stop = rrweb.record({
        blockClass: 'ph-no-capture',
        maskTextClass: 'ph-mask',
        ...session_recording,
        emit: (event: unknown) => events.push(event),
      })
      const add = (id: string, text: string, tag = 'p') => {
        const node = document.createElement(tag)
        node.textContent = text
        document.getElementById(id)!.append(node)
      }
      add('screen', 'PLAIN-LATER')
      add('excluded', 'EXCLUDED-LATER', 'output')
      await new Promise((resolve) => setTimeout(resolve, 200))
      stop()
      return JSON.stringify(events)
    }, privacy)
  } finally {
    await page.close()
  }
}

const found = (payload: string, markers: string[]) =>
  markers.filter((marker) => payload.includes(marker))

describe('PostHog web replay', () => {
  it('ignores data-ph-no-capture by itself, so the excluded screens need our rules', async () => {
    const payload = await record(undefined)
    expect(found(payload, EXCLUDED)).toContain('EXCLUDED-NAME')
    expect(found(payload, EXCLUDED_TAGS)).toEqual(EXCLUDED_TAGS)
  })

  it('records nothing from an excluded surface and no text, label or drawing elsewhere', async () => {
    const payload = await record(WEB_REPLAY_PRIVACY)
    // It did record the page: the button is there, its label is not
    expect(payload).toContain('"tagName":"button"')
    expect(found(payload, [...EXCLUDED, ...MASKED])).toEqual([])
    // Left out whole, not only masked: the elements inside aren't there either
    expect(found(payload, EXCLUDED_TAGS)).toEqual([])
  })

  it('stays off in the client we ship, with our rules already set', () => {
    const config = buildWebPostHogConfig(
      'https://analytics.invalid',
      { optedOut: false, projectToken: 'phc_test' },
      () => {}
    )
    expect(config.disable_session_recording).toBe(true)
    expect(config.disable_external_dependency_loading).toBe(true)
    expect(config.advanced_disable_flags).toBe(true)
    expect(config.session_recording).toBe(WEB_REPLAY_PRIVACY)
  })
})
