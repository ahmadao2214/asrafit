# Native launch

Regression for iOS 27's required UIScene lifecycle: the local Release app must stay open and render the First Run, both on a clean launch and a relaunch. A successful build alone does not prove this.

## Sub-features

- `native-launch-first-run`: clean launch renders `Let's build your plan for this season.` with `first-run-start` and `first-run-sign-in`.
- `native-launch-sign-in`: tapping `I have an account` opens `Sign in` with the email field and `Send code`.
- `native-relaunch-first-run`: relaunching the app stays open on the First Run without crashing on UIScene lifecycle checks.

## How to get to it (user POV)

Install the local Release build of `com.offseason.asrafit` on an iOS 27.2 simulator and launch, navigate to Sign in, then terminate and relaunch the app.

## Driving it with Maestro

Preconditions: local Release build built with Xcode 27.2 / SDK 58 installed on a dedicated iOS 27.2 simulator targeting only `https://modest-kudu-493.convex.cloud` and Clerk test configuration.

- Run `.maestro/native/native-launch.yaml` on that simulator. This screen-only flow clears its local app state, never submits credentials, and never resets an account.
- Expect `Let's build your plan for this season.` with `first-run-start` and `first-run-sign-in` after each launch; `I have an account` opens `Sign in` with the email field and `Send code`.
- Preserve `native-launch-first-run`, `native-launch-sign-in` and `native-relaunch-first-run` screenshots. Authenticated athlete proof is separate and must use the dedicated device tooling.

## Gotchas

- SDK 54's generated AppDelegate created `UIWindow` without a scene delegate and exited with `UIScene life cycle is required for apps built with this SDK` under Xcode 27.2. SDK 58 generates a `SceneDelegate` by default.
- Do not add a tracked generated `ios/` directory or downgrade Xcode to hide this failure.
