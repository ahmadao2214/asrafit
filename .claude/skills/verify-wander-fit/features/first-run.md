# First Run

A signed-out athlete opens the app on the First Run (the redesign: `components/screens/onboarding/`, stories under Page 01 in Storybook): the splash with the promise, five questions on four screens (sport; season calendar; training days; age group and years training on one screen), the reveal (the play, Build · Train · Sharpen, the first session and the rhythm), then "Save your plan", which creates the account and the program in one step and lands on the Program tab with Day 1 up next. Nothing starts by itself. Replaces the old sign-up and activation journeys. Terms: `GLOSSARY.md`. Decision: `docs/adr/0002-account-after-the-program-reveal.md`.

## Sign-in options

Check email and Google on every platform. Preview and production iOS builds with `EXPO_PUBLIC_APPLE_SIGN_IN=1` also show **Continue with Apple**. On the candidate, cancel each provider once and verify the form or draft survives. Repeat with a disposable returning account and check the same History after relaunch. Include Apple's Hide My Email in the device run. The web flow checks that Apple stays hidden.

## Sub-features

- `first-run-promise`: a cleared browser opens on the splash (`AsraFit`, `Let's build your plan for this season.`, `Choose your sport`, `I have an account`), not `WELCOME BACK`.
- `first-run-intake`: persistent 44pt Broadcast Scorebug (`1/5`..`4/5` -> `FINAL`) fills live across `What sport are you training for?`, `When is your first game?` (calendar + No set season), `Which days can you train?` (Mon/Wed/Fri preselected), and `Tell us about your training` (age group + experience), following device light/dark scheme.
- `first-run-reveal`: `Basketball plan` (`FINAL`), `Open season` for no set season, the play board without the retired Lottie ball, the phases `Build`, `Train`, `Sharpen`, and `3 days / week`. It never states a fabricated season length or price.
- `first-run-save`: the sheet has no skip; it offers Google, optional Apple, and email code (`Send code`, falling back to first name + password only if Clerk requires a password), then Clerk's 6-digit code `424242` creates the account and saves the program.
- `first-run-program`: the save lands on the Program tab: `Up next · <day>` for Day 1 under the same phase bar, and no warm-up.
- `first-run-inspect`: after Maestro passes, `persona inspect` must show `intakeCompleted`, `hasProgram`, GPP week 1 day 1 and `firstLaunchRecorded: true`.

## How to get to it (user POV)

Open the app while signed out. Tap `Choose your sport`, pick a sport, choose a first-game date or `No set season`, pick training days, select age group and training experience, tap `See your play`, then tap `Save my plan`, read the agreement and check the box before continuing. The box starts unchecked. Ages 14–17 must confirm guardian permission. Opening a legal link leaves the box unchanged. Email, Google, Apple and saving to a signed-in account require acceptance.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed; the e2e URL is set; the e2e deployment runs this checkout's functions and has the generated templates (`node scripts/verify/run.mjs deploy`).

- `node scripts/verify/run.mjs all first-run` runs it. Like the old sign-up flow, the runner makes no account first: it writes a new `e2e-<run>-signup+clerk_test@example.com` address and a random password to `e2e-artifacts/persona-latest.json` and passes them as `PERSONA_EMAIL` and `PERSONA_PASSWORD`. The `-signup` shape is what `delete` and `sweep` accept.
- The web entry `.maestro/web/first-run.yaml` launches with a cleared state and runs `.maestro/journeys/first-run.yaml`.
- After Maestro passes, the runner inspects the account, then redacts the password and deletes the Clerk user and its Convex rows whether or not anything failed.
- Proof is `01-promise` through `10-first-workout` (`06-reveal`, `07-save-plan`, `08-account`) and `startRecording/recording.mp4` under `e2e-artifacts/first-run/web/`.

- Check that the welcome, questions, reveal and save sheet have no bug button.
- After the save, choose Take a quick tour on Program, check the first workout hint, tap Skip, open Today and confirm the first workout offers Start Workout (`10-first-workout`).

## Gotchas

- Maestro web reports a pressable's accessibility label as its id. The screens' buttons (`ActionButton` labels itself) and choice rows are tapped by their text (`tapOn: "Continue"`, `tapOn: "No set season"`), sport tiles by their label (`id: "Basketball"`). The about screen's rows carry no label, so they are tapped by testID (`age-choice-18-35`, `years-choice-new`), and the scorebug's `first-run-progress-val-age` must read `18-35` before `See your play` (a text tap on `Performance` once left the age unset and the button disabled). After the code the flow waits for `Up next · …` and the Program season slider (`id: "program-season|Season"`). Name and password need unique native IDs so web automation types into separate fields. Match inputs by their label or testID (`save-plan-email-input`, `save-plan-name`, `save-plan-password`, `save-plan-code`).
- The season calendar pushes `No set season` below the 625px viewport, and the years choices and `Save my plan` sit below it too, so the journey swipes the inner list before tapping them.
- Section labels such as `Popular` are uppercased with `textTransform`; the journey asserts titles and values, which are plain strings.
- Keyboard (#181): on the season screen, Space (`inputText: " "`) on No set season picks a date and Space again clears it. On the days screen, a tap adds Tuesday (4 sessions) and one Space removes it (3 sessions), so a double press fails the flow.
- No set season keeps the program the same whatever the date. A season date would make it depend on the day the flow runs.
- The shared wander-fit-e2e dev deployment is redeployed by other runs. If the save fails with `extra field firstLaunchAt`, the deployment is running older functions: run `deploy` again.
- Today needs the generated program templates; the reveal no longer reads them. `deploy` runs the generator per category.
- The save sends the athlete's local date and UTC offset (`localDayArgs`), and a new program's calendar anchors on that date, so an evening save west of UTC still puts Day 1 on today when today is a training day (an M/W/F save on Wednesday 4pm Pacific is Day 1 Wednesday, not Friday). When the previous backend rejects the extra date fields, the client retries the older signature.
- Without the generated templates the save reports that the first workout is unavailable. The draft stays on the device for retry.
- Saving to an account whose program lost its intake, or never got `intakeCompletedAt`, keeps that program and its sessions, fills in what is missing, and shows the kept-program notice.
- Native: there is no Maestro flow for the First Run on iOS. On the iOS 27.2 simulator, Maestro 2.12.1's `inputText` dropped characters from the email (`signup+clerk_test@example.com` arrived as `sinupcer_test@eaple.com`), which sends Clerk a real address. Prove native runs with the device tooling (`agent-device fill`) and a recording instead.
- A local simulator build must be signed (ad-hoc is enough: `CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO`). An unsigned build has no keychain access, so SecureStore fails: the draft never persists and Clerk can't keep a session.
