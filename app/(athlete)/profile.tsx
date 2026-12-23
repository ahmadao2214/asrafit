import { useState } from 'react'
import { Platform } from 'react-native'
import { type Href, useRouter } from 'expo-router'
import { BugReportSheet, FeatureRequestSheet, RatingFeedbackSheet } from '../../components/feedback'
import { useAppTour } from '../../components/tour/targets'
import { ReplayExcludedSurface } from '../../components/ReplayExcludedSurface'
import { ExperienceSheet } from '../../components/screens/record/ExperienceSheet'
import { GenderSheet } from '../../components/screens/record/GenderSheet'
import { MaxSheet } from '../../components/screens/record/MaxSheet'
import { NameSheet } from '../../components/screens/record/NameSheet'
import { ProfileScreen, type ProfileFeedback } from '../../components/screens/record/ProfileScreen'
import { RecordLoadingScreen } from '../../components/screens/record/RecordLoadingScreen'
import { TrainingDaysSheet } from '../../components/screens/record/TrainingDaysSheet'
import { useSignOut, useSignOutFollow } from '../../components/SignOutButton'
import { useProfileScreen } from '../../hooks/useProfileScreen'

/**
 * Profile tab: the athlete's facts, the three core-lift maxes (each opens the
 * Max sheet), Training Science, Feedback & support, App settings, and Sign out.
 */
export default function ProfilePage() {
  const router = useRouter()
  const screen = useProfileScreen()
  const tour = useAppTour()
  const signOut = useSignOut()
  const [feedbackOpen, setFeedbackOpen] = useState<ProfileFeedback | null>(null)
  // The Maestro sign-in flow opens /profile#sign-out and needs the control in view
  useSignOutFollow(() =>
    Platform.OS === 'web'
      ? document.querySelector<HTMLElement>('[data-testid="profile-sign-out"]')
      : null
  )

  if (!screen.profile) {
    return (
      <ReplayExcludedSurface>
        <RecordLoadingScreen sport={screen.sport} scheme={screen.scheme} testID="profile-loading" />
      </ReplayExcludedSurface>
    )
  }

  const { sheet, gender, experience, name, trainingDays } = screen

  return (
    <ReplayExcludedSurface>
      <ProfileScreen
        sport={screen.sport}
        scheme={screen.scheme}
        hostTabBar
        profile={screen.profile}
        maxes={screen.maxes}
        onEditMax={screen.editMax}
        onAddMaxes={screen.addMaxes}
        onChangeDays={trainingDays.facts ? trainingDays.edit : undefined}
        onEditGender={gender.edit}
        onEditExperience={experience.edit}
        onEditName={name.edit}
        onOpenTrainingScience={(section) =>
          router.push(
            section
              ? { pathname: '/(athlete)/training-science', params: { section } }
              : '/(athlete)/training-science'
          )
        }
        onOpenFeedback={(which) => setFeedbackOpen(which)}
        onOpenSettings={() => router.push('/(athlete)/settings' as Href)}
        onReplayTour={tour.replay}
        replayDisabled={!tour.canReplay}
        onSignOut={signOut}
        overlay={
          <>
            {sheet ? (
              <MaxSheet
                open={sheet.open}
                onOpenChange={(open) => {
                  if (!open) screen.closeSheet()
                }}
                sport={screen.sport}
                scheme={screen.scheme}
                lifts={sheet.lifts}
                onSave={screen.saveMaxes}
                lastTestedLabel={sheet.lastTestedLabel}
                submitted={sheet.submitted}
                saving={sheet.saving}
                error={sheet.error}
              />
            ) : null}
            <GenderSheet
              open={gender.open}
              onOpenChange={(open) => {
                if (!open) gender.close()
              }}
              sport={screen.sport}
              scheme={screen.scheme}
              saved={gender.saved}
              submitted={gender.submitted}
              onSave={gender.save}
              saving={gender.saving}
              error={gender.error}
            />
            {trainingDays.sheet ? (
              <TrainingDaysSheet
                open={trainingDays.open}
                onOpenChange={(open) => {
                  if (!open) trainingDays.close()
                }}
                sport={screen.sport}
                scheme={screen.scheme}
                state={trainingDays.sheet}
                onToggle={trainingDays.toggle}
                onAnswer={trainingDays.answer}
                onReask={trainingDays.reask}
                onSave={trainingDays.save}
              />
            ) : null}
            <ExperienceSheet
              key={experience.key}
              open={experience.open}
              onOpenChange={(open) => {
                if (!open) experience.close()
              }}
              sport={screen.sport}
              scheme={screen.scheme}
              saved={experience.saved}
              level={experience.level}
              submitted={experience.submitted}
              onSave={experience.save}
              saving={experience.saving}
              error={experience.error}
            />
            <NameSheet
              key={name.key}
              open={name.open}
              onOpenChange={(open) => {
                if (!open) name.close()
              }}
              sport={screen.sport}
              scheme={screen.scheme}
              saved={name.saved}
              submitted={name.submitted}
              email={screen.profile.email}
              onSave={name.save}
              saving={name.saving}
              error={name.error}
            />
            {feedbackOpen === 'rate' ? (
              <RatingFeedbackSheet
                open
                onOpenChange={(open) => {
                  if (!open) setFeedbackOpen(null)
                }}
                trigger="profile_manual"
                screenRoute="/(athlete)/profile"
                programContext={screen.programContext}
                sport={screen.sport}
                scheme={screen.scheme}
              />
            ) : null}
            {feedbackOpen === 'bug' ? (
              <BugReportSheet
                open
                onOpenChange={(open) => {
                  if (!open) setFeedbackOpen(null)
                }}
                source="profile"
                screenRoute="profile"
                sport={screen.sport}
                scheme={screen.scheme}
              />
            ) : null}
            {feedbackOpen === 'feature' ? (
              <FeatureRequestSheet
                open
                onOpenChange={(open) => {
                  if (!open) setFeedbackOpen(null)
                }}
                screenRoute="/(athlete)/profile"
                programContext={screen.programContext}
                sport={screen.sport}
                scheme={screen.scheme}
              />
            ) : null}
          </>
        }
      />
    </ReplayExcludedSurface>
  )
}
