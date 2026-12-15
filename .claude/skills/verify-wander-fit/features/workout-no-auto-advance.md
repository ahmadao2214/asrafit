# Workout: no auto-advance after the last set

Regression for the self-starting move to the next exercise. Before PR #106, finishing an exercise's last set started a 1.5-second timer and the screen jumped to the next exercise on its own. Now the athlete stays on the finished exercise until they tap Next.

## Sub-features

- `workout-stays-on-last-set`: after logging every set of an exercise, `execute-title` stays on that exercise for more than 3 seconds without auto-advancing.
- `workout-manual-advance`: tapping `execute-next` (or the `Next Exercise` primary CTA) moves to the next exercise cleanly.

## How to get to it (user POV)

Start an unlocked, uncompleted workout, skip warm-up if present, log every set of the first exercise, wait several seconds to confirm the screen remains on that exercise, then tap **Next** to advance.

## Driving it with Maestro

Preconditions: dedicated iOS simulator with a local build targeting `wander-fit-e2e`, and an onboarded E2E athlete on Today whose workout is unlocked and not completed.

- Run `.maestro/native/workout-no-auto-advance.yaml` with the project test runner (it does not launch or sign in).
- The flow taps Start Workout on Today (which starts the session), skips warm-up (`warmup-skip`) if shown, copies `execute-title`, logs every set (`execute-primary`) while the button reads `Log Set`, waits 3 seconds, asserts `execute-title` is unchanged, then taps `execute-next` and asserts the title changed.
- Screenshots: `native-no-auto-advance-held`, `native-no-auto-advance-next`.

## Gotchas

- This flow starts a workout session and logs sets; use an E2E persona only, never the durable review account.
- The flow targets redesigned testIDs (`today-heading`, `warmup-skip`, `execute-title`, `execute-primary`, `execute-next`).
