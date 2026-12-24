import React from 'react'
import { act, fireEvent, render } from '@testing-library/react-native'
import { ConvexError } from 'convex/values'
import { TamaguiProvider } from 'tamagui'
import config from '../../tamagui.config'
import { ASSISTANT_ACCESS_VERSION, ASSISTANT_DISCLOSURE } from '../../lib/assistantAccess'

const mockAllow = jest.fn()
const mockRevoke = jest.fn()
// Whether the server can offer access: an error is a server from before the query existed
let mockGranted = false
let mockEligible: boolean | undefined | Error = true
let mockUser: { _id: string; assistantAccess?: object } = { _id: 'user_1' }

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), navigate: jest.fn() }),
}))
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}))
jest.mock('convex/react', () => ({
  useConvex: () => ({}),
  useQuery: () => undefined,
  useQueries: () => ({
    status:
      typeof mockEligible === 'boolean'
        ? { eligible: mockEligible, granted: mockGranted }
        : mockEligible,
  }),
  useMutation: (reference: never) => {
    const name = jest.requireActual('convex/server').getFunctionName(reference)
    if (name === 'assistantAccess:allow') return mockAllow
    if (name === 'assistantAccess:revoke') return mockRevoke
    return jest.fn()
  },
  useAction: () => jest.fn(),
}))
jest.mock('@clerk/clerk-expo', () => ({ useClerk: () => ({ signOut: jest.fn() }) }))
jest.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ user: mockUser, isLoading: false, hasCompletedIntake: true }),
}))

import AthleteSettingsScreen from '../(athlete)/settings'
import { AssistantAccessSheet } from '../../components/settings/AssistantAccessSheet'

const ui = (
  <TamaguiProvider config={config}>
    <AthleteSettingsScreen />
  </TamaguiProvider>
)
const ALLOWED = { version: ASSISTANT_ACCESS_VERSION, allowedAt: 1 }

// Sheet mount + Tamagui animations are slow on a cold CI runner.
jest.setTimeout(20000)

async function press(screen: ReturnType<typeof render>, testID: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId(testID))
  })
}

/** The assistant setup sits behind one row that starts closed (#267): open it first. */
function openAssistant(screen: ReturnType<typeof render>) {
  const row = screen.queryByTestId('settings-assistant-row')
  if (row) fireEvent.press(row)
  return screen
}

