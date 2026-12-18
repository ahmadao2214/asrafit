# Signed in with no plan

An account with no program yet, signed in, lands on the First Run opener (#352). Sign-in sends a signed-in account straight back to that opener, so the opener can't offer `I have an account`: tapping it only flashed. It offers `Use a different account` instead. That signs out in place, like the save sheet's, and the opener then offers `I have an account`. `Choose your sport` still builds a plan, and its save offers `Save to this account`.

## Sub-features

- `opener-signed-in`: after sign-in, the opener shows the promise, `Choose your sport` and `Use a different account`, never `I have an account`.
- `opener-switch-account`: `Use a different account` signs out without navigating. The opener then shows `I have an account`, which opens Sign in's `Email address` field.

## How to get to it (user POV)

- Sign in with an account that has no plan. For example, a real account on a PR's test backend, or one whose intake never finished. You land on the First Run opener.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, with an e2e URL.

- `node scripts/verify/run.mjs all signed-in-no-plan` creates a `new` persona (a Clerk and Convex account with no intake). The web entry `.maestro/web/signed-in-no-plan.yaml` launches with cleared state and runs `.maestro/journeys/signed-in-no-plan.yaml`. That journey runs `_open-sign-in` and `_sign-in`, waits for the opener's promise and `first-run-switch-account`, checks `first-run-sign-in` is gone, taps `Use a different account`, waits for `first-run-sign-in` again, taps it and waits for `sign-in-email-input`.
- Proof: `03-signed-in-opener`, `04-signed-out-opener`, `05-sign-in` and `startRecording/recording.mp4` under `e2e-artifacts/signed-in-no-plan/web/`.

## Gotchas

- The opener reads Clerk's user (`useUser`), the same signal as the save sheet's `Signed in as …`.
- Don't make the switch open Sign in by itself. As the session ends, the root index redirects to the opener again (it remounts) and overrides the navigation. On 2026-12-18 a push after `signOut`, even one waiting for Convex auth to drop, landed back on the opener every time.
