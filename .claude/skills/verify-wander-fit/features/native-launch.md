# Native launch

Regression for iOS 27's required UIScene lifecycle: the local Release app must stay open and render the First Run, both on a clean launch and a relaunch. A successful build alone does not prove this.

## Sub-features

- `native-launch-first-run`: clean launch renders `Earn your spot. Keep getting better.` with `first-run-start` and `first-run-sign-in`.
- `native-launch-sign-in`: tapping `I have an account` opens `Sign in` with the email field and `Send code`.
- `native-relaunch-first-run`: relaunching the app stays open on the First Run without crashing on UIScene lifecycle checks.

## How to get to it (user POV)

Install the local Release build of `com.offseason.asrafit` on an iOS 27.2 simulator and launch, navigate to Sign in, then terminate and relaunch the app.

## Driving it with Maestro

Preconditions: local Release build built with Xcode 27.2 / SDK 58 installed on a dedicated iOS 27.2 simulator targeting only `https://modest-kudu-493.convex.cloud` and Clerk test configuration.

- Run `.maestro/native/native-launch.yaml` on that simulator. This screen-only flow clears its local app state, never submits credentials, and never resets an account.
- Expect `Earn your spot. Keep getting better.` with `first-run-start` and `first-run-sign-in` after each launch; `I have an account` opens `Sign in` with the email field and `Send code`.
- Preserve `native-launch-first-run`, `native-launch-sign-in` and `native-relaunch-first-run` screenshots. Authenticated athlete proof is separate and must use the dedicated device tooling.

### Launch art

- Check the filled AF on the Home Screen. Record the cold launch. Measure time from the plain Chalkboard to the first stroke. Check the white chalk tracing the A, each copper stroke, then the mark settling above ASRAFIT. A faint outline before the first stroke or a jump to the complete logo fails this check. With Reduce Motion enabled the mark stays still.
- After First Run appears, the launch overlay must be gone. On a signed-in cold launch with a slow Today query, watch the upper copper edge rise and the lower one reach Start Workout. The button can be tapped immediately. A fast Today load can skip the whole gesture.
- Open a workout link directly and return from the background. Neither should replay the drawing or divert to Today.

### Sign-in return link (Android)

- `oauth-return-running`: with First Run open, `wanderfit://oauth?…` (where Clerk returns after Google or Apple sign-in) opens no screen. `not-found` must not appear.
- `oauth-return-cold-start`: starting the app from that link lands on the First Run, not `not-found`.
- Run `.maestro/native/oauth-return.yaml`. On Android it is in the nightly runner (`scripts/verify/android.mjs`, `ANDROID_FLOWS`). iOS's auth sheet catches the link itself, so iOS never showed the bug, but the flow passes there too.

## Gotchas

- SDK 54's generated AppDelegate created `UIWindow` without a scene delegate and exited with `UIScene life cycle is required for apps built with this SDK` under Xcode 27.2. SDK 58 generates a `SceneDelegate` by default.
- Do not add a tracked generated `ios/` directory or downgrade Xcode to hide this failure.
