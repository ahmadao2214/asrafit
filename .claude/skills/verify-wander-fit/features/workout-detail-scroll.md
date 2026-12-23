# Native Workout detail scroll

Regression for #407: on Android, Workout detail scrolled only when the drag started above the lifts.

## Sub-features

- `workout-detail-scroll-from-row`: a vertical drag that starts on a lift row scrolls the page, up and down, to the last lift and back.
- `workout-detail-scroll-no-activation`: that drag opens no lift, starts no workout, and moves no lift, wherever on the row it starts: the grips show only after Reorder. A plain tap still opens the lift sheet, with the prescription on screen before any scroll.
- `workout-detail-grip-still-drags`: with Reorder on, a drag that starts on the grip still reorders, and one from the rest of the row still scrolls (see [Native workout reorder](./workout-reorder.md)).
- `workout-detail-figure-turns`: in the lift sheet, a sideways drag turns the figure and clears "Drag to turn". The sheet neither closes nor scrolls.
- `workout-detail-row-wrap`: words in a lift's name and note never split. An amount too long to leave them room ("1 × 30s each side" at 360 dp) goes under them, reordering or not, and a short one ("2 × 12") stays beside them (#447).

## How to get to it (user POV)

Open an unlocked, uncompleted workout with more lifts than fit on the screen, from Today or Program. Drag up and down from the lift names, the sets and reps, and the gaps between rows.

## Driving it with Maestro

Preconditions: an Android emulator or phone with a build targeting the E2E backend, signed in as a seeded E2E athlete, at the top of Workout detail. Reorder must be showing. Use a small screen or a large font if the workout fits without scrolling.

- Run `.maestro/native/workout-detail-scroll.yaml` with `FIRST_LIFT` and `LAST_LIFT` set to regexes for the first and last lift rows. Add `FIRST_LIFT_TEMPO=1` when the first lift has a tempo, to check that it is on screen before any scroll and says what it means.
- It leaves `native-detail-scroll-top`, `native-detail-scroll-bottom`, `native-detail-scroll-reorder`, `native-detail-scroll-tap`, `native-detail-figure-turned` and, with a tempo, `native-detail-scroll-tempo`.
- The first lift needs a figure (`lib/exerciseFigure`), and the build has to be able to draw it, for the last step.
- Run it on iOS too, for comparison.
- Then tap Reorder and drag a grip with `agent-device` (`gesture pan`), to check that reordering still works.
- For the row wrap, use a 360 dp wide Android device and a workout with a lift counted "each side". Run `.maestro/native/workout-detail-row-wrap.yaml` with `LONG_ROW` and `SHORT_ROW` set to the two rows' testIDs, at 1.0 and at 1.3 text. Look at `native-detail-row-wrap` and `native-detail-row-wrap-reorder` for split words: Maestro can't see one.
- Record the Android version and the build tested.

## Gotchas

- With Reorder on, the list's pan can begin only in a strip at the left edge, as wide as the grip plus a small margin (`DRAG_STRIP_WIDTH` in `WorkoutDetailScreen.tsx`). A drag that starts in that strip doesn't scroll the page, even in the gap between two grips.
- A locked or completed workout, or one with a single lift, has no reorder list, so it can't catch this bug.
- Neither flow is in `ANDROID_FLOWS` (`scripts/verify/android.mjs`): no seeded persona opens on a long enough workout yet.
