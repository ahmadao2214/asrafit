# Native workout screen scroll

Regression for #407: on Android, the workout scrolled only when the drag started above the exercises.

## Sub-features

- `workout-detail-scroll-from-row`: a vertical drag that starts on a row scrolls the list, up and down, to the last exercise and back.
- `workout-detail-scroll-no-activation`: that drag opens no row, starts no workout, and moves no exercise, also when it starts on a grip: a grip needs a short hold first. A plain tap opens the row, and How to in it opens the exercise with the prescription on screen before any scroll.
- `workout-detail-grip-still-drags`: a held grip drags (see [Native workout reorder](./workout-reorder.md)).
- `workout-detail-figure-turns`: in the lift sheet, a sideways drag turns the figure and clears "Drag to turn". The sheet neither closes nor scrolls.
- `workout-detail-row-wrap`: words in an exercise's name never split (#447). The sets and reps stand beside the name, and under it from 1.3 text.

## How to get to it (user POV)

Open an unlocked, uncompleted workout with more lifts than fit on the screen, from Today or Program. Drag up and down from the lift names, the sets and reps, and the gaps between rows.

## Driving it with Maestro

Preconditions: an Android emulator or phone with a build targeting the E2E backend, signed in as a seeded E2E athlete, at the top of the workout. Its rows must have grips. Use a small screen or a large font if the workout fits without scrolling.

- Run `.maestro/native/workout-detail-scroll.yaml` with `FIRST_LIFT`, `SECOND_LIFT` and `LAST_LIFT` set to regexes for those rows. Add `FIRST_LIFT_TEMPO=1` when the first lift has a tempo, to check that it is on screen before any scroll and says what it means.
- It leaves `native-detail-scroll-top`, `native-detail-scroll-bottom`, `native-detail-scroll-grip`, `native-detail-scroll-tap`, `native-detail-figure-turned` and, with a tempo, `native-detail-scroll-tempo`.
- The first lift needs a figure (`lib/exerciseFigure`), and the build has to be able to draw it, for the last step.
- Run it on iOS too, for comparison.
- Then drag a grip with `agent-device` (`gesture pan`), to check that reordering still works.
- For the row wrap, use a 360 dp wide Android device and an exercise with a long name counted "each side". Run `.maestro/native/workout-detail-row-wrap.yaml` with `ROW` set to its testID, at 1.0, and at 1.5 text with `LARGE_TEXT=1`. Look at `native-detail-row-wrap` for split words: Maestro can't see one.
- Record the Android version and the build tested.

## Gotchas

- The drag is a `PanResponder` that takes the touch only after the grip was held for 160 ms (`components/screens/training/MovableRows.tsx`). Before that the scroll has it.
- A locked or completed workout has no grips, so it can't catch this bug.
- Neither flow is in `ANDROID_FLOWS` (`scripts/verify/android.mjs`): no seeded persona opens on a long enough workout yet.
