import { CONNECTOR_FIRST_QUESTION, connectorSetupPrompt } from '../connectorPrompt'

const ADDRESS = 'https://happy-otter-123.convex.site/mcp'

describe('connectorSetupPrompt', () => {
  it('names the MCP server and carries the exact address on its own line', () => {
    const prompt = connectorSetupPrompt(ADDRESS)
    expect(prompt).toMatch(/add the WanderFit MCP server/)
    expect(prompt.split('\n')).toContain(`Address: ${ADDRESS}`)
  })

  it('says how to add it as a remote server, and what to ask first', () => {
    const prompt = connectorSetupPrompt(ADDRESS)
    expect(prompt).toMatch(/remote MCP server/)
    expect(prompt).toMatch(/custom connector/)
    expect(prompt).toContain(CONNECTOR_FIRST_QUESTION)
  })

  it('works for any assistant, not only Claude', () => {
    expect(connectorSetupPrompt(ADDRESS)).not.toMatch(/Claude|ChatGPT|Cursor/)
  })

  it('carries nothing about the athlete', () => {
    const prompt = connectorSetupPrompt(ADDRESS)
    expect(prompt).not.toMatch(/@/)
    expect(prompt).not.toMatch(/\bname is\b|\bemail\b/i)
  })
})
