# Workout demo

A visitor tries a sample workout on the public landing page without signing in.

## Sub-features

- Choose training days and switch between week and month views.
- Open a scheduled workout, edit reps and load, log three sets and review the summary.

## How to get to it (user POV)

Choose **View workout** on the weekly plan, then **Start workout**. Add a rep and a load to the goblet squat. Log each set, advance to the next exercise and choose **Finish workout**.

## Driving it with Maestro

Preconditions: Serve the static site from the repository root with `python3 -m http.server 4174 --directory landing`.
Run `maestro test -e LANDING_URL=http://localhost:4174 .maestro/landing/workout-demo.yaml`.
The flow records the workout, captures `workout-demo-summary` with 11 reps at 45 lb and returns to the plan.

## Gotchas

- The demo begins with a sample summary. Check the edited set after finishing to distinguish the visitor’s result.
- `landing/workout.test.mjs` checks day selection, calendar views, set updates and switching workouts in Chromium.
