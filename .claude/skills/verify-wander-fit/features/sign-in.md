# Sign in

A signed-out athlete taps `I have an account` on the First Run and sees the Sign in screen: an email field and Send code. Send code moves to a six-cell code entry and Verify and sign in.

Check email and Google on every platform. Preview and production iOS builds with `EXPO_PUBLIC_APPLE_SIGN_IN=1` also show **Continue with Apple**. On the candidate, cancel each provider once and verify the form or draft survives. Repeat with a disposable returning account and check the same History after relaunch. Include Apple's Hide My Email in the device run. The web flow checks that Apple stays hidden.

## Sub-features

- Returning Google and Apple sign-in never create accounts. A new identity must go through First Run. The retired Google callback returns to the root without transferring a sign-in to signup.
- `sign-in-screen`: the `Sign in` heading, the supporting line, the email field, Send code, and Build your play are visible.
- `web-document-hydration`: Router 58's custom HTML forwards document-context attributes, head assets and body scripts. The static export must hydrate past `Loading...`; the screen flow also asserts the sign-in control IDs. A successful export alone does not prove hydration.
- `sign-in-email-focus`: tapping the email field leaves Send code on screen and does not start a session.
- `sign-in-today`: with a fresh onboarded persona, sending a code and entering `424242` shows the `today-heading` date heading and the Today workout card.
- `sign-in-back`: browser Back from Today after that sign-in stays on Today (the workout card shows again), never the First Run. A First Run screen entered while signed in with a program hands over to the tabs; a save that finishes on the reveal still lands on Program.
- `sign-in-sign-out`: that same persona opens App settings, taps Sign out, and lands on the First Run with `I have an account`.

## How to get to it (user POV)

- Open the site with no Clerk session. Tap “I have an account” on First Run.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, and `node scripts/verify/run.mjs launch` is serving the export. No Clerk session is stored in Maestro's browser.

- Open the served URL: `.maestro/sign-in-screen.yaml` launches `${VERIFY_URL}` with a cleared browser state.
- Expect `Sign in`, `Enter your email and we will send a sign-in code.`, `Email address`, and `Send code`.
- Tap `Email address`.
- Expect `Send code` to still be visible. The screen-only flow does not press it.
- `node scripts/verify/run.mjs all sign-in` requires the e2e URL. The web entry `.maestro/web/sign-in.yaml` sets `url: ${VERIFY_URL}`, launches, and runs `.maestro/journeys/sign-in.yaml`. That journey starts evidence, runs `.maestro/subflows/_open-sign-in.yaml` (the First Run, then `I have an account`), runs `.maestro/subflows/_sign-in.yaml` with `PERSONA_EMAIL` (email, Send code, then `424242`), expects `today-heading` and `Today`, waits for `today-workout-card` and `Start Workout`, presses browser Back and waits for `today-workout-card` again with no First Run promise, opens Profile, then `/settings#sign-out`, taps Sign out, expects First Run, visits `/google-save-callback`, checks First Run again (`06-retired-callback`), and stops evidence. The shared files do not launch. The signed-out screen check, which never submits, is `node scripts/verify/run.mjs screen`.
- Proof of the submitted path is `03-today`, `03b-today-after-back`, `04-settings`, `05-signed-out`, and `startRecording/recording.mp4` under `e2e-artifacts/sign-in/web/`.

## Gotchas

- The submitted path uses a new `e2e.<timestamp>+clerk_test@example.com` user on `wander-fit-e2e`. It does not use the shared manual account.
- A missing Clerk publishable key leaves the page on `Loading...`.
- The controls are `sign-in-email-input`, `sign-in-send-code`, `sign-in-code-input-digit-0` to `-5`, `sign-in-verify-code`, `sign-in-different-email`, and `sign-in-build-plan`. Maestro targets each digit separately using its unique `nativeID`. Pasting a full code also fills all six cells. Typing over a digit in the first cell replaces only that digit: only this journey asks the shared sign-in steps to check it (`RETYPE_FIRST_DIGIT`, screenshot `02a-first-digit-replaced`). Save plan uses a single `save-plan-code` field.
- Clerk development instances with email codes enabled accept the fixed test code for test addresses.
- Maestro web matches a React Native Web `testID` with `id:`. Include the accessibility label as an alternative when the driver reports it instead.
- The card renders with the program. The deploy step generates the program templates, so the title becomes the workout name; this flow still asserts only the card, not the name.
- App settings keeps Sign out below the fold in its own scroll view. Maestro web scrolls `window`, so `scrollUntilVisible` does not move that list. It also omits text outside the viewport, so `id: settings-sign-out` can match while the words `Sign out` do not. The flow opens Profile, then follows `/settings#sign-out` from whatever URL it was given. On web the button centers itself in the overflowing ancestor while that hash is set, including after a hash-only navigation that does not remount the screen. It keeps up with sections that load above it, and a wheel, touch, or scroll key from the person cancels it. The flow waits for the words `Sign out` before it taps.
- `startRecording` writes `startRecording/recording.mp4` into the evidence folder. A recording failure is logged and does not fail the flow. Do not weaken the today-heading or Today assertions to make a video succeed.
