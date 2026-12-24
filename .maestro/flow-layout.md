# Flow layout

Web flows are Maestro YAML, but Playwright runs them by default (`scripts/verify/pw-runner.mjs`). The sections marked **Maestro CLI only** apply to web runs with `VERIFY_ENGINE=maestro`. Native flows always run under Maestro.

`.maestro/web/<flow>.yaml` is the web entry. It sets `url: ${VERIFY_URL}`, launches the app, and `runFlow`s `.maestro/journeys/<flow>.yaml`. Sign-in, evidence start, and evidence stop live in `.maestro/subflows/`. `.maestro/native/native-launch.yaml` is a standalone launch/relaunch regression for iOS and Android with `appId: com.offseason.asrafit`; it does not sign in or reset an account. Other native entries launch and `runFlow` the shared journey where one exists.

Credentials are env vars. The runner passes `PERSONA_EMAIL` and `PERSONA_PASSWORD` to each flow. The sign-in subflow reads `${PERSONA_EMAIL}` and signs in with Clerk's test code `424242`; Save plan uses the password only if Clerk requires it.

## Maestro web and testID

Maestro web matches a React Native Web `testID` with `id:`. An accessibility label can replace the ID on web, so match either one. First Run opens sign-in through “I have an account”. Each of the six sign-in cells has a distinct `nativeID` so Maestro targets the correct field as focus moves. Save plan draws six boxes (`save-plan-code-digit-0` through `-5`) over one `save-plan-code` field labelled “Verification code”. On iPad, run `.maestro/native/save-plan-keyboard.yaml` from the freshly opened test sheet with the software keyboard enabled. Check the screenshots for a visible cursor, text and validation message in portrait and a narrow window. Profile uses `profile-sign-out` and keeps `nativeID="sign-out"` for the `/profile#sign-out` anchor.

Maestro web's `scroll` and `scrollUntilVisible` move `window` only, and the driver omits elements outside the viewport. A screen that scrolls inside a React Native `ScrollView` does not move. A `swipe` sends a touch drag, which does scroll that inner view. Set edit uses one to reach the actions on short screens. The driver reports the testID as `resource-id`. `nativeID` is only for typing into an input whose xpath would otherwise collapse.

## Subflow headers

Checked with Maestro 2.12.1.

`runFlow` parses the called file as a full flow. A file with no config section fails at runtime with `Config Section Required`. `maestro check-syntax` accepts that file, so it does not catch this. The called file needs `url:` or `appId:` above `---`. Journeys and subflows repeat `url: ${VERIFY_URL}` for that reason.

The entry file chooses the driver. `url:` starts Chromium. `appId:` starts a simulator.

`launchApp` does not follow the entry. Maestro copies the header of the file that contains `launchApp` onto that command. A nested file headed `appId: com.offseason.asrafit` logged `Launch app "com.offseason.asrafit"` under a web parent and left Chromium at `data:,`. The same parent running a nested file headed `url: https://example.com` opened that URL. `launchApp` stays in the platform entry, beside that entry's header. The shared journey and the subflows do not launch.

`onFlowStart` and `onFlowComplete` in a nested header run under the parent config. `env:` on the nested header, or on the `runFlow` command, overrides those names for that call only. The shared files set no `env:` of their own.

## Hold gestures and the settle wait

**Maestro CLI only.** Checked with Maestro 2.12.1 and Chrome 157 on the old activation flow (since replaced by the First Run).

`longPressOn` does trigger a 2-second hold on web. `CdpWebDriver.longPress` moves the mouse to the element, then runs Selenium `clickAndHold`, a 3000 ms pause, and `release`. The old commitment button committed during that press, and the program was created at GPP week 1 day 1.

After every tap, long press, or swipe, Maestro waits for the page to settle. On web, `CdpWebDriver.waitForAppToSettle` passes `null` as the timeout, so `waitToSettleTimeoutMs` on the command is dropped (it shows in the log and has no effect). With no timeout, the wait fetches the hierarchy up to 10 times, 200 ms apart, until two fetches match. A spinner keeps the hierarchy changing. After the commitment tap, the wait ran 7 seconds, and after the long press it ran 8. The app had already moved from "You're Committed!" to Today before the next command ran.

Assert screens that stay up, not a state that lasts only while a request is in flight. The First Run journey asserts the Program tab's Up next card, which stays up, and runs `persona inspect`.

A screen that sits under a fixed bottom bar can still put its target below the 625px viewport. Tapping it fails with `move target out of bounds`. Swipe the inner list first, as on the First Run's about-you screen.

## DevTools transport crash

**Maestro CLI only.** Checked with Maestro 2.12.1 against CI logs from 2026-11-22 and 2026-11-23 (#174).

Maestro's web driver opens a new DevTools websocket for every JS call. Now and then, in the first ten seconds after `launchApp`, Chrome closes one before it answers. `maestro.log` then shows `Failed to execute JS` with `No message with id N received within 30000ms`, and the command fails with `null cannot be cast to non-null type kotlin.Int`. Despite the message, the socket closed within seconds; nothing waited 30 seconds. The driver's `executeJS` retries only navigation errors, so it returns null, and `deviceInfo` throws on the null width.

It hits whichever command reads the hierarchy first: the First Run assertion, the `first-run-sign-in` tap's settle wait, or the sign-in email tap. The failure screenshot shows the page rendered and ready. A wait in the flow does not help, because the wait reads the hierarchy too. The "33 seconds" in the runner summary is persona setup and Maestro start-up plus about eight seconds of flow.

`scripts/verify/run.mjs` retries a flow once when the failed attempt's `maestro.log` has both lines and the flow took none of its own screenshots. An assertion that came back false never matches.
