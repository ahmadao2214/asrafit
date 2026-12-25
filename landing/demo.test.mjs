// The homepage demo shows the app's own positions, fields and lifts. When they change in the app,
// run `bun landing/scripts/build-demo.mjs` so the page shows the same.
import { readFileSync } from 'node:fs'
import { demoData } from './scripts/demo-data.mjs'

const committed = JSON.parse(readFileSync(new URL('demo/data.json', import.meta.url), 'utf8'))

describe('homepage demo data', () => {
  it('matches the training in the app', () => {
    expect(committed).toEqual(JSON.parse(JSON.stringify(demoData())))
  })
})
