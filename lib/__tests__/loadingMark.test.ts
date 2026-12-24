import {
  continuesLoadingMark,
  launchMarkShows,
  loadingMarkElapsed,
  loadingMarkShows,
  loadingSport,
  rememberAthleteSport,
  rememberedAthleteSport,
  resetLoadingMarkHandover,
  subscribeRememberedSport,
} from '../loadingMark'

describe('loadingSport', () => {
  it('knows a Convex name, a slug and the legacy track name', () => {
    expect(loadingSport('Track (Sprints/Jumps)')).toBe('track-sprints-jumps')
    expect(loadingSport('soccer')).toBe('soccer')
    expect(loadingSport('track')).toBe('track-sprints-jumps')
    expect(loadingSport('Cross Country')).toBe('running')
  })

  it('leaves a missing or unknown sport unknown, never basketball', () => {
    expect(loadingSport(undefined)).toBeNull()
    expect(loadingSport(null)).toBeNull()
    expect(loadingSport('')).toBeNull()
    expect(loadingSport('Quidditch')).toBeNull()
  })
})

describe('remembered sport', () => {
  afterEach(() => rememberAthleteSport(null))

  it('tells subscribers when the sport changes, once per change, until they leave', () => {
    const heard: (string | null)[] = []
    const leave = subscribeRememberedSport(() => heard.push(rememberedAthleteSport()))
    rememberAthleteSport('Soccer')
    rememberAthleteSport('soccer')
    rememberAthleteSport(null)
    leave()
    rememberAthleteSport('Football')
    expect(heard).toEqual(['soccer', null])
  })
})

describe('handing the mark from one screen to the next', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    resetLoadingMarkHandover()
  })
  afterEach(() => {
    jest.useRealTimers()
    resetLoadingMarkHandover()
  })

  it('carries the pen on at the same point across a redirect', () => {
    const gone = loadingMarkShows()
    jest.advanceTimersByTime(1200)
    gone()
    jest.advanceTimersByTime(100)
    expect(continuesLoadingMark()).toBe(true)
    expect(loadingMarkElapsed()).toBe(1300)
    // The next screen's mark is the same drawing, so a third screen carries it on too
    loadingMarkShows()
    jest.advanceTimersByTime(700)
    expect(loadingMarkElapsed()).toBe(2000)
  })

  it('starts a new drawing once the last mark is well gone', () => {
    loadingMarkShows()()
    jest.advanceTimersByTime(1000)
    expect(continuesLoadingMark()).toBe(false)
    expect(loadingMarkElapsed()).toBe(0)
    loadingMarkShows()
    jest.advanceTimersByTime(50)
    expect(loadingMarkElapsed()).toBe(50)
  })

  it('starts the pen from a clean board straight after the launch art', () => {
    const gone = launchMarkShows()
    jest.advanceTimersByTime(3000)
    gone()
    expect(continuesLoadingMark()).toBe(true)
    expect(loadingMarkElapsed()).toBe(0)
    loadingMarkShows()
    jest.advanceTimersByTime(200)
    expect(loadingMarkElapsed()).toBe(200)
  })
})
