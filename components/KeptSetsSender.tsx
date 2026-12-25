import { useAuth } from '../hooks/useAuth'
import { useSendKeptSets } from '../hooks/useSendKeptSets'

/** Draws nothing: sends the sets a closed app left on this phone (`useSendKeptSets`). */
export function KeptSetsSender() {
  const { user } = useAuth()
  useSendKeptSets(user?._id)
  return null
}
