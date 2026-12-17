# Workout demo

A visitor tries a sample workout on the public landing page without signing in.

## Sub-features

- Choose training days and switch between week and month views.
- Pick one of nine sports in the planner or in **From the gym to the game**. Both menus stay in step. Basketball is the default. The same athlete appears in that sport's workout, three drills and finishing move.
- Open a scheduled workout, edit reps and load, log three sets and review the summary.

## How to get to it (user POV)

Choose **View workout** on the weekly plan, then **Start workout**. Add a rep and a load to the goblet squat. Log each set, advance to the next exercise and choose **Finish workout**.

## Driving it with Maestro

Preconditions: Serve the static site from the repository root with `python3 -m http.server 4174 --directory landing`.
Run `maestro test -e LANDING_URL=http://localhost:4174 .maestro/landing/workout-demo.yaml`.
The flow records the workout, captures `workout-demo-summary` with 11 reps at 45 lb and returns to the plan. It then switches to Tennis, logs that workout, captures `workout-demo-tennis-summary` and checks the matching **Forehand winner** example.

## Gotchas

- The demo begins with a sample summary. Check the edited set after finishing to distinguish the visitor’s result.
- Maestro can't tap an option in a native menu. The flow types T, the first sport with that letter, then presses Enter.
- `python3 -m http.server` ignores byte ranges, so a seek restarts a video. Use a range-capable server to check scrubbing.
- `landing/workout.test.mjs` checks the sport order, categories, athletes, clips and posters in both themes, and that switching sports keeps logged sets. It also checks day selection, calendar views, set updates and switching workouts in Chromium.
