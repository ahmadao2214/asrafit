import { athleteSportFor } from '../athleteSport'

// #264: the signed-in routes take the athlete's sport, and never paint the
// default sport while the athlete's sport is still unknown.
describe('athleteSportFor', () => {
  it("uses the loaded program's sport", () => {
    expect(athleteSportFor(true, { sportName: 'Soccer' }, null)).toEqual({
      sport: 'soccer',
      sportPending: false,
    })
  })

  it('follows the program over a stale remembered sport', () => {
    expect(athleteSportFor(true, { sportName: 'Soccer' }, 'basketball').sport).toBe('soccer')
  })

  it('keeps basketball for a basketball athlete', () => {
    expect(athleteSportFor(true, { sportName: 'Basketball' }, null)).toEqual({
      sport: 'basketball',
      sportPending: false,
    })
  })

  it('uses the default once the athlete is known to have no program', () => {
    expect(athleteSportFor(true, null, null)).toEqual({ sport: 'basketball', sportPending: false })
  })

  it('stands in the remembered sport while the program loads', () => {
    expect(athleteSportFor(true, undefined, 'soccer')).toEqual({
      sport: 'soccer',
      sportPending: false,
    })
  })

  it('marks the sport pending while it loads with nothing remembered', () => {
    expect(athleteSportFor(true, undefined, null).sportPending).toBe(true)
  })

  it('is not pending when signed out (the program is never asked for)', () => {
    expect(athleteSportFor(false, undefined, null)).toEqual({
      sport: 'basketball',
      sportPending: false,
    })
  })
})
