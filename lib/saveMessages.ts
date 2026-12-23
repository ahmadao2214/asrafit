/*
 * What the athlete reads when a save is slow or fails. A slow save is still
 * queued and may land later, so none of these say it didn't save, and none
 * ask for it to be sent again.
 */

/** The app's one offline line. Queued saves live in memory, so closing the app loses them. */
export const OFFLINE_LINE = 'Offline. Keep the app open to save your changes.'

export const STILL_STARTING = 'Still starting. Your workout will open when it’s ready.'

export const STILL_DISCARDING = 'Still discarding this workout…'
export const DISCARD_FAILED =
  'Couldn’t discard this workout. Your sets are still here. Try again in a moment.'

/** On Execute, once saving has failed more than once in a row. */
export const SETS_NOT_SAVED =
  'Your latest sets are on this device but not saved yet. Keep the app open and we’ll keep trying.'

export const STILL_FINISHING =
  'This is taking a while. You can leave this screen, but keep the app open until it’s saved.'
export const FINISH_FAILED =
  'Your sets are still here. Check your connection and try again, or finish later from Today.'
/** On Today, after the athlete left the summary with its save still going. */
export const STILL_FINISHING_TODAY = 'Still saving your finished workout…'
export const FINISH_FAILED_LATER_TITLE = 'Workout not finished'
export const FINISH_FAILED_LATER =
  'Your sets are saved. Resume the workout from Today to finish it.'
/** The sets logged just before Finish couldn't be saved either. */
export const FINISH_FAILED_SETS_UNSAVED =
  'Your last sets may be missing. Resume the workout from Today to check them and finish it.'

/** In a Profile sheet. */
export const STILL_SAVING_SHEET = 'Still saving. You can close this, but keep the app open.'
export const SHEET_SAVE_FAILED = 'Could not save. Check your connection and try again.'
/** After the sheet was closed: `notSavedTitle('Your name')`. */
export const notSavedTitle = (what: string) => `${what} didn’t save`
export const TRY_FROM_PROFILE = 'Open Profile and try again.'

/** In the check-in. */
export const STILL_SAVING_MAXES = 'Still saving your maxes. You can continue while it finishes.'
export const STILL_SAVING_CHECK_IN =
  'Still saving your check-in. You can go to Today, but keep the app open.'
export const TRY_CHECK_IN_AGAIN = 'Open the check-in from Today and try again.'
