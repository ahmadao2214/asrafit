import {
  AGE_CHECK_VERSION,
  MINIMUM_AGE,
  ageGroupForAge,
  ageInYears,
  checkAge,
  isValidBirthMonth,
  parseBirthYear,
} from '../ageCheck'

/** Local noon on a day, so time zones can't move the month. */
const on = (year: number, month: number, day = 15) => new Date(year, month - 1, day, 12)

describe('checkAge', () => {
  it('is version 1 with a minimum age of 14', () => {
    expect({ AGE_CHECK_VERSION, MINIMUM_AGE }).toEqual({
      AGE_CHECK_VERSION: 1,
      MINIMUM_AGE: 14,
    })
  })

  it('admits a May 2012 birth month from June 1, 2026, not during May', () => {
    expect(checkAge(5, 2012, on(2026, 5, 31))).toEqual({ status: 'underage' })
    expect(checkAge(5, 2012, new Date(2026, 5, 1, 0, 0))).toEqual({
      status: 'eligible',
      ageGroup: '14-17',
    })
  })

  it('is underage the month before the 14th birthday and well below it', () => {
    expect(checkAge(5, 2012, on(2026, 4))).toEqual({ status: 'underage' })
    expect(checkAge(1, 2020, on(2026, 4))).toEqual({ status: 'underage' })
    expect(checkAge(on(2026, 4).getMonth() + 1, 2026, on(2026, 4))).toEqual({
      status: 'underage',
    })
  })

  it('crosses December to January', () => {
    expect(checkAge(12, 2011, on(2025, 12, 31))).toEqual({
      status: 'underage',
    })
    expect(checkAge(12, 2011, new Date(2026, 0, 1))).toEqual({
      status: 'eligible',
      ageGroup: '14-17',
    })
  })

  it('keeps the 18th birthday month in the youth group, then moves to 18-35', () => {
    expect(checkAge(5, 2008, on(2026, 5))).toEqual({
      status: 'eligible',
      ageGroup: '14-17',
    })
    expect(checkAge(5, 2008, on(2026, 6))).toEqual({
      status: 'eligible',
      ageGroup: '18-35',
    })
  })

  it('puts adults in their groups', () => {
    expect(checkAge(3, 1995, on(2026, 12))).toEqual({
      status: 'eligible',
      ageGroup: '18-35',
    })
    expect(checkAge(3, 1980, on(2026, 12))).toEqual({
      status: 'eligible',
      ageGroup: '36+',
    })
  })

  it('calls impossible answers invalid, not underage', () => {
    const now = on(2026, 12)
    const results = [
      checkAge(0, 2000, now),
      checkAge(13, 2000, now),
      checkAge(1.5, 2000, now),
      checkAge(1, 2027, now),
      checkAge(12, 2026, on(2026, 11)),
      checkAge(1, 1890, now),
    ].map((r) => r.status)
    expect(results).toEqual(['invalid', 'invalid', 'invalid', 'invalid', 'invalid', 'invalid'])
  })
})

describe('helpers', () => {
  it('counts whole years from the month after the birth month', () => {
    expect([ageInYears(5, 2012, on(2026, 5)), ageInYears(5, 2012, on(2026, 6))]).toEqual([13, 14])
  })
  it('maps ages to groups', () => {
    expect([14, 17, 18, 35, 36].map(ageGroupForAge)).toEqual([
      '14-17',
      '14-17',
      '18-35',
      '18-35',
      '36+',
    ])
  })
  it('validates the month range', () => {
    expect(isValidBirthMonth(12, 2000, on(2026, 1))).toBe(true)
    expect(isValidBirthMonth(12, 2026, on(2026, 1))).toBe(false)
  })
  it('parses only four-digit years', () => {
    expect(['2001', ' 1999 ', '99', '20011', 'abcd', ''].map(parseBirthYear)).toEqual([
      2001,
      1999,
      null,
      null,
      null,
      null,
    ])
  })
})
