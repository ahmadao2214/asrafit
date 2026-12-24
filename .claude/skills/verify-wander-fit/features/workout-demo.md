# Workout demo

A visitor walks through a season on the public landing page without signing in: sport and position, week, workout, one lift, fist bump, season chart, streak.

## Sub-features

- Pick one of ten sports. Soccer is the default, and one athlete stays with each sport.
- Tap a position on the field. It changes the workouts. On a phone, scrolling rolls the ball through the positions until one is tapped. Tennis, Badminton, Pickleball and Running have no positions.
- Choose training days and the game date, switch between week and month, and move a workout.
- Open a workout, change its order, edit reps and load, and log three sets. The fists meet at the end.
- Follow the season week by week, by dragging or with the arrow keys.
- Tap a week to miss it. One short week burns low, two in a row put the streak out. The burning ball can be thrown and the runner held; the app itself only shows the picture.

## How to get to it (user POV)

Scroll into the phone, or tap a position and then **See your week**, **View workout** and **Start workout**. Add a rep and a load to the back squat. Log each set, move to the next exercise and choose **Finish workout**, then **Done**. Keep scrolling to the streak.

## Driving it with Maestro

Preconditions: Serve the static site from the repository root with `python3 -m http.server 4174 --directory landing`.
Run `maestro test -e LANDING_URL=http://localhost:4174 .maestro/landing/workout-demo.yaml`.
The flow picks Midfielder, logs the workout with 45 lb on the back squat and captures `workout-demo-done`, `workout-demo-season`, `workout-demo-streak-out` and `workout-demo-streak`.

## Gotchas

- Maestro can't tap an option in a native menu. Type its first letter, then press Enter.
- `python3 -m http.server` ignores byte ranges, so a seek restarts a video. Use a range-capable server to check scrubbing.
- The burning ball loads when the visitor scrolls near it, so wait a moment before judging the streak picture.
- `landing/workout.test.mjs` checks the sport order, athletes, clips, positions and plans, set logging, the season keys, the streak rules and offline visits in Chromium.
