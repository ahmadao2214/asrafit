# History

An athlete who has finished a workout sees it on the History tab.

## Sub-features

- `history-lists-gpp-session`: a persona provisioned with `--state with-history` (onboarded, plus completed GPP W1D1 sessions: one now and one at noon UTC on every day of the two Monday-to-Sunday weeks before this one) signs in, opens History (`history-supporting`, the redesign instrument screen in `components/screens/record/HistoryScreen.tsx`), and sees a session row whose meta line ends with the phase as a word (`Wed, Nov 25 · 45 min · Build`) and reads Done, in the words colour. No row reads "Not finished". History empty (`history-empty`, the board screen with "No workouts logged yet") must not show.
- `history-progress-line`: the same persona sees "15 workouts done · 2 weeks on plan" under the title. Progress lives on History, not on Profile or Today (design audit F06).
- `history-weeks-by-group`: rows are grouped into Sunday-to-Saturday weeks in the athlete's local time, the weeks Program's schedule uses: This week, Last week, then Week of a Sunday (`lib/historyScreen.ts`).
- `history-duration`: the seeded 45-minute session shows 45 min in both the list and the opened review. Both use nearest-minute rounding, with a one-minute minimum for positive durations. Missing and zero durations are omitted. The 90-second boundary is covered in `lib/__tests__/historyScreen.test.ts`.
- `history-open-review`: every session row is a button with a trailing chevron. Tapping a finished row (VoiceOver: "{name}, {date}. Open review.") opens that session's own review at `/(athlete)/workout/review/[id]?from=history` (session id, read by `gppWorkoutSessions.getCompletedSessionReview`), not the workout's latest session. The lifts come from the session's own log, so a workout regenerated since can't hide or add a lift, and a session whose workout was removed still opens. The review is one list (no Review | Preview tabs): each row shows the lift's name with what was logged under it (`135 lb × 6, 6, 6 · RPE 7`, or Not logged) on the left, and its status (a checkmark read aloud as Done, Partial, or Skipped) with the plan under it (`Plan 3 × 6 · 135 lb`, from the workout as prescribed now, `workout-review-lift-<id>-plan`) on the right. A Partial lift also says what fell short (`2 of 3 sets`). A removed workout's rows have no plan line. A lift reads Done when every set the session allocated (scaled for the athlete, plus any extra set logged with "+ Add set") is logged. The review has no Do again ("Do workout again" must not show) and records no session replay. The review is dated by the session's start, the date its row shows (`Sat, Nov 14 · Done`), even for a session left open for days. Back (on screen, `id: "workout-review-back|Back"` since web reports it by its label, or Android hardware Back while the review is focused) returns to History.
- `history-open-unfinished`: tapping a row that reads Not finished (VoiceOver: "… Not finished. Open workout.") opens that workout's detail at `/(athlete)/workout/[templateId]?from=history`, where Resume Workout (a session still in progress) or Start Workout (an abandoned one, which the server can't resume) picks it back up. Back returns to History. The `with-history` persona has no unfinished session, so the Maestro flow covers only `history-open-review`; this one is covered by `app/__tests__/history-sessions.test.tsx`.
- `history-weeks-on-plan`: weeks on plan (`lib/weeksOnPlan.ts`) counts Monday-to-Sunday weeks in a row where the athlete did at least their scheduled number of workouts, on any days. It shows only from 2 up and only on History. It never reads "0 weeks" or "streak lost": after a short week it just drops out of the line. Today's caption under the phase shows "N workouts done" only.

## How to get to it (user POV)

Sign in as an athlete with completed workouts and tap the `History` tab in the bottom bar (or navigate directly to `/history`).

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, `EXPO_PUBLIC_CONVEX_URL_E2E` is set, and the E2E deployment has current functions (`node scripts/verify/run.mjs deploy`).

- `node scripts/verify/run.mjs all history` creates the `with-history` persona, runs `.maestro/web/history.yaml`, and deletes the persona (its sessions go with it).
- The web entry launches and runs `.maestro/journeys/history.yaml`, which signs in through `.maestro/subflows/_sign-in.yaml`.

## Gotchas

- The tab bar under History and Profile (`athlete-tab-bar`, drawn by `app/(athlete)/_layout.tsx`) lights the active tab in the athlete's sport marker, not basketball's (#264). It draws nothing until that sport is known. Maestro can't read colours: the guard is `app/__tests__/athlete-tabs.test.tsx`.
- Regression for PR #105: History previously read the trainer-era `workoutSessions` table, so it was empty for every GPP athlete. It now reads `gppWorkoutSessions.getHistory`.
- Direct cold navigation to `/history` waits for Clerk's `useUser().isLoaded` before evaluating auth redirects so authenticated sessions do not bounce to Today or blank out.
