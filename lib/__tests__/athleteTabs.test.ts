import {
  ATHLETE_TAB_IDS,
  ATHLETE_TAB_ROUTE_NAMES,
  ATHLETE_TAB_ROUTES,
  SCREENS_WITH_OWN_TAB_BAR,
  tabForRoute,
} from '../athleteTabs'

describe('athlete tabs', () => {
  it('has the four tabs in order, each with a route', () => {
    expect(ATHLETE_TAB_IDS).toEqual(['today', 'program', 'history', 'profile'])
    expect(ATHLETE_TAB_IDS.map((tab) => ATHLETE_TAB_ROUTES[tab])).toEqual([
      '/(athlete)',
      '/(athlete)/program',
      '/(athlete)/history',
      '/(athlete)/profile',
    ])
    expect(ATHLETE_TAB_IDS.map((tab) => ATHLETE_TAB_ROUTE_NAMES[tab])).toEqual([
      'index',
      'program',
      'history',
      'profile',
    ])
  })

  it('lets only Today and Program draw their own bar', () => {
    expect(SCREENS_WITH_OWN_TAB_BAR).toEqual(['index', 'program'])
  })

  it('keeps the tab a route opens from lit', () => {
    expect(
      ['index', 'program', 'history', 'profile', 'workout', 'training-science', 'whats-new'].map(
        tabForRoute
      )
    ).toEqual(['today', 'program', 'history', 'profile', 'today', 'profile', 'profile'])
  })
})
