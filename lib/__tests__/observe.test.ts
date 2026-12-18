import { OBSERVE_ENABLED, OBSERVE_FILTERED_PARAMS, observeConsent } from '../observe'

describe('observeConsent', () => {
  const base = { enabled: true, platform: 'ios', resolved: true, optedOut: false }

  it('grants a native athlete who shares usage analytics', () => {
    expect(observeConsent(base)).toBe('granted')
    expect(observeConsent({ ...base, platform: 'android' })).toBe('granted')
  })

  it('revokes for an athlete who opted out', () => {
    expect(observeConsent({ ...base, optedOut: true })).toBe('not-granted')
  })

  it('waits while auth and the stored opt-out are unknown', () => {
    expect(observeConsent({ ...base, resolved: false })).toBeNull()
  })

  it('stays off while disabled, even before auth resolves', () => {
    expect(observeConsent({ ...base, enabled: false })).toBe('not-granted')
    expect(observeConsent({ ...base, enabled: false, resolved: false })).toBe('not-granted')
  })

  it('does nothing on web', () => {
    expect(observeConsent({ ...base, platform: 'web' })).toBeNull()
  })
})

describe('Observe defaults', () => {
  it('ships disabled until the privacy policy names Expo', () => {
    expect(OBSERVE_ENABLED).toBe(false)
  })

  it('never exports raw workout ids from routes', () => {
    expect(OBSERVE_FILTERED_PARAMS).toContain('id')
  })
})
