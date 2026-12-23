import { TOKEN_RETRY_FIRST_MS, TOKEN_RETRY_MAX_MS, waitForSessionToken } from '../sessionToken'

/** A fetch that gives each answer in turn, then a token. Errors are thrown. */
function setup(answers: (string | null | object)[], signedIn: () => boolean = () => true) {
  const waits: number[] = []
  const fetchToken = jest.fn(async () => {
    const answer = answers.length > 0 ? answers.shift()! : 'token'
    if (answer !== null && typeof answer === 'object') throw answer
    return answer
  })
  const token = waitForSessionToken({
    fetchToken,
    signedIn,
    wait: async (ms) => void waits.push(ms),
  })
  return { token, fetchToken, waits }
}

describe('waitForSessionToken', () => {
  it('gives a token at once when there is one', async () => {
    const { token, waits } = setup(['token'])
    expect(await token).toBe('token')
    expect(waits).toEqual([])
  })

  it('keeps asking while the network is away, whether Clerk returns null or throws', async () => {
    const offline = [null, new Error('network'), { status: 503 }, { status: 429 }, { status: 408 }]
    const { token, fetchToken } = setup([...offline])
    expect(await token).toBe('token')
    expect(fetchToken).toHaveBeenCalledTimes(offline.length + 1)
  })

  it('waits longer each time, up to a limit', async () => {
    const { token, waits } = setup([null, null, null, null, null, null])
    await token
    expect(waits.slice(0, 3)).toEqual([1, 2, 4].map((n) => n * TOKEN_RETRY_FIRST_MS))
    expect(waits.at(-1)).toBe(TOKEN_RETRY_MAX_MS)
  })

  it('says signed out when Clerk refuses the session', async () => {
    const { token, fetchToken } = setup([{ status: 401 }])
    expect(await token).toBeNull()
    expect(fetchToken).toHaveBeenCalledTimes(1)
  })

  it('stops once the athlete signs out while it waits', async () => {
    let asked = 0
    const { token, fetchToken } = setup([null, null, null], () => asked++ < 2)
    expect(await token).toBeNull()
    expect(fetchToken).toHaveBeenCalledTimes(2)
  })
})
