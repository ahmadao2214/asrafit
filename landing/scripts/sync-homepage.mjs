// Keep the deployed experience self-contained. Policy edits belong on the
// standalone pages, and the desktop QR opens the same choices on a phone.
import { readFileSync, writeFileSync } from 'node:fs'
import { MARK_SVG_PATHS, COLORS } from '../../scripts/brand-assets/build.mjs'
import { ACCESS_CONFIG } from '../config.mjs'
import { renderQrSvg } from '../qr.mjs'

const home = new URL('../index.html', import.meta.url)
const pages = ['privacy', 'terms', 'refunds', 'delete-account']
const policyVersion = '2026-12-22.1'
const docPaths = new Map(
  pages.map((page) => [
    ['privacy', 'terms'].includes(page) ? `${page}/${policyVersion}` : page,
    page,
  ])
)
const docs = {}
for (const [path, page] of docPaths) {
  const html = readFileSync(new URL(`../${path}/index.html`, import.meta.url), 'utf8')
  const body = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1]
  if (!body) throw new Error(`Missing main content on /${page}`)
  docs[page] = body.replace(/href="\/(.*?)"/g, (link, path) =>
    docPaths.has(path) ? `${link} data-doc="${docPaths.get(path)}"` : link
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
// Keep installer and browser icons byte-identical to the mobile artwork.
const check = process.argv.includes('--check')
function sync(path, content) {
  const file = new URL('../' + path, import.meta.url)
  if (check) {
    if (!readFileSync(file).equals(Buffer.from(content))) throw new Error('Stale landing/' + path)
  } else {
    writeFileSync(file, content)
  }
}
for (const [target, sourcePath] of Object.entries({
  'af.svg': 'assets/images/brand/asrafit-icon.svg',
  'af.png': 'public/apple-touch-icon.png',
  'icon.png': 'assets/images/icon.png',
})) {
  sync('assets/' + target, readFileSync(new URL('../../' + sourcePath, import.meta.url)))
}

// The A inherits the text color so the same mark works on light and dark pages.
const mark = `<path fill="currentColor" fill-rule="evenodd" d="${MARK_SVG_PATHS.a}"/><path fill="${COLORS.copper}" d="${MARK_SVG_PATHS.f}"/>`
function metadata(html) {
  return html.replace(
    /((?:rel="canonical" href|property="og:(?:url|image)" content)=")https:\/\/[^/"]+/g,
    (_, prefix) => prefix + ACCESS_CONFIG.landingUrl
  )
}
sync(
  'index.html',
  metadata(
    result.replace(/<g id="mark" stroke="none">.*?<\/g>/, `<g id="mark" stroke="none">${mark}</g>`)
  )
)
for (const path of [...docPaths.keys(), 'support', 'privacy', 'terms']) {
  const file = path + '/index.html'
  const html = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  sync(file, metadata(html.replace(/(<svg class="mark"[^>]*>).*?<\/svg>/, `$1${mark}</svg>`)))
}
for (const file of ['robots.txt', 'sitemap.xml']) {
  const text = readFileSync(new URL('../' + file, import.meta.url), 'utf8')
  sync(
    file,
    text.replace(
      /(Sitemap: |<loc>)https:\/\/[^/]+/g,
      (_, prefix) => prefix + ACCESS_CONFIG.landingUrl
    )
  )
}
