import { PROFILE_NAME_MAX, normalizeProfileName } from '../profileName'

describe('normalizeProfileName', () => {
  it('trims the name it saves', () => {
    expect(normalizeProfileName('  Jordan Lee \n')).toBe('Jordan Lee')
  })

  it('refuses an empty or blank name', () => {
    expect([normalizeProfileName(''), normalizeProfileName('   ')]).toEqual([null, null])
  })

  it(`allows ${PROFILE_NAME_MAX} characters and refuses one more`, () => {
    expect(PROFILE_NAME_MAX).toBe(50)
    expect(normalizeProfileName('a'.repeat(50))).toBe('a'.repeat(50))
    expect(normalizeProfileName(`  ${'a'.repeat(50)}  `)).toBe('a'.repeat(50))
    expect(normalizeProfileName('a'.repeat(51))).toBeNull()
  })
})
