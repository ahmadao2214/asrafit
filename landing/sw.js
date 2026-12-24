// Makes repeat visits to the homepage open from the phone, not the network.
// The homepage opens from cache while a fresh copy downloads for the next visit,
// so a new release shows from the second visit after it goes live.
// Fonts, pictures and the demo's scripts are named after their hash, so a cached copy never goes stale.
// Every other request, the clips included, goes to the network as if this file did not exist.
// To switch it off, publish a sw.js that only calls self.registration.unregister().
'use strict'
const PAGES = 'asrafit-pages-2'
const FILES = 'asrafit-files-2'
const HOME = /^\/(index\.html)?$/
const HASHED =
  /^\/(fonts\/\w+\.[0-9a-f]{16}\.woff2|assets\/exercises\/[0-9a-f]{16}\.webp|assets\/demo\/[0-9a-f]{16}\.js)$/

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    Promise.all([
      precache(),
      // Chrome can send every other request straight to the network without starting this worker.
      event
        .addRoutes?.([
          {
            condition: {
              not: {
                or: [
                  { urlPattern: { pathname: '/' } },
                  { urlPattern: { pathname: '/index.html' } },
                  { urlPattern: { pathname: '/fonts/*' } },
                  { urlPattern: { pathname: '/assets/exercises/*.webp' } },
                  { urlPattern: { pathname: '/assets/demo/*.js' } },
                ],
              },
            },
            source: 'network',
          },
        ])
        .catch(() => {}),
    ])
  )
})

// The homepage and the files it preloads, so the second visit needs nothing from the network.
async function precache() {
  const response = await fetch('/', { cache: 'no-cache' })
  if (response.ok) await save(response)
}

// The page goes in last. If one of its files is missing, the previous page stays, which has all of its own.
async function save(response) {
  const html = await response.clone().text()
  const preloads = [...html.matchAll(/<link rel="preload" href="([^"]+)"/g)].map(
    (match) => match[1]
  )
  const files = await caches.open(FILES)
  await Promise.all(
    preloads
      .filter((url) => HASHED.test(url))
      .map(async (url) => (await files.match(url)) ?? files.add(url))
  )
  await (await caches.open(PAGES)).put('/', response)
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name !== PAGES && name !== FILES)
            .map((name) => caches.delete(name))
        )
      )
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== location.origin) return
  if (request.mode === 'navigate' && HOME.test(url.pathname)) event.respondWith(home(event))
  else if (HASHED.test(url.pathname)) event.respondWith(hashed(request))
})

async function home(event) {
  const fresh = fetch('/', { cache: 'no-cache' })
  const saved = fresh.then((response) => response.ok && save(response.clone()))
  event.waitUntil(saved.catch(() => {}))
  return (await (await caches.open(PAGES)).match('/')) ?? fresh
}

async function hashed(request) {
  const cache = await caches.open(FILES)
  const cached = await cache.match(request.url)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) cache.put(request.url, response.clone())
  return response
}
