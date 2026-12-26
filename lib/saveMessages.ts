/*
 * What the athlete reads when a save is slow or fails. A slow save is still
 * queued and may land later, so none of these say it didn't save, and none
 * ask for it to be sent again. While the offline line shows, it already says to
 * keep the app open, so the `_OFFLINE` words leave that to it.
 */

/** The app's one offline line. Queued saves live in memory, so closing the app loses them, all but logged sets (lib/keptSets.ts). */
export const OFFLINE_LINE = 'Offline. Keep the app open to save your changes.'

export const STILL_STARTING = 'Still starting. Your workout will open when it’s ready.'

export const STILL_DISCARDING = 'Still discarding this workout…'
export const DISCARD_FAILED =
  'Couldn’t discard this workout. Your sets are still here. Try again in a moment.'

/** On Execute, once saving has failed more than once in a row. */
export const SETS_NOT_SAVED =
  'Your latest sets are on this device but not saved yet. Keep the app open and we’ll keep trying.'

/** Sets that reached a finished or changed workout too late to be kept. */
export const setsNotKeptTitle = (count: number) =>
  count === 1 ? 'A set wasn’t saved' : `${count} sets weren’t saved`
export const SETS_NOT_KEPT =
  'It was already logged, or the exercise was taken out or has no room for more sets.'
/** Corrections to a finished workout that came after `MAY_CORRECT_MS` (convex/gppWorkoutSessions.ts). */
export const changesNotSavedTitle = (count: number) =>
  count === 1 ? 'A change wasn’t saved' : `${count} changes weren’t saved`
export const CHANGES_TOO_LATE = 'This workout ended more than 14 days ago.'
/** Some for that reason, some for those of `SETS_NOT_KEPT`. */
export const SOME_TOO_LATE =
  'Some came too late: this workout ended more than 14 days ago. Others were already logged, or the exercise was taken out or has no room for more sets.'

export const STILL_FINISHING =
  'This is taking a while. You can leave this screen, but keep the app open until it’s saved.'
export const STILL_FINISHING_OFFLINE =
  'You can leave this screen. Your workout will save when you’re back online.'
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
/** It was discarded on another device meanwhile, so there is nothing to resume. */
export const FINISH_FAILED_DISCARDED = 'It was discarded on another device.'

/** Start opened the workout as another phone had already started it. */
export const STARTED_ELSEWHERE_TITLE = 'Your changes aren’t in this workout'
export const STARTED_ELSEWHERE = 'It was already started on another phone.'

/** In a sheet, or where a started workout's exercises are changed. */
export const STILL_SAVING_SHEET = 'Still saving. You can close this, but keep the app open.'
export const STILL_SAVING_SHEET_OFFLINE =
  'You can close this. It will save when you’re back online.'
export const SHEET_SAVE_FAILED = 'Could not save. Check your connection and try again.'
/** After the sheet was closed: `notSavedTitle('Your name')`. */
export const notSavedTitle = (what: string) => `${what} didn’t save`
export const TRY_FROM_PROFILE = 'Open Profile and try again.'

/** On the row or under the button that puts the streak on hold or takes it off. */
export const STILL_SAVING_HOLD = 'Still saving. Keep the app open.'

/** In the check-in. */
export const STILL_SAVING_MAXES = 'Still saving your maxes. You can continue while it finishes.'
export const STILL_SAVING_CHECK_IN =
  'Still saving your check-in. You can go to Today, but keep the app open.'
export const STILL_SAVING_CHECK_IN_OFFLINE =
  'You can go to Today. Your check-in will save when you’re back online.'
/** On Today, after the athlete left the check-in with its save still going. */
export const STILL_SAVING_CHECK_IN_TODAY = 'Still saving your check-in…'
export const TRY_CHECK_IN_AGAIN = 'Open the check-in from Today and try again.'

/** Signing out needs the sign-in server: without it the phone would sign back in. */
export const SIGN_OUT_FAILED_TITLE = 'You’re still signed in'
export const SIGN_OUT_FAILED = 'Check your connection, then sign out again.'

/** A change to a started workout that the athlete didn't wait for. */
export const ROWS_NOT_SAVED_TITLE = 'Your exercises didn’t change'
export const ROWS_NOT_SAVED = 'Open Exercises and tap Edit to try again.'

/** Edit was tapped, but this workout can't take changes, such as after an update of the exercises. */
export const ROWS_CANT_CHANGE_TITLE = 'These exercises can’t change now'
export const ROWS_CANT_CHANGE = 'You can still log your sets and finish the workout.'
