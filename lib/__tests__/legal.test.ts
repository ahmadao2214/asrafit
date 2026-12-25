import {
  DEFAULT_SITE_URL,
  acceptanceParts,
  acceptanceText,
  HEALTH_DISCLAIMER,
  legalUrl,
  legalUrls,
  siteUrl,
  TERMS_VERSION,
} from '../legal'

describe('legalUrl', () => {
  it('uses the landing site when no site URL is set', () => {
    expect(legalUrls(siteUrl(undefined))).toEqual({
      terms: `${DEFAULT_SITE_URL}/terms/${TERMS_VERSION}`,
      privacy: `${DEFAULT_SITE_URL}/privacy/${TERMS_VERSION}`,
      refunds: `${DEFAULT_SITE_URL}/refunds`,
      support: `${DEFAULT_SITE_URL}/support`,
      deleteAccount: `${DEFAULT_SITE_URL}/delete-account`,
    })
    expect(legalUrl('terms', '  ')).toBe(`${DEFAULT_SITE_URL}/terms/${TERMS_VERSION}`)
    expect(legalUrl('privacy', '')).toBe(`${DEFAULT_SITE_URL}/privacy/${TERMS_VERSION}`)
  })

  it('uses EXPO_PUBLIC_SITE_URL when it is set, without a doubled slash', () => {
    expect(legalUrl('terms', 'https://staging.example.test/')).toBe(
      `https://staging.example.test/terms/${TERMS_VERSION}`
    )
    expect(legalUrl('privacy', ' https://example.test ')).toBe(
      `https://example.test/privacy/${TERMS_VERSION}`
    )
  })
})

describe('acceptanceText', () => {
  it('gives 14-17 the parent or legal guardian sentence', () => {
    expect(acceptanceText('14-17')).toBe(
      "I have my parent or legal guardian's permission, and we agree to the Terms, Privacy Policy and Health Disclaimer"
    )
  })

  it('gives 18 and over the short sentence', () => {
    const adult = 'I agree to the Terms, Privacy Policy and Health Disclaimer'
    expect(acceptanceText('18-35')).toBe(adult)
    expect(acceptanceText('36+')).toBe(adult)
  })

  it('links all three documents in either sentence, each with its full name', () => {
    for (const group of ['14-17', '18-35'] as const) {
      const links = acceptanceParts(group).flatMap((p) =>
        typeof p === 'string' ? [] : [[p.link, p.name]]
      )
      expect({ group, links }).toEqual({
        group,
        links: [
          ['terms', 'Terms of Service'],
          ['privacy', 'Privacy Policy'],
          ['disclaimer', 'Health & Fitness Disclaimer'],
        ],
      })
    }
  })
})

describe('copy', () => {
  it('uses the product words and makes no injury-prevention claim', () => {
    const all = [
      acceptanceText('14-17'),
      acceptanceText('18-35'),
      HEALTH_DISCLAIMER.notice,
      ...HEALTH_DISCLAIMER.sections.flatMap((section) => [section.heading, section.body]),
    ].join(' ')
    expect(all).not.toMatch(/\b(user|client|onboarding|waitlist|block|stage)\b/i)
    expect(all).not.toMatch(/injury prevention|prevents? injur/i)
  })

  it('versions the terms by date with an optional same-day revision', () => {
    expect(TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}(?:\.[1-9]\d*)?$/)
  })
})
