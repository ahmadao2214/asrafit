# In-app feedback

An athlete rates the app privately, reports a bug, or requests a feature from inside the app. Every submission saves to Convex and confirms with a toast. There is no in-app list of past submissions.

## Sub-features

- `feedback-flag`: a quiet flag (`send-feedback`, "Send feedback") at the end of the top row on Program, History, Workout detail, the warm-up, the active exercise and a completed review. Today, exercise details, the finish summary, sheets, drawers and dialogs have none.
- `send-feedback-sheet`: one sheet, "Send feedback", with `Bug`, `Idea` and `Rating` (`feedback-kind-bug`, `feedback-kind-idea`, `feedback-kind-rating`), each with its icon. The flag opens it on Bug. Changing the choice keeps what was typed. A choice can't change while one is sending. A failed send shows its error in the sheet; if the sheet was closed first, a toast says it was not sent.
- `settings-send-feedback`: App settings has one Send feedback row, under Help & feedback, that opens the same sheet ([Settings legal](./settings-legal.md) opens it). There is no "My feedback" history.
- `private-rating`: a 1–5 star rating with an optional note writes to `athlete_ratings`. Today asks for it after the 2nd completed workout in its own small sheet (`rating-prompt`, "Not now"), with a 45-day cooldown after a dismissal; the flag and App settings open it at any time.
- `store-review-split`: the native store review (`expo-store-review`) never depends on the private rating. It asks on objective milestones (5th completed workout or 1st completed phase check-in, 90-day cooldown, no wait after a private rating) and only when `EXPO_PUBLIC_ENABLE_STORE_REVIEW` is set.
- `bug-report` saves the title, details and severity in `bug_reports`. One line at the bottom (`bug-note`) names what goes with it: the account, the app version, and the workout, exercise and set when there is one, or else "the screen you’re on". URLs, replay IDs, credentials and attachments are never sent. The screen is the one the athlete is on; there is no picker.
- `feature-request`: one of six categories, a title and details write to `feature_requests`.
- `field-cursor` (#387): on Android, deleting in any feedback field keeps the cursor where the athlete put it. The shared `FeedbackField` is uncontrolled there (`defaultValue`), so typed text is never sent back to the native input; iOS and web stay controlled. Each field still stops at its limit. The sheet starts empty each time it opens.
- `guards`: `isInternal` is set server-side from verified Clerk emails in Convex `INTERNAL_EMAILS`; 20 submissions a rolling hour by default (`FEEDBACK_RATE_LIMIT_PER_HOUR`: a number, or `off`/`0` for none; internal testers exempt), refused with a ConvexError that says how many minutes to wait; `gppSessionId` must belong to the athlete; triage functions are `internal*` only; `e2e.remove` deletes all four feedback tables for a persona.

## How to get to it (user POV)

- Sign in and tap the flag at the top right of Program, History or a workout.
- Or tap the Profile tab, App settings, then Send feedback.
- "Report a bug", as text, appears if Google sign-in fails, Today cannot load the account, a workout is missing, a workout has no exercises, a page is missing or a screen fails to load. Signed out, the sheet is titled "Report a bug" and has no choices. A root crash has its own plain form. Loading, sign-in and the empty signed-out screens have none.
- The rating also opens by itself on Today after the 2nd completed workout.

## Driving it with Maestro

Preconditions:

- `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.
- The persona is `--state onboarded`. `run.mjs all` creates it, already inside the rating cooldown, so the Today prompt stays closed.

- **Whole journey.** Run `node scripts/verify/run.mjs all feedback`. It exits `0` with `- feedback: passed`, and the persona and its feedback rows are deleted.
- **Sign in.** The journey runs `.maestro/subflows/_open-sign-in.yaml` and `.maestro/subflows/_sign-in.yaml` and waits for `id: today-workout-card`.
- **Flag on Program.** It taps `Program`, waits for the flag (`send-feedback|Send feedback`, `01-program-flag`), taps it, and sees the three choices (`02-send-feedback`).
- **Bug.** It fills `bug-title-input|Short summary` and `bug-details-input|What happened\?`, switches to Idea and back to check that the words are kept, swipes to `bug-submit-button|Send bug report`, checks the note line, taps `bug-severity-minor` and submit, and waits for `Bug report sent` with no `bug-error` (`03-bug-sent`).
- **Idea.** From the flag on the empty History (`04-history-flag`) it picks `feedback-kind-idea`, then `feature-category-progress_maxes`, fills `feature-title-input|Idea title` and `feature-details-input|How would this help your training\?`, taps `feature-submit-button|Send idea`, and waits for `Idea sent!` with no `feature-error` (`05-idea`, `06-idea-sent`).
- **Rating.** From the same flag it picks `feedback-kind-rating`, taps `rating-star-5|5 stars`, types a note, taps `rating-submit-button|Send rating`, and waits for `Thanks for the rating!` with no `rating-error` (`07-rating`, `08-rating-sent`).
- Run `node scripts/verify/run.mjs all sign-in today-program history` to check that sign-in and Today have no flag, and that Program, History and a completed session’s review have one.
- **From a workout.** `node scripts/verify/run.mjs all workout-log-finish` opens the flag on Workout detail (`01b-detail-report-open`) and on Execute after set 1 is logged (`02a-execute-report-open`). Each note line names the workout; on Execute it also names the exercise and set 2. It closes the sheet with `feedback-close|Close` and checks that set 1 is still Done and set 2 still in hand. It doesn’t submit from either. The same journey checks that the warm-up has the flag, and that coaching cues and the finish summary don’t. The completed review is covered by `app/__tests__/workout-detail-report.test.tsx` and `app/__tests__/history-session-review.test.tsx`.
- **Cursor while deleting (Android).** `node scripts/verify/android.mjs run feedback-cursor` runs `.maestro/native/feedback-cursor.yaml` on the E2E release APK; it is also in the nightly `ANDROID_FLOWS`. It signs in an onboarded persona and opens each choice from the flag on Program. In each of the five fields it types `12345678`, deletes two from the end and types `9` (`1234569`), then moves the cursor left three, deletes two and types `0` (`120569`). It closes the sheet without sending. Evidence goes to `e2e-artifacts/android/feedback-cursor/`. `components/feedback/__tests__/FeedbackSheets.test.tsx` checks that typed text is not sent back to the field; Jest can't see the cursor itself.
- **Side effect.** Each submission is a Convex row (`athlete_ratings`, `bug_reports`, `feature_requests`), covered by `convex/__tests__/feedback.test.ts`. The flow checks the toast that follows each successful send.
- **Proof.** `e2e-artifacts/feedback/web/` holds the screenshots under `takeScreenshot/` and `startRecording/recording.mp4`; `all` adds `e2e-artifacts/feedback/web/result.json` with `"status": "passed"`.

- **Android keyboard (#388).** Run the native `.maestro/native/feedback-keyboard.yaml` journey with an onboarded test persona and Gboard visible. Inspect the long notes in Rating, Bug and Idea. The caret and lower field border should clear the keyboard, including after switching from a title. Scroll to Send with the keyboard still open. In Rating, hide the keyboard and tap the note again: the tapped line should come back whole, not cut by Gboard. In a short window, type more than four lines: the field should grow, and a drag that starts on it should still reach Send. The flow never submits a report.
- **iPhone keyboard (#440).** Run `.maestro/native/feedback-keyboard-ios.yaml` on an iPhone simulator with the software keyboard on and an onboarded test persona. In each `…-last-line` screenshot the last line of the note is above the keyboard, and in each `…-send-reachable` one the whole Send button is, with the keyboard still open. Then type a few more lines by hand, and tap back into the first line: the sheet should follow the caret both ways. It is not in a nightly run.
- **Android keyboard changes (#437).** With a sheet open, change Gboard's height while typing (open its emoji or clipboard panel, or resize it). The form keeps its room and focus, and the typed line stays in view. Log the bottom inset at the first render and count only tries where it still holds the old keyboard. Then attach a hardware keyboard: Send clears the toolbar and the navigation bar together. `components/feedback/__tests__/FeedbackSheetKeyboard.test.tsx` models both.

## Gotchas

- Maestro presses keys one at a time, slower than a held Backspace, so a pass of `feedback-cursor` doesn't rule out a jump during fast deletes. Hold Backspace on a device as well.
- The sheet's submit button starts below the 625px web viewport, and Maestro web leaves off-screen elements out. The flow repeats a swipe inside the sheet until the button shows.
- Each toast covers the center of the next row. The flow waits for it to clear before the next tap.
- The flag is a labelled control, so web reports its label (`Send feedback`) as the id and native its testID (`send-feedback`); the sheet’s Close is `feedback-close|Close` the same way.
- On web a labelled control's id is its aria label (`5 stars`, `Send rating`, `Short summary`); on native it is the testID (`rating-star-5`, `rating-submit-button`, `bug-title-input`). Keep both in the selector. The category and severity chips carry no aria label (their text names them), so their testIDs work on both.
- A persona made outside `e2e.provision` may see the rating prompt on Today, which blocks other taps.
- The native store review dialog can't be driven from the web harness; it needs a dev client built with `expo-store-review`.
- In the three submitted screenshots, check that the title and outline match the athlete’s sport and that both lines are legible on the sheet background (#382).
