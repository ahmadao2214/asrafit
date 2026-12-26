import { useEffect, useState } from 'react'
import { YStack } from 'tamagui'
import { useAction } from 'convex/react'
import { ConvexError } from 'convex/values'
import { useClerk } from '@clerk/clerk-expo'
import { useRouter } from 'expo-router'
import { api } from '../../convex/_generated/api'
import { FeedbackSheetFrame } from '../feedback/FeedbackSheetFrame'
import { FeedbackError, FeedbackField } from '../feedback/FeedbackParts'
import { ActionButton, Body, Supporting, SurfaceCard, TextAction, useSystemRoles } from '../system'
import { analytics } from '../../lib/analytics'
import { clearFirstRunGender } from '../../lib/firstRunGender'
import { firstRunDraft } from '../../lib/firstRunStorage'
import { keptSets } from '../../lib/keptSetsStorage'
import { APP_NAME } from '../../lib/appName'
import type { Scheme, Sport } from '../../lib/sportTokens'

/** What the athlete types to confirm. */
export const DELETE_CONFIRMATION = 'DELETE'

const LOSSES = [
  'Your program, with every phase and day',
  'Your workout history and every logged set',
  'Your 1RM maxes',
  'Your Intake answers',
]

/** The server's ConvexError for an account with legacy trainer data (convex/users.ts). */
function isTrainerDataError(err: unknown) {
  if (!(err instanceof ConvexError)) return false
  const data: unknown = err.data
  return data === 'trainer_data' || data === '"trainer_data"'
}

export interface DeleteAccountSheetProps {
  userId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  sport?: Sport | string
  scheme?: Scheme
}

/**
 * Two steps: what is lost (and that a store subscription is cancelled
 * separately), then typing DELETE. Deletes the Clerk account and every Convex
 * record, clears this device's First Run draft, signs out and opens the First
 * Run.
 */
export function DeleteAccountSheet({
  userId,
  open,
  onOpenChange,
  sport,
  scheme,
}: DeleteAccountSheetProps) {
  const deleteMyAccount = useAction(api.users.deleteMyAccount)
  const { signOut, user } = useClerk()
  const router = useRouter()
  const [step, setStep] = useState<'explain' | 'confirm'>('explain')
  const [typed, setTyped] = useState('')
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Each opening starts at step one with nothing typed.
  useEffect(() => {
    if (open) {
      setStep('explain')
      setTyped('')
      setError(null)
    }
  }, [open])

  const confirmed = typed.trim() === DELETE_CONFIRMATION

  const handleDelete = async () => {
    if (!confirmed || isDeleting) return
    setIsDeleting(true)
    setError(null)
    const accountId = user?.id
    try {
      await deleteMyAccount({})
    } catch (err) {
      console.error('Account deletion failed:', err)
      setError(
        isTrainerDataError(err)
          ? `This account holds older shared data that support has to remove. Contact ${APP_NAME} support to delete it.`
          : 'Your account was not deleted. Check your connection and try again.'
      )
      setIsDeleting(false)
      return
    }

    // The account is gone. Local cleanup is best effort: none of it may keep
    // the athlete on a screen for an account that no longer exists.
    try {
      analytics.forgetDeletedAccount()
    } catch (err) {
      console.warn('Analytics queue not cleared:', err)
    }
    try {
      clearFirstRunGender(accountId)
      await firstRunDraft.clear(accountId)
    } catch (err) {
      console.warn('First Run draft not cleared:', err)
    }
    try {
      await keptSets.clear(userId)
    } catch (err) {
      console.warn('Unsent sets not cleared:', err)
    }
    try {
      await signOut()
    } catch (err) {
      // The Clerk session ended with the account; the local sign-out can still throw.
      console.warn('Sign out after deletion:', err)
    }
    router.replace('/(first-run)')
  }

  const close = (next: boolean) => {
    if (isDeleting) return
    onOpenChange(next)
  }

  return (
    <FeedbackSheetFrame
      open={open}
      onOpenChange={close}
      title={step === 'explain' ? 'Delete your account?' : 'Confirm deletion'}
      subtitle={step === 'explain' ? 'This is permanent and cannot be undone.' : undefined}
      sport={sport}
      scheme={scheme}
      defaultSnapPoint={72}
      keyboardSnapPoint={92}
      // Swiped away now, it couldn't come back to say that the delete failed
      dismissOnSnapToBottom={!isDeleting}
      testID="delete-account-sheet"
    >
      {step === 'explain' ? (
        <YStack gap="$4" testID="delete-account-step-explain">
          <YStack gap="$2">
            <Body fontWeight="600">Deleting your account removes, for good:</Body>
            {LOSSES.map((loss) => (
              <Supporting key={loss}>• {loss}</Supporting>
            ))}
          </YStack>
          <StoreNote />
          <ActionButton
            label="Continue"
            onPress={() => setStep('confirm')}
            testID="delete-account-continue"
          />
          <TextAction
            label="Keep my account"
            onPress={() => onOpenChange(false)}
            testID="delete-account-cancel"
          />
        </YStack>
      ) : (
        <YStack gap="$4" testID="delete-account-step-confirm">
          <FeedbackField
            label={`Type ${DELETE_CONFIRMATION} to delete your account`}
            placeholder={DELETE_CONFIRMATION}
            value={typed}
            onChangeText={setTyped}
            maxLength={32}
            inputProps={{
              nativeID: 'delete-account-confirm-input',
              accessibilityLabel: `Type ${DELETE_CONFIRMATION} to confirm`,
              'aria-label': `Type ${DELETE_CONFIRMATION} to confirm`,
              autoCapitalize: 'characters',
              autoCorrect: false,
              autoComplete: 'off',
              editable: !isDeleting,
            }}
            testID="delete-account-confirm-input"
          />
          {error ? <FeedbackError testID="delete-account-error">{error}</FeedbackError> : null}
          <ActionButton
            label="Permanently delete my account"
            loading={isDeleting}
            loadingLabel="Deleting…"
            disabled={!confirmed || isDeleting}
            onPress={handleDelete}
            testID="delete-account-submit"
          />
          <TextAction
            label="Back"
            // Not just "Back": the Settings screen's own Back sits behind the sheet
            accessibilityLabel="Back to what deleting removes"
            disabled={isDeleting}
            onPress={() => setStep('explain')}
            testID="delete-account-back"
          />
        </YStack>
      )}
    </FeedbackSheetFrame>
  )
}

/** A store subscription outlives the account; say so before the athlete goes on. */
function StoreNote() {
  // Inside the frame's SystemThemeProvider, so this is the sheet's sport and scheme
  const roles = useSystemRoles()
  return (
    <SurfaceCard sport={roles.sport} scheme={roles.scheme}>
      <YStack gap="$1">
        <Body fontWeight="600">Subscribed through the App Store or Google Play?</Body>
        <Supporting>
          Deleting your account does not cancel it. Cancel it first in your device settings: your
          Apple ID&apos;s Subscriptions on iPhone, or Payments &amp; subscriptions in Google Play on
          Android.
        </Supporting>
      </YStack>
    </SurfaceCard>
  )
}
