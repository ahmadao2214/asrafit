import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ACCESS_CONFIG } from './config.mjs'
import { readContact } from './contact.mjs'
import { DEFAULT_SITE_URL, TERMS_VERSION, legalUrls } from '../lib/legal'

const PAGES = ['privacy', 'terms', 'refunds', 'support', 'delete-account']
const currentPath = (page) =>
  ['privacy', 'terms'].includes(page) ? `${page}/${TERMS_VERSION}` : page
const html = (page) => standalone(currentPath(page))
const standalone = (page) => readFileSync(join(__dirname, page, 'index.html'), 'utf8')

const home = html('.')

describe('public AsraFit site', () => {
  it('points the app, crawler and share metadata at the same public pages', () => {
    const origin = 'https://asrafit.app'
    expect(DEFAULT_SITE_URL).toBe(origin)
    expect(ACCESS_CONFIG.landingUrl).toBe(origin)
    expect(ACCESS_CONFIG.channels.web.url).toBe('https://app.asrafit.app/')
    const sitemap = readFileSync(join(__dirname, 'sitemap.xml'), 'utf8')
    const robots = readFileSync(join(__dirname, 'robots.txt'), 'utf8')
    expect(robots).toContain(`Sitemap: ${origin}/sitemap.xml`)
    const urls = [`${origin}/`, ...Object.values(legalUrls(origin))]
    expect([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]).sort()).toEqual(urls.sort())
    for (const path of ['', ...PAGES]) {
      const page = html(path)
      expect(page).toContain(`rel="canonical" href="${origin}/${currentPath(path)}"`)
      expect(page).toContain(`property="og:url" content="${origin}/${currentPath(path)}"`)
      expect(page).toContain(`property="og:image" content="${origin}/assets/asrafit.png"`)
      expect(page).toMatch(/<title>[^<]*asrafit/i)
      expect(page).not.toMatch(/wanderfit(?:-\w+|\.\w+)/i)
    }
  })

  it('embeds the same policies as the standalone pages and names AsraFit as the operator', () => {
    const docs = JSON.parse(home.match(/^const docs=(.*);$/m)[1])
    for (const page of ['privacy', 'terms', 'refunds', 'delete-account']) {
      const body = html(page).match(/<main[^>]*>([\s\S]*?)<\/main>/)[1]
      expect(docs[page].replace(/ data-doc="[^"]+"/g, '')).toBe(body)
    }
    for (const page of ['privacy', 'terms']) {
      expect(docs[page]).toContain('AsraFit ("we", "us")')
      expect(docs[page]).not.toMatch(/wander[ _-]?fit/i)
      expect(docs[page]).toContain(`Pilot version ${TERMS_VERSION}`)
    }
    expect(docs.terms).toContain('data-doc="privacy"')
    expect(docs.privacy).toContain('data-doc="delete-account"')
    expect(home.replace(/^const docs=.*$/m, '')).not.toMatch(/wander[ _-]?fit/i)
  })

  it('stores exactly the clips and pictures the page uses, and the identity assets', () => {
    // The page names its demo files in the script it loads.
    const [script] = home.match(/\/assets\/demo\/[0-9a-f]{16}\.js(?="><\/script>)/)
    const media = new Set(
      (home + readFileSync(join(__dirname, script), 'utf8')).match(
        /\/assets\/exercises\/[a-f0-9]+\.(?:mp4|webp)/g
      )
    )
    // 46 movements, two athletes, two boards.
    expect([...media].filter((path) => path.endsWith('.mp4')).length).toBe(184)
    // No leftovers: every stored clip and poster is on the page.
    expect(readdirSync(join(__dirname, 'assets/exercises')).length).toBe(media.size)
    for (const path of [
      ...media,
      '/assets/af.svg',
      '/assets/af.png',
      '/assets/asrafit.png',
      '/fonts/Barlow-OFL.txt',
    ]) {
      expect(existsSync(join(__dirname, path))).toBe(true)
    }
  })
})

describe('policy and support pages', () => {
  it.each(['terms', 'privacy'])('keeps the original %s for older app checkboxes', (page) => {
    const original = standalone(page)
    expect(original).toContain('Pilot version 2026-12-16. This')
    expect(original).toContain(`href="/${currentPath(page)}"`)
    expect(html(page)).toContain(`Pilot version ${TERMS_VERSION}.`)
    expect(html(page)).not.toMatch(/href="\/(terms|privacy)"/)
  })

  it.each(['terms', 'privacy'])('still serves every %s revision an athlete accepted', (page) => {
    for (const version of ['2026-12-16.1', '2026-12-17']) {
      const accepted = standalone(`${page}/${version}`)
      expect(accepted).toContain(`Pilot version ${version}. This`)
      // An accepted revision keeps its text, including the operator it named.
      expect(accepted).toContain('WanderFit ("we", "us")')
    }
  })

  it('discloses the optional gender answer, its use and its removal', () => {
    const privacy = html('privacy')
    expect(privacy).toContain('Gender (optional)')
    expect(privacy).toContain('It does not change your training plan')
    expect(privacy).toContain('we keep no record that you declined')
    expect(privacy).toContain(
      'Show the optional gender you add on your private profile, and choose the athlete drawn in your exercise demos.'
    )
    expect(html('delete-account')).toContain('including gender if you added it')
  })

  it('keeps the 2026-12-18 privacy text as accepted, without the exercise-demo line', () => {
    const accepted = standalone('privacy/2026-12-18')
    expect(accepted).toContain('<li>Show the optional gender you add on your private profile.</li>')
    expect(accepted).not.toContain('exercise demos')
  })

  it('offers the optional four free weeks through support in the sign-up FAQ', () => {
    const answer = home.match(/What happens after two weeks\?<\/summary>(.*?)<\/details>/)[1]
    expect(answer).toContain('four more free weeks')
    expect(answer).toContain('href="/support"')
    expect(answer).toContain('Help with the app')
    expect(html('support')).toContain('Help with the app')
    expect(answer).not.toMatch(/\$/)
  })

  it('covers both age prompts and explains the device pause and guardian permission', () => {
    const privacy = html('privacy')
    expect(privacy).toContain('Older versions ask you to choose an age group')
    expect(privacy).toContain('month you completed the check')
    for (const page of [privacy, html('terms')]) {
      expect(page).toContain('month after your 14th birthday')
      expect(page).toContain('30 days')
      expect(page).toContain('parent or legal guardian')
    }
    expect(html('support')).toContain('Leave out your birth date')
  })

  it('keeps the previous assistant policy and its matching terms available', () => {
    expect(standalone('privacy/2026-12-19')).toContain(
      'assistant connections closed until we can limit sign-in to adults'
    )
    expect(standalone('terms/2026-12-19')).toContain('href="/privacy/2026-12-19"')
  })

  it('keeps the adults-only assistant policy as accepted', () => {
    expect(standalone('privacy/2026-12-21')).toContain('Only eligible adults can turn on')
    expect(standalone('terms/2026-12-21')).toContain(
      'eligible adults may use the AsraFit connector'
    )
  })

  it('says an assistant can read sets, weights, maxes and logged sets, which the last policy did not', () => {
    expect(standalone('privacy/2026-12-22')).toContain('each exercise reorder or swap')
    const privacy = html('privacy')
    expect(privacy).toContain('exercises, sets, reps and suggested weights')
    expect(privacy).toContain('your maxes, the workouts you finished')
    expect(privacy).toContain('It can’t read notes you typed')
  })

  it('distinguishes Clerk identity sharing from workout access, which every athlete can turn on', () => {
    expect(html('terms')).toContain('you may use the AsraFit connector')
    const privacy = html('privacy')
    expect(privacy).toContain('including athletes aged 14–17, can sign in through Clerk')
    expect(privacy).toContain(
      'receives your account ID even if <strong>Assistant access</strong> is off'
    )
    expect(privacy).toContain('ChatGPT also receives your email address')
    expect(privacy).toContain('Workout sharing starts off for everyone')
    expect(privacy).toContain('including if you’re 14–17')
    expect(privacy).not.toMatch(/eligible adult|limit sign-in to adults/)
    expect(privacy).toContain('permission applies to your whole AsraFit account')
    expect(privacy).toContain('turn off <strong>Assistant access</strong>')
    expect(privacy).toContain('The switch leaves their sign-ins in place')
  })

  it('discloses linked analytics and distinguishes profile removal from event deletion', () => {
    const privacy = html('privacy')
    for (const term of [
      'Share usage analytics',
      'Expo',
      'Sentry',
      'Older versions may let PostHog',
    ]) {
      expect(privacy).toContain(term)
    }
    expect(privacy).toContain('Share anonymous usage analytics')
    expect(privacy).toContain('With either label, events are linked to your account')
    expect(privacy).toContain('On iPhone and Android, Expo receives')
    for (const page of [privacy, html('delete-account')]) {
      expect(page).toContain('automatic retries')
      expect(page).toContain('PostHog removes events separately')
      expect(page).not.toContain('can no longer be linked')
    }
  })

  it('has a page for every URL the app opens', () => {
    const paths = Object.values(legalUrls('')).map((url) => url.slice(1))
    expect(paths.filter((path) => !existsSync(join(__dirname, path, 'index.html')))).toEqual([])
  })

  it.each(PAGES)('%s has no unfilled placeholder or review marker', (page) => {
    expect(html(page).match(/\{\{|\}\}|ATTORNEY REVIEW|\[Your Name\]|mailto:/g)).toBeNull()
  })

  it.each([...PAGES, '.'])('%s links only to pages and files that exist', (page) => {
    const source = page === '.' ? readFileSync(join(__dirname, 'index.html'), 'utf8') : html(page)
    const links = [...source.matchAll(/(?:href|src)="\/([^"#?]*)/g)].map((m) => m[1])
    const missing = links.filter(
      (link) => link && !existsSync(join(__dirname, link)) && !PAGES.includes(link)
    )
    expect(missing).toEqual([])
  })
})

describe('readContact', () => {
  const valid = {
    topic: 'delete_account',
    email: ' parent@example.test ',
    message: ' Please delete. ',
  }

  it('trims a valid request', () => {
    expect(readContact(valid)).toEqual({
      body: {
        topic: 'delete_account',
        email: 'parent@example.test',
        message: 'Please delete.',
        website: '',
      },
    })
  })

  it.each([
    [{ ...valid, topic: 'other' }, 'topic'],
    [{ ...valid, email: 'not-an-email' }, 'email'],
    [{ ...valid, email: '\tparent@example.test' }, 'email'],
    [{ ...valid, email: 'parent@example.test\n' }, 'email'],
    [{ ...valid, email: 'par\u0085ent@example.test' }, 'email'],
    [{ ...valid, email: 'parent@exa\u200bmple.test' }, 'email'],
    [{ ...valid, email: `${'a'.repeat(250)}@example.museum` }, 'email'],
    [{ ...valid, message: '   ' }, 'message'],
  ])('names the field that is wrong', (input, field) => {
    expect(readContact(input).field).toBe(field)
  })
})
