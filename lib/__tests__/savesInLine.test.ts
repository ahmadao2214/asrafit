/**
 * Saves of one workout go out one after another (`inTurn`), so one without an
 * answer holds back the next. This runs the real Convex client on a made-up
 * connection: every save gets its answer once there is a connection
 * again. Only a request for a new login that never ends stops it, and then
 * nothing in the app reaches Convex, line or no line.
 */
import { BaseConvexClient } from 'convex/browser'
import { __resetSendsForTests, inTurn } from '../keptSets'

type Message = { type: string; requestId?: number; udfPath?: string; value?: string }

/** What a Convex server does with one client, over connections the test breaks. */
class Server {
  sockets: Socket[] = []
  /** The functions that arrived, with the login they came with. */
  arrived: string[] = []
  isAnswering = true
  time = 1
}
let server: Server
const stamp = (time: number) => {
  const bytes = Buffer.alloc(8)
  bytes.writeUInt32LE(time)
  return bytes.toString('base64')
}

class Socket {
  onopen?: () => void
  onclose?: (event: { code: number; reason: string }) => void
  onmessage?: (event: { data: string }) => void
  onerror?: () => void
  readyState = 1
  login: string | null = null
  version = { querySet: 0, identity: 0, ts: stamp(0) }
  constructor() {
    server.sockets.push(this)
    setTimeout(() => this.onopen?.(), 0)
  }
  close() {
    if (this.readyState === 3) return
    this.readyState = 3
    setTimeout(() => this.onclose?.({ code: 1000, reason: 'closed' }), 0)
  }
  tell(message: object) {
    if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify(message) })
  }
  move(change: Partial<{ querySet: number; identity: number }>) {
    const startVersion = this.version
    this.version = { ...startVersion, ...change, ts: stamp(++server.time) }
    this.tell({ type: 'Transition', startVersion, endVersion: this.version, modifications: [] })
  }
  send(data: string) {
    const message = JSON.parse(data) as Message
    if (message.type === 'Authenticate') {
      this.login = message.value ?? null
      setTimeout(() => this.move({ identity: this.version.identity + 1 }), 0)
    }
    if (message.type !== 'Mutation') return
    const { requestId, udfPath } = message
    server.arrived.push(`${udfPath} ${this.login ? 'signed in' : 'signed out'}`)
    if (!server.isAnswering) return
    setTimeout(() => {
      const isIn = this.login !== null
      const answer = isIn
        ? { success: true, result: null, ts: stamp(++server.time) }
        : { success: false, result: 'Not authenticated' }
      this.tell({ type: 'MutationResponse', requestId, logLines: [], ...answer })
      if (isIn) this.move({})
    }, 0)
  }
}

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
let logins = 0
const token = () => {
  const now = Math.floor(Date.now() / 1000)
  return `${part({ alg: 'none' })}.${part({ iat: now, exp: now + 3600, n: ++logins })}.x`
}
const until = async (holds: () => boolean) => {
  for (let i = 0; i < 400 && !holds(); i++) await new Promise((go) => setTimeout(go, 5))
  expect(holds()).toBe(true)
}

describe('a save without an answer', () => {
  let client: BaseConvexClient
  beforeEach(() => {
    __resetSendsForTests()
    server = new Server()
    client = new BaseConvexClient('https://made-up.convex.cloud', () => {}, {
      webSocketConstructor: Socket as unknown as typeof WebSocket,
      unsavedChangesWarning: false,
      logger: false,
    })
  })
  afterEach(() => client.close())

  it.each([
    [
      'the connection drops',
      () => server.sockets.at(-1)!.close(),
      ['save signed in', 'finish signed in'],
    ],
    [
      'the login runs out',
      () => {
        const socket = server.sockets.at(-1)!
        const baseVersion = socket.version.identity - 1
        socket.tell({
          type: 'AuthError',
          error: 'expired',
          baseVersion,
          authUpdateAttempted: false,
        })
      },
      ['save signed in', 'finish signed in'],
    ],
    [
      'the athlete signs out while it is offline',
      () => {
        client.clearAuth()
        server.sockets.at(-1)!.close()
      },
      // Refused is an answer too. The sets stay on the phone (`keptSets`)
      ['save signed out', 'finish signed out'],
    ],
  ])('doesn’t keep the finish waiting when %s', async (_, then, after) => {
    client.setAuth(
      async () => token(),
      () => {}
    )
    // The client logs in with the token it has, then with a new one
    await until(() => server.sockets.at(-1)?.version.identity === 2)
    server.isAnswering = false
    const send = (name: string) => () => client.mutation(name)
    const settled: string[] = []
    const watch = (name: string) => {
      const done = () => void settled.push(name)
      inTurn('session_1', send(name)).then(done, done)
    }
    watch('save')
    watch('finish')
    await until(() => server.arrived.length === 1)
    expect(server.arrived).toEqual(['save signed in'])
    server.isAnswering = true
    then()
    await until(() => settled.length === 2)
    expect(settled).toEqual(['save', 'finish'])
    // Sent again, and only then the next one
    expect(server.arrived.slice(1)).toEqual(after)
  })
})
