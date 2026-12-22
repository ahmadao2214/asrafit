import type { ReactNode } from 'react'
import { YStack } from 'tamagui'
import { Redirect } from 'expo-router'
import {
  FirstRunLoading,
  FirstRunRevealScreen,
  SavePlanSheet,
} from '../../components/screens/onboarding'
import { useFirstRunReveal } from '../../hooks/useFirstRunScreens'
import { useSavePlanSheet } from '../../hooks/useSavePlanSheet'
import { useSportScheme } from '../../hooks/useSportScheme'
import { dayLabel, firstTrainingDate } from '../../lib/firstRun'
import type { Scheme, SportSlug } from '../../lib/sportTokens'

/** The Save plan sheet over the reveal; its state lives in `useSavePlanSheet`. */
function SavePlan({
  sport,
  scheme,
  nextLabel,
  children,
}: {
  sport: SportSlug
  scheme: Scheme
  nextLabel: string
  children: (show: () => void, saveSheetOpen: boolean) => ReactNode
}) {
  const { show, ...sheet } = useSavePlanSheet({ nextLabel })
  return (
    <YStack flex={1}>
      {children(show, sheet.open)}
      <SavePlanSheet {...sheet} sport={sport} scheme={scheme} testID="save-plan" />
    </YStack>
  )
}

/**
 * The finish: the play runs out, the plan's phases and first week, and Save my plan. An athlete who
 * lands here with a gap in the answers goes to the first unanswered step.
 */
export default function FirstRunReveal() {
  const scheme = useSportScheme()
  const adapted = useFirstRunReveal()
  if (adapted.state === 'redirect') return <Redirect href={adapted.to} />
  if (adapted.state === 'loading')
    return <FirstRunLoading scheme={scheme} label="Building your plan…" testID="reveal-loading" />

  const nextLabel = dayLabel(
    firstTrainingDate(adapted.props.trainingDays, adapted.now),
    adapted.now
  )
  return (
    <SavePlan sport={adapted.sport} scheme={scheme} nextLabel={nextLabel}>
      {(show, saveSheetOpen) => (
        <FirstRunRevealScreen
          {...adapted.props}
          saveSheetOpen={saveSheetOpen}
          onSavePlan={show}
          testID="first-run-reveal"
        />
      )}
    </SavePlan>
  )
}
