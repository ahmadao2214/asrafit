// Native sign-in and the simulator helper drive the real sign-in screen:
// Clerk's email code (components/screens/onboarding/SignInScreen.tsx), not the
// old email-and-password form. Clerk test addresses (+clerk_test) on the
// development instance always take the code 424242, so no password is typed
// and no secret is printed.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const code = (text) =>
  text
    .split('\n')
    .filter((line) => !line.trim().startsWith('#'))
    .join('\n')

const EMAIL_CODE_IDS = [
  'sign-in-email-input',
  'sign-in-send-code',
  'sign-in-code-input-digit-0',
  'sign-in-verify-code',
]
const PASSWORD_FORM_IDS = /sign-in-(email|password|submit)\b(?!-)/

describe('sign-in screen ids', () => {
  it('exist on the real sign-in screen', () => {
    const screen = read('components/screens/onboarding/SignInScreen.tsx')
    expect(screen).toContain("testID = 'sign-in-screen'")
    // The route renders the screen with testID "sign-in", so its ids start sign-in-
    expect(read('app/(auth)/sign-in.tsx')).toContain('testID="sign-in"')
    const missing = ['-email-input', '-send-code', '-code-input', '-verify-code'].filter(
      (suffix) => !screen.includes(`\${testID}${suffix}`)
    )
    expect(missing).toEqual([])
    expect(screen).toContain('`${testID}-digit-${index}`')
  })
})

describe('native Maestro sign-in', () => {
  const flow = read('.maestro/native/sign-in.yaml')

  it('uses the email-code steps and Clerk test code', () => {
    const missing = EMAIL_CODE_IDS.filter((id) => !flow.includes(`id: ${id}`))
    expect(missing).toEqual([])
    expect(flow).toContain('- inputText: "424242"')
    expect(flow).toContain('- inputText: ${PERSONA_EMAIL}')
  })

  it('types no password and drives no password form', () => {
    expect(code(flow)).not.toMatch(/PERSONA_PASSWORD/)
    expect(code(flow)).not.toMatch(PASSWORD_FORM_IDS)
  })
})

describe('simulator sign-in helper', () => {
  const helper = read('scripts/sim/sign-in-to-today.sh')
  const cloud = read('scripts/sim/cloud-check.sh')

  it('drives the email-code steps with the Clerk test code', () => {
    const missing = EMAIL_CODE_IDS.filter((id) => !helper.includes(`'id=${id}'`))
    expect(missing).toEqual([])
    expect(helper).toMatch(/ad type 424242/)
    expect(code(helper)).not.toMatch(PASSWORD_FORM_IDS)
  })

  it('needs no password and never prints the test address', () => {
    expect(code(helper)).not.toMatch(/PASSWORD/)
    expect(code(helper)).not.toMatch(/(echo|printf|ts)\b[^\n]*TEST_USER_EMAIL/)
    // cloud-check reads only the address for sign-in, and refuses one that isn't a Clerk test address
    expect(code(cloud)).not.toMatch(/TEST_USER_PASSWORD/)
    expect(cloud).toContain('*+clerk_test@*')
    expect(code(cloud)).not.toMatch(/echo[^\n]*\$TEST_USER_EMAIL/)
  })
})
