import fs from 'node:fs'
import path from 'node:path'
import { isOAuthReturn, redirectOAuthReturn } from '../oauthReturn'

// The scheme the app registers, which Clerk's redirect uses (lib/oauthRedirect.ts).
const appScheme: string = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../../app.json'), 'utf8')
).expo.scheme

describe('isOAuthReturn', () => {
  it("follows the app's URL scheme in app.json", () => {
    expect(isOAuthReturn(`${appScheme}://oauth?rotating_token_nonce=abc`)).toBe(true)
  })

  it('matches the link Clerk returns to, with or without its query', () => {
    const links = [
      'wanderfit://oauth',
      'wanderfit:///oauth',
      'wanderfit://oauth?rotating_token_nonce=abc',
      'wanderfit://oauth/',
      'WANDERFIT://oauth#done',
    ]
    expect(links.filter((link) => !isOAuthReturn(link))).toEqual([])
  })

  it('leaves every other link alone', () => {
    const links = [
      null,
      undefined,
      '',
      '/',
      '/oauth',
      'wanderfit://',
      'wanderfit://oauthx',
      'wanderfit://workout/oauth',
      'wanderfit://(athlete)',
      'https://asrafit.app/oauth',
    ]
    expect(links.filter((link) => isOAuthReturn(link))).toEqual([])
  })
})

describe('redirectOAuthReturn', () => {
  it('drops the OAuth return while the app is running, so no screen opens', () => {
    expect(redirectOAuthReturn({ path: 'wanderfit://oauth?x=1', initial: false })).toBeNull()
  })

  it('opens the root when Android starts the app from the OAuth return', () => {
    expect(redirectOAuthReturn({ path: 'wanderfit://oauth?x=1', initial: true })).toBe('/')
  })

  it('passes every other link through unchanged', () => {
    expect(redirectOAuthReturn({ path: 'wanderfit://workout/abc', initial: false })).toBe(
      'wanderfit://workout/abc'
    )
    expect(redirectOAuthReturn({ path: null, initial: true })).toBeNull()
  })
})
