import { useState } from 'react'
import { Mail } from '@tamagui/lucide-icons'
import { RecordRow } from './RecordRow'

/** Past this many characters an address no longer fits beside its label on a phone. */
const EMAIL_FITS = 24

/**
 * The athlete's email, on one line like the other facts. A long address is
 * clipped in the middle, so its start and its domain both stay readable, and
 * a tap shows it in full underneath (clipping with no way to read the rest
 * would hide the athlete's own data). The screen reader always hears all of it.
 */
export function EmailRow({ email, testID }: { email: string; testID: string }) {
  const [full, setFull] = useState(false)
  const long = email.length > EMAIL_FITS
  if (!long) {
    return (
      <RecordRow
        icon={Mail}
        label="Email"
        value={email}
        accessibilityLabel={`Email, ${email}`}
        testID={testID}
      />
    )
  }
  return (
    <RecordRow
      icon={Mail}
      label="Email"
      value={full ? undefined : email}
      clipValue
      supporting={full ? email : undefined}
      onPress={() => setFull((shown) => !shown)}
      expanded={full}
      hideTrail
      accessibilityLabel={`Email, ${email}`}
      testID={testID}
    />
  )
}
