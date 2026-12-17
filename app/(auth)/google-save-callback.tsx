import { Redirect } from 'expo-router'

// Retired bookmarks must never transfer a Clerk sign-in into a signup.
// The root restores the draft or takes a returning athlete to their plan.
export default function GoogleSaveCallback() {
  return <Redirect href="/" />
}
