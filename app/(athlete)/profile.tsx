import { useState } from 'react'
import { type Href, useRouter } from 'expo-router'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { ReplayExcludedSurface } from '../../components/ReplayExcludedSurface'
import { ExperienceSheet } from '../../components/screens/record/ExperienceSheet'
import { GenderSheet } from '../../components/screens/record/GenderSheet'
import { MaxSheet } from '../../components/screens/record/MaxSheet'
import { NameSheet } from '../../components/screens/record/NameSheet'
import { PositionSheet } from '../../components/screens/record/PositionSheet'
import { ProfileScreen } from '../../components/screens/record/ProfileScreen'
import { ProfileSkeleton } from '../../components/screens/record/ProfileSkeleton'
import { TrainingDaysSheet } from '../../components/screens/record/TrainingDaysSheet'
import { TrainingEquipmentSheet } from '../../components/settings/TrainingEquipmentSheet'
import { useAthleteTheme } from '../../hooks/useAthleteTheme'
import { useAuth } from '../../hooks/useAuth'
import { useProfileScreen } from '../../hooks/useProfileScreen'

/**
 * Profile tab: the athlete's name, the three core-lift maxes and their training
 * choices, each opening its own sheet, then App settings.
 */
export default function ProfilePage() {
  const router = useRouter()
  const screen = useProfileScreen()
  const { user } = useAuth()
  const { program } = useAthleteTheme()
  const equipment = user && program?.equipmentSetup
  const saveEquipment = useMutation(api.userPrograms.setEquipmentSetup)
  // Whose sheet is open, so a change of account closes it
  const [equipmentFor, setEquipmentFor] = useState<string | null>(null)

  if (!screen.profile) {
    return (
      <ReplayExcludedSurface>
        <ProfileSkeleton sport={screen.sport} scheme={screen.scheme} />
      </ReplayExcludedSurface>
    )
  }

  const { sheet, gender, experience, position, name, trainingDays } = screen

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
        onChangeDays={trainingDays.value ? trainingDays.edit : undefined}
        hold={screen.hold}
        onEditPosition={position.edit}
        onEditEquipment={() => setEquipmentFor(user?._id ?? null)}
        onEditGender={gender.edit}
        onEditExperience={experience.edit}
        onEditName={name.edit}
        onOpenTrainingScience={(section) =>
          router.push({ pathname: '/(athlete)/training-science', params: { section } })
        }
        onOpenSettings={() => router.push('/(athlete)/settings' as Href)}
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
                onSave={trainingDays.save}
              />
            ) : null}
            {user && equipment ? (
              <TrainingEquipmentSheet
                key={user._id}
                open={equipmentFor === user._id}
                value={equipment}
                onClose={() =>
                  setEquipmentFor((current) => (current === user._id ? null : current))
                }
                onSave={(next) => saveEquipment({ equipmentSetup: next })}
                sport={screen.sport}
                scheme={screen.scheme}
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
            {position.saved ? (
              <PositionSheet
                key={position.key}
                open={position.open}
                onOpenChange={(open) => {
                  if (!open) position.close()
                }}
                sport={screen.sport}
                scheme={screen.scheme}
                saved={position.saved}
                submitted={position.submitted}
                onSave={position.save}
                saving={position.saving}
                error={position.error}
              />
            ) : null}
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
              email={user?.email}
              onSave={name.save}
              saving={name.saving}
              error={name.error}
            />
          </>
        }
      />
    </ReplayExcludedSurface>
  )
}
