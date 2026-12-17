// Keep the deployed experience self-contained. Policy edits belong on the
// standalone pages, and the desktop QR opens the same choices on a phone.
import { readFileSync, writeFileSync } from 'node:fs'
import { ACCESS_CONFIG } from '../config.mjs'
import { renderQrSvg } from '../qr.mjs'

const home = new URL('../index.html', import.meta.url)
const pages = ['privacy', 'terms', 'refunds', 'delete-account']
const docs = {}
for (const page of pages) {
  const html = readFileSync(new URL(`../${page}/index.html`, import.meta.url), 'utf8')
  const body = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1]
  if (!body) throw new Error(`Missing main content on /${page}`)
  docs[page] = body.replace(/href="\/(.*?)"/g, (link, path) =>
    pages.includes(path) ? `${link} data-doc="${path}"` : link
  )
}

const installs = {}
const qr = renderQrSvg(new URL('/#access', ACCESS_CONFIG.landingUrl).href, {
  label: 'Open AsraFit on your phone',
})
for (const [key, { icon, name, hint, url }] of Object.entries(ACCESS_CONFIG.channels)) {
  if (new URL(url).protocol !== 'https:') throw new Error(`Invalid ${key} destination`)
  installs[key] = [icon, name, hint, url]
}

const source = readFileSync(home, 'utf8')
let result = source
for (const [name, data] of Object.entries({ docs, installs, qr })) {
  const declaration = new RegExp(`^const ${name}=.*$`, 'm')
  if (!declaration.test(result)) throw new Error(`Missing embedded ${name}`)
  // Escape closing script tags in HTML embedded in a JavaScript string.
  const json = JSON.stringify(data).replace(/<\/script/gi, '<\\/script')
  result = result.replace(declaration, () => `const ${name}=${json};`)
}
if (process.argv.includes('--check')) {
  if (result !== source) throw new Error('Run node landing/scripts/sync-homepage.mjs')
} else {
  writeFileSync(home, result)
}
