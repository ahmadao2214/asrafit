# In-app feedback

An athlete rates the app privately, reports a bug, or requests a feature from inside the app. New journey in PR #131. Every submission saves to Convex and confirms with a toast. There is no in-app list of past submissions.

## Sub-features

- `profile-feedback-entry`: Profile has a "Feedback & support" section with `Rate AsraFit` (`profile-feedback-rate`), `Report a bug` (`profile-feedback-bug`) and `Request a feature` (`profile-feedback-feature`), each with its icon (Star, Bug, Sparkles), and no "My feedback" history view. The three sheets are on the design system (`SystemSheet` via `FeedbackSheetFrame`): instrument ground, Close as text, one filled send button, choices stroked in the marker when chosen, stars filled with the marker.
- `private-rating`: a 1–5 star rating with an optional note writes to `athlete_ratings`. Today prompts for it after the 2nd completed workout, with a 45-day cooldown after a dismissal; Profile opens it at any time.
- `store-review-split`: the native store review (`expo-store-review`) never depends on the private rating. It asks on objective milestones (5th completed workout or 1st completed phase check-in, 90-day cooldown, no wait after a private rating) and only when `EXPO_PUBLIC_ENABLE_STORE_REVIEW` is set.
- `bug-report` saves the title, details and severity in `bug_reports`. Preview the screen, control, platform, app version and, when signed in, relevant workout, exercise and set. Exclude URLs, replay IDs, credentials and attachments. Profile lets the athlete change the affected screen; the chosen screen is listed first under "Included with your report", because it is sent.
- `feature-request`: one of six categories, a title and details write to `feature_requests`.
- `field-cursor` (#387): on Android, deleting in any feedback field keeps the cursor where the athlete put it. The shared `FeedbackField` is uncontrolled there (`defaultValue`), so typed text is never sent back to the native input; iOS and web stay controlled. Each field still stops at its limit. Each sheet keys its fields by draft, so reopening one starts empty.
- `guards`: `isInternal` is set server-side from verified Clerk emails in Convex `INTERNAL_EMAILS`; 20 submissions a rolling hour by default (`FEEDBACK_RATE_LIMIT_PER_HOUR`: a number, or `off`/`0` for none; internal testers exempt), refused with a ConvexError that says how many minutes to wait; `gppSessionId` must belong to the athlete; triage functions are `internal*` only; `e2e.remove` deletes all four feedback tables for a persona.

## How to get to it (user POV)

- Sign in, tap the Profile tab, then a row under "Feedback & support", just above Settings and Sign Out.
- Open **Report a bug** from Profile. The form suggests the last screen you visited, including the week or month calendar. Tap **Change** to pick another screen.
- Workout detail, the active exercise and completed workout reviews each have one bug icon. The warm-up, exercise details, finish summary, sheets, drawers and dialogs have none.
- A report action appears if Google sign-in fails, Today cannot load the account, a workout is missing, a workout has no exercises, a page is missing or a flow crashes. The root crash screen offers a text action. Normal loading, empty program, sign-in and signed-out screens have no report action.
- The rating also opens by itself on Today after the 2nd completed workout.

## Driving it with Maestro

Preconditions:

- `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.
- The persona is `--state onboarded`. `run.mjs all` creates it, already inside the rating cooldown, so the Today prompt stays closed.

- **Whole journey.** Run `node scripts/verify/run.mjs all feedback`. It exits `0` with `- feedback: passed`, and the persona and its feedback rows are deleted.
- **Sign in.** The journey runs `.maestro/subflows/_open-sign-in.yaml` and `.maestro/subflows/_sign-in.yaml` and waits for `id: today-workout-card`.
- **Open Profile.** It taps `Profile`, waits for `Training info`, opens `/profile#sign-out`, waits for `id: 'profile-feedback-rate|Rate AsraFit'`, and asserts `Feedback & support` and no "my feedback" / "my submissions" text (`01-profile-feedback`).
- **Rating.** It taps the Rate row, asserts the sheet says `Shared privately with the AsraFit team to help improve your training.` (`01b-rating-sheet`), then taps `id: "rating-star-5|5 stars"`, types a note (`rating-note-input|Anything working well.*`), swipes the sheet until `rating-submit-button|Send rating` shows, taps it, and waits for `Thanks for the rating!` with no `rating-error` (`02-rating-submitted`).
- **Bug report.** It taps the Report a bug row, fills `bug-title-input|Short summary` and `bug-details-input|What happened\?`, swipes to `bug-submit-button|Send bug report`, taps `bug-severity-minor` and submit, and waits for `Bug report sent` with no `bug-error` (`03-bug-submitted`).
- **Feature request.** It taps the Request a feature row, then `feature-category-progress_maxes`, fills the title and details (`feature-title-input|Idea title`, `feature-details-input|How would this help your training\?`), taps `feature-submit-button|Send idea`, and waits for `Idea sent!` with no `feature-error` (`04-feature-submitted`).
- Run `node scripts/verify/run.mjs all sign-in today-program history` to check that sign-in, Today, Program, the week schedule and History have no report button. History checks that a completed session’s review has one.
- **Contextual bug reports.** `node scripts/verify/run.mjs all workout-log-finish` drives them on a fresh persona: on Workout Detail it taps `id: "workout-detail-report|Report a problem with this workout"`, waits for `bug-title-input|Short summary` and `Report a bug` (`01b-detail-report-open`), taps `bug-report-sheet-close|Close`, and waits for the sheet to go with the detail still showing. On Execute, after set 1 is logged, it taps `id: "execute-report|Report a problem with .*"` (`02a-execute-report-open`), closes the sheet the same way, and asserts set 1 is still Done and set 2 still in hand. It doesn't submit from either; submission is covered above. The same journey checks that warm-up, coaching cues and the finish summary have no report button. The completed review is covered by `app/__tests__/workout-detail-report.test.tsx` and `app/__tests__/history-session-review.test.tsx`.
- **Cursor while deleting (Android).** `node scripts/verify/android.mjs run feedback-cursor` runs `.maestro/native/feedback-cursor.yaml` on the E2E release APK; it is also in the nightly `ANDROID_FLOWS`. It signs in an onboarded persona and opens the three sheets from Profile. In each of the five fields it types `12345678`, deletes two from the end and types `9` (`1234569`), then moves the cursor left three, deletes two and types `0` (`120569`). It closes each sheet without sending. Evidence goes to `e2e-artifacts/android/feedback-cursor/`. `components/feedback/__tests__/FeedbackSheets.test.tsx` checks that typed text is not sent back to the field; Jest can't see the cursor itself.
- **Side effect.** Each submission is a Convex row (`athlete_ratings`, `bug_reports`, `feature_requests`), covered by `convex/__tests__/feedback.test.ts`. The flow checks the toast that follows each successful send.
- **Proof.** `e2e-artifacts/feedback/web/<timestamp>/feedback/` holds the four screenshots under `takeScreenshot/` and `startRecording/recording.mp4`; `all` adds `e2e-artifacts/feedback/web/result.json` with `"status": "passed"`.

- **Android keyboard (#388).** Run the native `.maestro/native/feedback-keyboard.yaml` journey with an onboarded test persona and Gboard visible. Inspect the long notes in Rating, Bug and Idea. The caret and lower field border should clear the keyboard, including after switching from a title. Scroll to Send with the keyboard still open. In Rating, hide the keyboard and tap the note again: the tapped line should come back whole, not cut by Gboard. In a short window, type more than four lines: the field should grow, and a drag that starts on it should still reach Send. The flow never submits a report.
- **iPhone keyboard (#440).** Run `.maestro/native/feedback-keyboard-ios.yaml` on an iPhone simulator with the software keyboard on and an onboarded test persona. In each `…-last-line` screenshot the last line of the note is above the keyboard, and in each `…-send-reachable` one the whole Send button is, with the keyboard still open. Then type a few more lines by hand, and tap back into the first line: the sheet should follow the caret both ways. It is not in a nightly run.
- **Android keyboard changes (#437).** With a sheet open, change Gboard's height while typing (open its emoji or clipboard panel, or resize it). The form keeps its room and focus, and the typed line stays in view. Log the bottom inset at the first render and count only tries where it still holds the old keyboard. Then attach a hardware keyboard: Send clears the toolbar and the navigation bar together. `components/feedback/__tests__/FeedbackSheetKeyboard.test.tsx` models both.

## Gotchas

- Maestro presses keys one at a time, slower than a held Backspace, so a pass of `feedback-cursor` doesn't rule out a jump during fast deletes. Hold Backspace on a device as well.
- Profile scrolls inside a React Native `ScrollView`, which Maestro web's `scroll` doesn't move. The flow opens `/profile#sign-out` to reach the feedback rows (`.maestro/flow-layout.md`).
- Each sheet's submit button starts below the 625px web viewport, and Maestro web leaves off-screen elements out. The flow repeats a swipe inside the sheet until the button shows.
- Each toast covers the center of the next row. The flow waits for it to clear before the next tap.
- The bug actions are labelled controls, so web reports their label (`Report a problem with this workout`) as the id and native their testID (`workout-detail-report`, `execute-report`); the sheet's Close is `bug-report-sheet-close|Close` the same way.
- On web a labelled control's id is its aria label (`5 stars`, `Send rating`, `Short summary`); on native it is the testID (`rating-star-5`, `rating-submit-button`, `bug-title-input`). Keep both in the selector. The category and severity chips carry no aria label (their text names them), so their testIDs work on both.
- A persona made outside `e2e.provision` may see the rating prompt on Today, which blocks other taps.
- The native store review dialog can't be driven from the web harness; it needs a dev client built with `expo-store-review`.
- In the three submitted screenshots, check that the title and outline match the athlete’s sport and that both lines are legible on the sheet background (#382).
