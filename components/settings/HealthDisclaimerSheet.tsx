import { YStack } from 'tamagui'
import * as WebBrowser from 'expo-web-browser'
import { FeedbackSheetFrame } from '../feedback/FeedbackSheetFrame'
import { Body, Supporting, TextAction } from '../system'
import { HEALTH_DISCLAIMER, LEGAL_URLS } from '../../lib/legal'
import type { Scheme, Sport } from '../../lib/sportTokens'

export interface HealthDisclaimerSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  sport?: Sport | string
  scheme?: Scheme
}

/** The full Health & Fitness Disclaimer, readable without leaving the app. */
export function HealthDisclaimerSheet({
  open,
  onOpenChange,
  sport,
  scheme,
}: HealthDisclaimerSheetProps) {
  return (
    <FeedbackSheetFrame
      bugScreen="health"
      open={open}
      onOpenChange={onOpenChange}
      title={HEALTH_DISCLAIMER.title}
      subtitle={HEALTH_DISCLAIMER.notice}
      sport={sport}
      scheme={scheme}
      defaultSnapPoint={85}
      keyboardSnapPoint={85}
      testID="health-disclaimer-sheet"
    >
      {HEALTH_DISCLAIMER.sections.map((section, index) => (
        <YStack key={section.heading} gap="$1">
          <Body fontWeight="600">
            {index + 1}. {section.heading}
          </Body>
          <Supporting>{section.body}</Supporting>
        </YStack>
      ))}
      <TextAction
        label="Read the Terms of Service"
        accessibilityLabel="Read the Terms of Service, opens in browser"
        onPress={() => void WebBrowser.openBrowserAsync(LEGAL_URLS.terms)}
        testID="health-disclaimer-terms"
      />
    </FeedbackSheetFrame>
  )
}
