import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'

const read = (path) => readFileSync(new URL(path, import.meta.url))
const page = read('index.html').toString()
const worker = read('sw.js').toString()

describe('homepage weight', () => {
  test('fonts, posters and images are files, not text inside the page', () => {
    // Inline files made the page 940 KB, so phones downloaded and parsed them again on every visit.
    const inline = [...page.matchAll(/data:[\w/+.-]+;base64,[\w+/=]+/g)].map((m) => m[0])
    expect(inline.filter((uri) => uri.length > 1024).map((uri) => uri.slice(0, 40))).toEqual([])
    expect(page.length).toBeLessThan(200_000)
  })

  test('every hashed font, clip, picture and script is named after its contents', () => {
    // The host and sw.js keep these files forever, which is only safe while a new file means a new name.
    const files = [
      ...['assets/exercises/', 'assets/demo/'].flatMap((folder) =>
        readdirSync(new URL(folder, import.meta.url)).map((name) => [
          folder + name,
          name.split('.')[0],
        ])
      ),
      ...readdirSync(new URL('fonts/', import.meta.url))
        .map((name) => /^\w+\.([0-9a-f]{16})\.woff2$/.exec(name))
        .filter(Boolean)
        .map((match) => ['fonts/' + match[0], match[1]]),
    ]
    const sha = (path) => createHash('sha256').update(read(path)).digest('hex').slice(0, 16)
    expect(files.filter(([path, hash]) => sha(path) !== hash).map(([path]) => path)).toEqual([])
  })

  test('the page preloads exactly the fonts its type uses, and each one exists', () => {
    const faces = [...page.matchAll(/@font-face\{[^}]*src:url\(([^)]+)\)/g)].map((m) => m[1])
    const preloads = [...page.matchAll(/<link rel="preload" href="([^"]+)" as="font"/g)].map(
      (m) => m[1]
    )
    expect(faces.length).toBe(2)
    expect(preloads.sort()).toEqual(faces.sort())
    for (const url of faces) expect(read(url.slice(1)).length).toBeGreaterThan(0)
  })

  test('the release holds every file the demo uses and nothing else', () => {
    const used = (page + read('demo/data.json')).match(
      /assets\/(exercises|demo)\/[0-9a-f]{16}\.\w+/g
    )
    const held = ['assets/exercises/', 'assets/demo/'].flatMap((folder) =>
      readdirSync(new URL(folder, import.meta.url)).map((name) => folder + name)
    )
    expect([...new Set(used)].sort()).toEqual(held.sort())
  })
})

// Runs sw.js against an in-memory cache and network.
function loadWorker({ network, addRoutes } = {}) {
  const listeners = {}
  const stores = new Map()
  const requests = []
  const store = (name) => {
    if (!stores.has(name)) stores.set(name, new Map())
    return stores.get(name)
  }
  const fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.url
    requests.push(url)
    return (network ?? ((u) => new Response('network ' + u)))(url, init)
  }
  // Like the Cache API, a path and the full URL name the same entry.
  const key = (url) => new URL(url, 'https://asrafit.app').href
  const caches = {
    open: async (name) => {
      const entries = store(name)
      return {
        match: async (url) => entries.get(key(url))?.clone(),
        put: async (url, response) => void entries.set(key(url), response),
        add: async (url) => void entries.set(key(url), await fetch(url)),
      }
    },
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
  }
  const self = {
    addEventListener: (type, listener) => (listeners[type] = listener),
    skipWaiting: () => {},
    clients: { claim: async () => {} },
  }
  new Function('self', 'caches', 'fetch', 'location', worker)(self, caches, fetch, {
    origin: 'https://asrafit.app',
  })

  async function dispatch(type, extra = {}) {
    const waits = []
    let response
    listeners[type]({
      ...extra,
      addRoutes,
      waitUntil: (promise) => waits.push(promise),
      respondWith: (promise) => (response = promise),
    })
    const result = await response
    await Promise.all(waits)
    return result
  }
  const request = (
    path,
    { mode = 'no-cors', method = 'GET', origin = 'https://asrafit.app' } = {}
  ) => dispatch('fetch', { request: { url: origin + path, mode, method } })
  return { dispatch, request, stores, store, requests }
}

