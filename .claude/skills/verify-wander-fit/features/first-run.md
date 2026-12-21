# First Run

A signed-out athlete opens the app on the First Run (the redesign: `components/screens/onboarding/`, stories under Page 01 in Storybook): the splash with the promise, five question screens under one court that every answer moves on (sport; season calendar; training days; equipment; birth month and year plus two experience questions on one screen), the finish (the play completes itself over the sport, days and gear), then "Save your plan", which creates the account and the program in one step and lands on the Program tab with Day 1 up next. Nothing starts by itself. Replaces the old sign-up and activation journeys. Terms: `GLOSSARY.md`. Decision: `docs/adr/0002-account-after-the-program-reveal.md`.

Check email and Google on every platform. Preview and production iOS builds with `EXPO_PUBLIC_APPLE_SIGN_IN=1` also show **Continue with Apple**. On the candidate, cancel each provider once and verify the form or draft survives. Repeat with a disposable returning account and check the same History after relaunch. Include Apple's Hide My Email in the device run. The web flow checks that Apple stays hidden.

## Sub-features

- `first-run-promise`: a cleared browser opens on the splash (`ASRAFIT`, `Earn your spot. Keep getting better.`, `Choose your sport`, `I have an account`), not `WELCOME BACK`.
- `first-run-intake`: persistent 44pt Broadcast Scorebug (`1/6`..`5/6` -> `FINAL`; cells SPORT, first game, DAYS, GEAR, AGE) fills live across `What sport are you training for?` (eight popular tiles in two rows of four, then All sports with search), `When is your first game?` (calendar + No set season), `Which days can you train?` (Mon/Wed/Fri preselected), `What can you train with?`, and `Tell us about your training` (birth month and year on two wheels that start unset, then years in the sport and years of strength training, circled with a marker; the age group fills the scorebug only after Continue checks it), following device light/dark scheme.
- `first-run-equipment`: its own step straight after the days (`4/6`): `Bodyweight`, `Full gym` (preselected), `Some equipment`, in that order. Bodyweight's push-up is the app's exercise figure. Some equipment opens a sheet with eight gear options; `Save gear (n)` stays off until one is ticked, and Cancel keeps the answer as it was. Afterwards the choice shows `1 selected` and Edit, and the page keeps its height. Ticked gear survives another choice, Back and a relaunch. This journey ticks Dumbbells, then chooses Bodyweight, which saves Home with no gear.
- `first-run-court`: the court for the picked sport, the route once a date is chosen (not for the suggested one), the days stamped on it, the athlete moving with the sport experience answer, then the finish by itself. It folds away while the sport search is edited. Reduce Motion shows each state at once.
- `first-run-reveal`: `Your pickleball plan` (`FINAL`) under the finished play. Three rows, sport, days and equipment, each open their question; its button reads `Done` and comes straight back. Then `Save my plan`. There is no button to view the play, and it never states a season length, a price, a lift, sets or reps.
- `first-run-strength`: the strength answer is stored on the intake after the plan is saved. It changes no level, plan or dose, and a failure to store it does not fail the save.
- `first-run-save`: the sheet has no skip; it offers Google, optional Apple, and email code (`Send code`, falling back to first name + password only if Clerk requires a password), then Clerk's 6-digit code `424242`, shown in six cells (`save-plan-code-digit-0` to `-5`) over the one `save-plan-code` field, creates the account and saves the program.
- `first-run-gender` (#293): one closed `Gender (optional)` row under the agreement, off until the box is checked. It opens in place. Skipping it takes no taps. The answer stays in memory (never the draft, analytics or logs), goes to the account after the plan saves, and can't block or fail the save. The journey picks Female and finds it on Profile.
- `first-run-program`: the save lands on the Program tab: `Up next · <day>` for Day 1 under the same phase bar, and no warm-up.
- `first-run-inspect` checks that `persona inspect` reports `intakeCompleted`, `hasProgram`, GPP week 1 day 1, `firstLaunchRecorded: true` and a Home program with an empty gear list.

## How to get to it (user POV)

Open the app while signed out. Tap `Choose your sport`, pick a sport, choose a first-game date or `No set season`, pick training days, answer "What can you train with?" (Full gym, Some equipment or Bodyweight; its note says it can change for any workout), turn the wheels to a birth month and year, answer years in the sport and years of strength training, tap `Continue`, look over the plan (Edit any row), then tap `Save my plan`, read the agreement and check the box before continuing. The box starts unchecked. Ages 14–17 must confirm guardian permission. Opening a legal link leaves the box unchanged. Email, Google, Apple and saving to a signed-in account require acceptance.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed; the e2e URL is set; the e2e deployment runs this checkout's functions and has the generated templates (`node scripts/verify/run.mjs deploy`).

- `node scripts/verify/run.mjs all first-run` runs it. Like the old sign-up flow, the runner makes no account first: it writes a new `e2e-<run>-signup+clerk_test@example.com` address and a random password to `e2e-artifacts/persona-latest.json` and passes them as `PERSONA_EMAIL` and `PERSONA_PASSWORD`. The `-signup` shape is what `delete` and `sweep` accept.
- The web entry `.maestro/web/first-run.yaml` launches with a cleared state and runs `.maestro/journeys/first-run.yaml`.
- On the equipment step, choose `first-run-equipment-home`, tick Dumbbells on the sheet (`04a-gear`), save it and check `1 selected` (`04b-equipment`), then choose `first-run-equipment-bodyweight` and check the count goes away. The saved choice is editable in [App settings](./app-settings.md).
- On the finish, check `FINAL`, the days and `Bodyweight` (`06-reveal`), open the days with `first-run-reveal-days`, tap `Done` and check it came back (`06b-reveal-edited`).
- Before typing the code, check all six code cells are on screen (`08a-code-cells`).
- After Maestro passes, the runner inspects the account, then redacts the password and deletes the Clerk user and its Convex rows whether or not anything failed.
- Proof is `01-promise` through `10-first-workout` (`04a-gear`, `04b-equipment`, `06-reveal`, `06b-reveal-edited`, `07-save-plan`, `08-account`, `08a-code-cells`) and `startRecording/recording.mp4` under `e2e-artifacts/first-run/web/`.

- Check that the welcome, questions, reveal and save sheet have no bug button.
- After the save, choose Take a quick tour on Program, check the first workout hint, tap Skip, open Today and confirm the first workout offers Start Workout (`10-first-workout`).

## Gotchas

- The picker shows only sports that both this app and the deployment know. A deployment seeded before Pickleball has no Pickleball tile, so the journey fails there at `id: "Pickleball"`. Run `deploy`, which adds missing sports.
- The journey picks Pickleball to prove a sport added after the first catalog. Basketball stays the default and is checked on the same screen.
- Maestro web reports a pressable's accessibility label as its id. The screens' buttons (`ActionButton` labels itself) and choice rows are tapped by their text (`tapOn: "Continue"`, `tapOn: "No set season"`), sport tiles by their label (`id: "Pickleball"`). The equipment choices are matched by testID or label (`id: "first-run-equipment-home|Some equipment.*"`), and the finish's rows by `id: "first-run-reveal-days|Days: .*"`. The about screen's month is tapped on the wheel (`id: "birth-month-1|January"`). The year wheel has 121 rows, so the journey taps its first one to focus it and types `1995`, which jumps there. On a phone the year wheel is one adjustable control for VoiceOver and TalkBack, so its rows aren't in the accessibility tree: turn it with a swipe. The two experience rows match by testID or label (`years-choice-new`, `strength-years-choice-1-2`). After the code the flow waits for `Up next · …` and the Program season slider (`id: "program-season|Season"`). Name and password need unique native IDs so web automation types into separate fields. Match inputs by their label or testID (`save-plan-email-input`, `save-plan-name`, `save-plan-password`, `save-plan-code`).
- The season calendar pushes `No set season` below the 625px viewport, and the experience choices sit below it too, so the journey swipes the inner list before tapping them.
- Section labels such as `Popular` are uppercased with `textTransform`; the journey asserts titles and values, which are plain strings.
- Keyboard (#181): on the season screen, Space (`inputText: " "`) on No set season picks a date and Space again clears it. On the days screen, a tap adds Tuesday (4 sessions) and one Space removes it (3 sessions), so a double press fails the flow.
- No set season keeps the program the same whatever the date. A season date would make it depend on the day the flow runs.
- The shared wander-fit-e2e dev deployment is redeployed by other runs. If the save fails with `extra field firstLaunchAt`, the deployment is running older functions: run `deploy` again.
- Today needs the generated program templates. `deploy` runs the generator per category.
- The save sends the athlete's local date and UTC offset (`localDayArgs`), and a new program's calendar anchors on that date, so an evening save west of UTC still puts Day 1 on today when today is a training day (an M/W/F save on Wednesday 4pm Pacific is Day 1 Wednesday, not Friday). When the previous backend rejects the extra date fields, the client retries the older signature.
- Without the generated templates the save reports that the first workout is unavailable. The draft stays on the device for retry.
- Saving to an account whose program lost its intake, or never got `intakeCompletedAt`, keeps that program and its sessions, fills in what is missing, and shows the kept-program notice.
- Native: there is no Maestro flow for the First Run on iOS. On the iOS 27.2 simulator, Maestro 2.12.1's `inputText` dropped characters from the email (`signup+clerk_test@example.com` arrived as `sinupcer_test@eaple.com`), which sends Clerk a real address. Prove native runs with the device tooling (`agent-device fill`) and a recording instead.
- A local simulator build must be signed (ad-hoc is enough: `CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO`). An unsigned build has no keychain access, so SecureStore fails: the draft never persists and Clerk can't keep a session.

### Age check (#313)

- The About screen asks a neutral birth month and year on wheels. On Continue the device turns them into an age group (`lib/ageCheck.ts`); the draft saves the group and check version. For youth it also saves the month the check ran, so a draft reopened in a later month asks again. Only the group goes to the account and analytics (`age_group`). The month and year stay in the screen's memory: never in the draft, logs, network or recordings.
- New enrollment opens on the first day of the month after the 14th birthday month (born May 2012: June 1, 2026). Ages 14–17 still confirm guardian permission on Save your plan.
- An impossible month or year shows `Check your birth month and year.` and restricts nothing.
- An underage answer clears any age group from the draft and restricts the step on the device for 30 days (`lib/ageCheckRestriction.ts`: only the time of the answer is stored), across restarts. The screen offers `Contact support` and the date to check again. After that date the question opens again. Web keeps the most recent pause time after expiry and tags a fresh check with it. A tab that missed the pause must check again. Expiry never rewrites another tab’s plan. The pause time stays on the device.
- A draft without a checked age group (made before this check) goes back to the About screen. Save your plan refuses email, Google, Apple and a signed-in save while the device is restricted or the draft has no checked group.
- Returning athletes signing in through `/(auth)/sign-in` are never asked.
- Prove it: on web and iPhone, a birth month 14 years back this month is restricted; next month's value is admitted as `14-17`; relaunch keeps the restriction.
