import React, { createContext, useContext } from 'react'
import { fireEvent, render, screen } from '@testing-library/react-native'
import { TamaguiProvider } from 'tamagui'
import config from '../../../tamagui.config'

/** Whether Convex can be reached here, as its provider would answer. */
const mockConnected = createContext(true)
const mockConvex = () => {
  if (!useContext(mockConnected)) throw new Error('No Convex client: useMutation in the portal')
}
jest.mock('convex/react', () => ({
  useMutation: () => {
    mockConvex()
    return jest.fn()
  },
  useQueries: () => {
    mockConvex()
    return {}
  },
}))
// As on a phone, where a sheet's content is drawn outside the app's providers
jest.mock('../FeedbackSheetFrame', () => ({
  FeedbackSheetFrame: ({ children }: { children: React.ReactNode }) => (
    <mockConnected.Provider value={false}>{children}</mockConnected.Provider>
  ),
}))
jest.mock('@tamagui/toast', () => ({ useToastController: () => ({ show: jest.fn() }) }))
jest.mock('../../../lib/haptics', () => ({ selectionFeedback: jest.fn() }))

import { RatingPromptSheet } from '../RatingPromptSheet'
import { SendFeedbackSheet } from '../SendFeedbackSheet'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <TamaguiProvider config={config}>{children}</TamaguiProvider>
)

describe('feedback forms inside a sheet on a phone', () => {
  it('open without Convex: bug, idea and rating', () => {
    render(
      <SendFeedbackSheet origin={{ screen: 'program', control: 'screen' }} onClose={jest.fn()} />,
      { wrapper }
    )
    expect(screen.getByTestId('bug-title-input')).toBeTruthy()
    fireEvent.press(screen.getByTestId('feedback-kind-idea'))
    expect(screen.getByTestId('feature-title-input')).toBeTruthy()
    fireEvent.press(screen.getByTestId('feedback-kind-rating'))
    expect(screen.getByTestId('rating-note-input')).toBeTruthy()
  })

  it('opens the rating Today asks for without Convex', () => {
    render(<RatingPromptSheet onDismiss={jest.fn()} onSent={jest.fn()} />, { wrapper })
    expect(screen.getByTestId('rating-note-input')).toBeTruthy()
  })
})
