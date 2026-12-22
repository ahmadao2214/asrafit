import { ConvexError } from 'convex/values'
import { ACCESS_OFF_MESSAGE } from '../assistantAccess'
import { TOOLS, ToolRefusal, handleMessage, type CallTool } from '../mcpProtocol'

// Made up. The shape of a Convex document ID, but it names no real row.
const SYNTHETIC_ID = 'jd7synthetic0000000000000000test'
const DETAIL = `Document ${SYNTHETIC_ID} not found in gpp_workout_sessions`

const call = (name: string, callTool: CallTool) =>
  handleMessage(
    { jsonrpc: '2.0', id: 'req-1', method: 'tools/call', params: { name, arguments: {} } },
    callTool
  )

const throwing =
  (thrown: unknown): CallTool =>
  async () => {
    throw thrown
  }

describe('a tool that throws', () => {
  const thrown: Array<[string, unknown]> = [
    ['an Error', new Error(DETAIL)],
    ['an Error with a cause', new Error(DETAIL, { cause: new Error(DETAIL) })],
    ['an Error with an empty message', new Error('')],
    ['a ConvexError with text', new ConvexError(DETAIL)],
    ['a ConvexError with data', new ConvexError({ code: 'missing', id: SYNTHETIC_ID })],
    ['a string', DETAIL],
    ['an object', { message: DETAIL, content: [{ text: DETAIL }], structuredContent: DETAIL }],
    ['null', null],
    ['undefined', undefined],
    ['an Error whose text matches the access message', new Error(ACCESS_OFF_MESSAGE)],
    ['an object posing as a refusal', { name: 'ToolRefusal', message: ACCESS_OFF_MESSAGE }],
  ]

  it.each(thrown)('says only that it failed, for every tool, given %s', async (_label, error) => {
    for (const { name } of TOOLS) {
      const response = await call(name, throwing(error))
      expect({ name, response }).toEqual({
        name,
        response: {
          jsonrpc: '2.0',
          id: 'req-1',
          result: { content: [{ type: 'text', text: 'The tool failed' }], isError: true },
        },
      })
      expect(JSON.stringify(response)).not.toContain(SYNTHETIC_ID)
    }
  })
})

it('keeps errors from serializing a tool result out of the reply', async () => {
  const answer = {
    toJSON() {
      throw new Error(DETAIL)
    },
  }
  for (const { name } of TOOLS) {
    expect(await call(name, async () => answer)).toEqual({
      jsonrpc: '2.0',
      id: 'req-1',
      result: { content: [{ type: 'text', text: 'The tool failed' }], isError: true },
    })
  }
})

it('passes on the text of a deliberate refusal and nothing else from it', async () => {
  const refusal = new ToolRefusal('Fixed text', { cause: new Error(DETAIL) })
  for (const { name } of TOOLS) {
    expect(await call(name, throwing(refusal))).toEqual({
      jsonrpc: '2.0',
      id: 'req-1',
      result: { content: [{ type: 'text', text: 'Fixed text' }], isError: true },
    })
  }
})

it('returns what a tool answered, unchanged', async () => {
  const answer = { written: true, reason: 'ok' }
  for (const { name } of TOOLS) {
    expect(await call(name, async () => answer)).toEqual({
      jsonrpc: '2.0',
      id: 'req-1',
      result: {
        content: [{ type: 'text', text: JSON.stringify(answer) }],
        structuredContent: answer,
        isError: false,
      },
    })
  }
})
