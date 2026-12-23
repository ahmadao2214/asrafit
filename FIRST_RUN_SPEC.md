# First Run: one play, start to finish

What Azhar agreed on December 21, 2026. It replaces the first-week reveal planned earlier the same day. See `SPEC.md` for the wider redesign.

## The court

One drawing stays up through the whole intake, and each answer adds to it. The code is `lib/sportBoards/trip.ts` (where the play has got to), `components/board/TripBoard.tsx` (the drawing) and `components/screens/onboarding/FirstRunStage.tsx` (what holds it over the pages).

| Step  | Question                                                             | The court                                                                |
| ----- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 1     | Sport                                                                | Draws that sport's court, field or surface                               |
| 2     | First game                                                           | The route starts once a date is chosen. The suggested date draws nothing |
| 3     | Days                                                                 | The chosen days are stamped on the route                                 |
| 4     | Equipment                                                            | Stays as it is                                                           |
| 5     | Years in the sport, years of strength training, birth month and year | The athlete moves along the route as the sport answer changes            |
| FINAL | Your plan                                                            | No court. One athlete performs the three phases                          |

- The scorebug stays on top throughout. It grows with the athlete's text size, and puts the answers on two rows where one line can't hold them; the court gives up that height first.
- The court is smaller on short phones and on step 5. It folds away while the sport search is being edited.
- There is no screen or button to view the play, and nothing explains the rings or the chart.
- With Reduce Motion every state shows at once.

## The questions

- **Equipment** is Bodyweight, Full gym, Some equipment, in that order. The first two take one tap. Some equipment opens the gear list; saving it shows a count and Edit. The page never grows, so Continue stays put. Only Bodyweight moves, with the app's own exercise figure doing a push-up. A device that can't draw the figure shows a still of it.
- **Birth month and year** are two wheels. The year wheel opens beside 2005, with this year and every earlier one a turn away. Nothing is picked until the athlete picks it, and a typed year counts only when all four digits are in. They stay on the device.
- **Experience** is two questions with three answers each: under 1, 1–2, 3+. A marker circles the answer. A new sport clears the sport answer and keeps the strength one.
- **Days** is only the days and where the week's workouts land. The plan's size waits for the finish.
- **Your plan** puts each phase's dates under its name, with Build and Train in whole weeks from the first training day and Sharpen ending on the final workout. It shows sport, days and equipment. Each row opens its question, and Done comes straight back.

## What the answers do

- Years in the sport set the level and dose, as before.
- The strength answer is only stored. It changes no level, plan or dose. `saveStrengthTrainingExperience` records it on the intake after `completeIntake` succeeds. If that fails, the plan is still saved.
- `equipmentSetup` is what the program gets. The draft also keeps `equipmentPreset` and `homeGear`, on the device only, so the step reads back as it was left.
- A draft from an earlier version resumes where it was. With no equipment answer it goes to that question. With no strength answer it can still be saved from the finish.

## Rollout

Deploy the Convex functions to production before merging. The release check holds the app while production is missing a function name the app uses, and `saveStrengthTrainingExperience` is new. `completeIntake` keeps its arguments, so either side can be older than the other and plans still save; only the strength answer is lost.

## Telemetry

- Step `equipment` has index 4; `about` is 5 and `reveal` is 6. Key funnels on `step`.
- `first_run_step_advanced` from equipment carries `equipment_preset`, never the gear.
- Changing an answer from the finish sends no step events. The strength answer is never sent.

## Verification

`bun run test:ci`, `bun run typecheck`, and the `first-run` journey. Check the keyboard on iPad with `.maestro/native/save-plan-keyboard.yaml`. Use a test account for every sign-up.