describe('App settings: assistant access', () => {
  const savedUrl = process.env.EXPO_PUBLIC_CONVEX_URL
  beforeEach(() => {
    jest.clearAllMocks()
    process.env.EXPO_PUBLIC_CONVEX_URL = 'https://accomplished-tapir-54.convex.cloud'
    mockUser = { _id: 'user_1' }
    mockGranted = false
    mockEligible = true
    mockAllow.mockResolvedValue(null)
    mockRevoke.mockResolvedValue(null)
  })
  afterEach(() => {
    process.env.EXPO_PUBLIC_CONVEX_URL = savedUrl
    jest.restoreAllMocks()
  })

  const checked = (screen: ReturnType<typeof render>) =>
    screen.getByTestId('settings-assistant-access').props.accessibilityState.checked

  it('starts as one closed row that opens and closes the setup in place (#267)', () => {
    mockGranted = true
    mockUser = {
      _id: 'user_1',
      assistantAccess: { version: ASSISTANT_ACCESS_VERSION, allowedAt: 1 },
    }
    const screen = render(ui)
    const row = screen.getByTestId('settings-assistant-row')
    expect(row.props.accessibilityRole).toBe('button')
    expect(row.props.accessibilityState).toMatchObject({ expanded: false })
    expect(screen.getByTestId('settings-assistant-row-value')).toHaveTextContent('On')
    expect(screen.queryByTestId('settings-assistant-access')).toBeNull()
    expect(screen.queryByTestId('settings-copy-prompt')).toBeNull()

    fireEvent.press(row)
    expect(screen.getByTestId('settings-assistant-row').props.accessibilityState).toMatchObject({
      expanded: true,
    })
    expect(screen.getByTestId('settings-assistant-access')).toBeTruthy()
    expect(screen.getByTestId('settings-copy-prompt')).toBeTruthy()
    // Open, the switch alone says whether access is on
    expect(screen.queryByTestId('settings-assistant-row-value')).toBeNull()

    fireEvent.press(screen.getByTestId('settings-assistant-row'))
    expect(screen.queryByTestId('settings-assistant-access')).toBeNull()
  })

  it('leads with the setup prompt; the address and manual steps come after it', () => {
    mockGranted = true
    mockUser = {
      _id: 'user_1',
      assistantAccess: { version: ASSISTANT_ACCESS_VERSION, allowedAt: 1 },
    }
    const screen = openAssistant(render(ui))
    const order = ['settings-copy-prompt', 'settings-address', 'settings-step-1'].map((id) =>
      JSON.stringify(screen.toJSON()).indexOf(`"testID":"${id}"`)
    )
    expect(order.every((at) => at >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
  })

  it('is off until the athlete allows it, with no address or setup steps', () => {
    const screen = openAssistant(render(ui))
    expect(checked(screen)).toBe(false)
    expect(screen.queryByTestId('settings-address')).toBeNull()
    expect(screen.queryByTestId('settings-copy-prompt')).toBeNull()
  })

  it('shows what is shared, with whom and how to stop, before saving a yes', async () => {
    const screen = openAssistant(render(ui))
    await press(screen, 'settings-assistant-access')
    for (const { heading, body } of ASSISTANT_DISCLOSURE) {
      expect(screen.getByText(heading)).toBeTruthy()
      expect(screen.getByText(body)).toBeTruthy()
    }
    expect(mockAllow).not.toHaveBeenCalled()

    await press(screen, 'assistant-access-allow')
    expect(mockAllow).toHaveBeenCalledTimes(1)
    expect(mockAllow).toHaveBeenCalledWith({ version: ASSISTANT_ACCESS_VERSION })

    // The switch follows the saved answer
    expect(checked(screen)).toBe(false)
    mockGranted = true
    mockUser = { _id: 'user_1', assistantAccess: ALLOWED }
    screen.rerender(
      <TamaguiProvider config={config}>
        <AthleteSettingsScreen />
      </TamaguiProvider>
    )
    expect(checked(screen)).toBe(true)
    expect(screen.getByTestId('settings-address')).toBeTruthy()
  })

  it('saves nothing on Not now', async () => {
    const screen = openAssistant(render(ui))
    await press(screen, 'settings-assistant-access')
    await press(screen, 'assistant-access-decline')
    expect(mockAllow).not.toHaveBeenCalled()
    expect(mockRevoke).not.toHaveBeenCalled()
    expect(checked(screen)).toBe(false)
  })

  it('turns off in one press', async () => {
    mockGranted = true
    mockUser = { _id: 'user_1', assistantAccess: ALLOWED }
    const screen = openAssistant(render(ui))
    await press(screen, 'settings-assistant-access')
    expect(mockRevoke).toHaveBeenCalledWith({})
    expect(mockAllow).not.toHaveBeenCalled()
  })

  it('lets an older build revoke permission granted on a newer build', async () => {
    mockGranted = true
    mockUser = { _id: 'user_1', assistantAccess: { version: 'newer', allowedAt: 1 } }
    const screen = openAssistant(render(ui))
    expect(checked(screen)).toBe(true)
    await press(screen, 'settings-assistant-access')
    expect(mockRevoke).toHaveBeenCalledWith({})
    expect(mockAllow).not.toHaveBeenCalled()
  })

  it.each([undefined, new Error('unavailable')])(
    'offers only revocation while status is unavailable (%s)',
    async (answer) => {
      mockEligible = answer
      mockUser = { _id: 'user_1', assistantAccess: { version: 'newer', allowedAt: 1 } }
      const screen = openAssistant(render(ui))
      expect(checked(screen)).toBe(true)
      expect(screen.queryByTestId('settings-address')).toBeNull()
      expect(screen.queryByTestId('settings-copy-prompt')).toBeNull()
      await press(screen, 'settings-assistant-access')
      expect(mockRevoke).toHaveBeenCalledWith({})
      expect(mockAllow).not.toHaveBeenCalled()
    }
  )

  it('asks again after the disclosure changed', () => {
    mockUser = { _id: 'user_1', assistantAccess: { version: 'old', allowedAt: 1 } }
    expect(checked(openAssistant(render(ui)))).toBe(false)
  })

  it.each([true, undefined, new Error('unavailable')])(
    'does not assume access is active when withdrawal fails (%s)',
    async (status) => {
      mockEligible = status
      jest.spyOn(console, 'error').mockImplementation(() => {})
      mockRevoke.mockRejectedValue(new Error('network'))
      mockGranted = true
      mockUser = { _id: 'user_1', assistantAccess: ALLOWED }
      const screen = openAssistant(render(ui))
      await press(screen, 'settings-assistant-access')
      expect(screen.getByTestId('settings-assistant-error')).toHaveTextContent(
        /couldn’t confirm that permission was withdrawn/
      )
      expect(checked(screen)).toBe(true)
    }
  )

  it.each([
    [new Error('network'), /still off/],
    [new ConvexError('assistant_disclosure_outdated'), /Update AsraFit/],
    [new ConvexError('assistant_unavailable'), /still off/],
  ])('keeps the sheet open and says why when allowing fails', async (failure, words) => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    mockAllow.mockRejectedValue(failure)
    const screen = openAssistant(render(ui))
    await press(screen, 'settings-assistant-access')
    await press(screen, 'assistant-access-allow')
    expect(screen.getByTestId('assistant-access-error')).toHaveTextContent(words)
    expect(screen.queryByTestId('settings-assistant-error')).toBeNull()
  })

  it.each([
    ['cannot be offered access', false],
    ['is still being checked', undefined],
    ['cannot be checked by an older server', new Error('Could not find public function')],
  ])('offers nothing when the athlete %s', (_, eligible) => {
    mockEligible = eligible
    const screen = openAssistant(render(ui))
    expect(screen.getByTestId('settings-delete-account')).toBeTruthy()
    expect(screen.queryByTestId('settings-assistant-row')).toBeNull()
    expect(screen.queryByTestId('settings-address')).toBeNull()
  })

  it('closes the open sheet when access stops being offered', async () => {
    const screen = openAssistant(render(ui))
    await press(screen, 'settings-assistant-access')
    expect(screen.getByTestId('assistant-access-allow')).toBeTruthy()
    mockEligible = false
    screen.rerender(
      <TamaguiProvider config={config}>
        <AthleteSettingsScreen />
      </TamaguiProvider>
    )
    expect(screen.queryByTestId('settings-assistant-row')).toBeNull()
    expect(screen.UNSAFE_getByType(AssistantAccessSheet).props.open).toBe(false)
  })

  it('only lets an athlete take back an earlier yes where access is not offered', async () => {
    mockEligible = false
    mockGranted = true
    mockUser = { _id: 'user_1', assistantAccess: ALLOWED }
    const screen = openAssistant(render(ui))
    expect(screen.getByText(/withdraw permission for all connected assistants/)).toBeTruthy()
    expect(screen.queryByTestId('settings-address')).toBeNull()
    expect(screen.queryByTestId('settings-copy-prompt')).toBeNull()
    await press(screen, 'settings-assistant-access')
    expect(mockRevoke).toHaveBeenCalledWith({})
    expect(mockAllow).not.toHaveBeenCalled()
  })

  it('can still be turned off in a build with no connector address', async () => {
    delete process.env.EXPO_PUBLIC_CONVEX_URL
    mockGranted = true
    mockUser = { _id: 'user_1', assistantAccess: ALLOWED }
    const screen = openAssistant(render(ui))
    expect(screen.getByTestId('settings-no-address')).toBeTruthy()
    await press(screen, 'settings-assistant-access')
    expect(mockRevoke).toHaveBeenCalledTimes(1)
  })
})
