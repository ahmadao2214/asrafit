import { APP_NAME } from './appName'

/** The name the athlete gives the connector in their assistant: display copy, matched by nothing at runtime. */
export const CONNECTOR_NAME = APP_NAME

/** What the setup prompt tells the assistant to ask first. */
export const CONNECTOR_FIRST_QUESTION = 'What’s my workout today?'

/**
 * A prompt the athlete pastes into any MCP-capable assistant (Claude, ChatGPT,
 * Cursor and others) to add the WanderFit connector. It carries only the
 * connector address: never the athlete's name, email or any other detail.
 */
export function connectorSetupPrompt(address: string): string {
  return [
    `Please add the ${CONNECTOR_NAME} MCP server so you can read my training program.`,
    '',
    `Address: ${address}`,
    'It is a remote MCP server over HTTP. It signs in with OAuth, so there is no API key.',
    '',
    `If you can add MCP servers yourself, add a remote server named ${CONNECTOR_NAME} with that address.`,
    'If you can’t, tell me where to add it in your settings. It is usually under Connectors, as a custom connector.',
    '',
    `When it’s connected, I’ll sign in with my ${CONNECTOR_NAME} account. Then use it to answer: “${CONNECTOR_FIRST_QUESTION}”`,
  ].join('\n')
}