const home = `<link rel="preload" href="/fonts/Barlow.0123456789abcdef.woff2" as="font"><link rel="preload" href="/fonts/plain.woff2" as="font"><link rel="preload" href="/assets/demo/0123456789abcdef.js" as="script">`

describe('sw.js', () => {
  test('installing saves the homepage and the hashed files it preloads', async () => {
    const sw = loadWorker({ network: (url) => new Response(url === '/' ? home : 'font') })
    await sw.dispatch('install')
    expect(await sw.store('asrafit-pages-2').get('https://asrafit.app/').clone().text()).toBe(home)
    expect([...sw.store('asrafit-files-2').keys()]).toEqual([
      'https://asrafit.app/fonts/Barlow.0123456789abcdef.woff2',
      'https://asrafit.app/assets/demo/0123456789abcdef.js',
    ])
  })

  test('a returning visit opens the saved homepage and saves a fresh copy for next time', async () => {
    let version = 'old'
    const sw = loadWorker({ network: () => new Response(version) })
    await sw.dispatch('install')
    version = 'new'
    const opened = await sw.request('/?ref=gym-flyer', { mode: 'navigate' })
    expect(await opened.text()).toBe('old')
    expect(await sw.store('asrafit-pages-2').get('https://asrafit.app/').clone().text()).toBe('new')
    expect(await (await sw.request('/', { mode: 'navigate' })).text()).toBe('new')
  })

  test('a first visit with nothing saved goes to the network', async () => {
    const sw = loadWorker()
    expect(await (await sw.request('/index.html', { mode: 'navigate' })).text()).toBe('network /')
  })

  test('hashed fonts, pictures and scripts come from the network once, then from the phone', async () => {
    const sw = loadWorker()
    for (const path of [
      '/fonts/Barlow.5d9c359fda60a0c6.woff2',
      '/assets/exercises/006dae013a1239b8.webp',
      '/assets/demo/006dae013a1239b8.js',
    ]) {
      expect(await (await sw.request(path)).text()).toContain(path)
      expect(await (await sw.request(path)).text()).toContain(path)
    }
    expect(sw.requests.length).toBe(3)
  })

  test.each([
    ['a clip', '/assets/exercises/00a023ddac07780c.mp4', {}],
    ['a policy page', '/privacy/', { mode: 'navigate' }],
    ['an unhashed font', '/fonts/Archivo-latin-var.woff2', {}],
    ['a signup', '/', { method: 'POST' }],
    ['another site', '/waitlist', { origin: 'https://fleet-mallard-22.convex.site' }],
  ])('%s goes to the network untouched', async (_, path, options) => {
    const sw = loadWorker()
    expect(await sw.request(path, options)).toBeUndefined()
    expect(sw.requests).toEqual([])
  })

  test('activating deletes caches from older versions', async () => {
    const sw = loadWorker()
    sw.store('asrafit-pages-0')
    sw.store('asrafit-files-2')
    await sw.dispatch('activate')
    expect([...sw.stores.keys()]).toEqual(['asrafit-files-2'])
  })

  test('Chrome skips the worker for every other request, and older browsers still install', async () => {
    let routes
    const chrome = loadWorker({ addRoutes: async (r) => void (routes = r) })
    await chrome.dispatch('install')
    expect(routes[0].source).toBe('network')
    expect(routes[0].condition.not.or.map((c) => c.urlPattern.pathname)).toEqual([
      '/',
      '/index.html',
      '/fonts/*',
      '/assets/exercises/*.webp',
      '/assets/demo/*.js',
    ])
    const failing = loadWorker({
      addRoutes: async () => Promise.reject(new TypeError('unsupported')),
    })
    await expect(failing.dispatch('install')).resolves.toBeUndefined()
  })
})
