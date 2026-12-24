// Builds the homepage demo from the app's own code. Run it after changing landing/demo/, or when
// speed.test.mjs or demo.test.mjs says the demo is out of date:
//
//   bun landing/scripts/build-demo.mjs
//
// It writes demo/data.json, puts the two bundles in assets/demo/ under the hash of their contents,
// and points index.html at them.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { demoData } from './demo-data.mjs'

const path = (file) => fileURLToPath(new URL('../' + file, import.meta.url))
writeFileSync(path('demo/data.json'), JSON.stringify(demoData()) + '\n')

mkdirSync(path('assets/demo'), { recursive: true })
for (const file of readdirSync(path('assets/demo'))) rmSync(path('assets/demo/' + file))

async function bundle(entry, format) {
  const { outputs } = await Bun.build({
    entrypoints: [path('demo/' + entry)],
    target: 'browser',
    format,
    minify: true,
  })
  const code = await outputs[0].text()
  const url = `/assets/demo/${createHash('sha256').update(code).digest('hex').slice(0, 16)}.js`
  writeFileSync(path(url.slice(1)), code)
  return url
}
const demo = await bundle('demo.ts', 'iife')
// The burning ball loads on the way to it, so it stays out of the first bundle.
const streak = await bundle('streak.mjs', 'esm')

const files = { streak, ...JSON.parse(readFileSync(path('demo/pictures.json'), 'utf8')) }
const page = readFileSync(path('index.html'), 'utf8')
  .replace(/(<link rel="preload" href=")[^"]+(" as="script">)/, `$1${demo}$2`)
  .replace(/(<script src=")\/assets\/demo\/[^"]*("><\/script>)/, `$1${demo}$2`)
  .replace(/^const files=.*$/m, `const files=${JSON.stringify(files)}`)
writeFileSync(path('index.html'), page)
