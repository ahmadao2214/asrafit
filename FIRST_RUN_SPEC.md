# First Run: one intake, start to finish

What Azhar agreed on December 21 and 22, 2026. It replaces the first-week reveal planned earlier. See `SPEC.md` for the wider redesign.

## The band

The question gets the screen. One overlay stays up through steps 1–5 (`components/screens/onboarding/FirstRunStage.tsx`): the scorebug, and under it a slim band with Back at the left and one mark in the middle (`StageMark.tsx`). There is no court.

| Step  | Question                                                                              | The mark                                                     |
| ----- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 1     | Sport                                                                                 | The AF logo, drawn once                                      |
| 2     | First game                                                                            | The sport's own mark takes the logo's place, in Ember        |
| 3–5   | Days, equipment, then years of training, birth month and year, and an optional gender | The same mark. It hops once for each answer given or changed |
| FINAL | Your plan                                                                             | No band. One athlete performs the three phases               |

- The mark never loops. With Reduce Motion it is still.
- The band folds to Back's row while the sport search is edited.
- On a 390 × 844 phone at standard text, steps 2–5 fit without scrolling and step 1 shows all eight popular sports and the search.

## The scorebug

- An answered cell is a button that opens its question. The current step and unanswered cells are not. A screen reader hears "Sport, Basketball. Edit".
- Opening an earlier question loses nothing: later answers stay in the bar and stay tappable, and Continue goes on from there. When the question was opened from the finish, Done goes back to the finish.
- The step tile reads the whole bar out in one line.
- It grows with the athlete's text size, and puts the answers on two rows where one line can't hold them.

## The questions

- **Equipment** is Bodyweight, Full gym, Some equipment, in that order. The first two take one tap. Some equipment opens the gear list; saving it shows a count and Edit. The page never grows, so Continue stays put. Only Bodyweight moves, with the app's own exercise figure doing a push-up. A device that can't draw the figure shows a still of it.
- **Birth month and year** are two fields. Each opens a sheet: twelve months, or the years from this one back 120. A pick closes the sheet. Neither starts on an answer, and nothing says why they are asked. They stay in memory, never in the draft, logs, network or session replays; only the age group is kept.
- **Gender** is one row under the title "Gender", and Continue never waits for it. Screen readers hear "You can skip this".
- **Experience** is two questions with three answers each: under 1, 1–2, 3+. A marker circles the answer. A new sport clears the sport answer and keeps the strength one.
- **Days** is only the days and where the week's workouts land. The plan's length waits for the finish.
- **Your plan** says "12 weeks to first game", in the sport's own word for it, only when the last workout lands before that day; otherwise, and with no set season, "12-week plan". The three phases carry no dates there. Preview Week 1 lists them under "Your phases" with weeks and dates ("Wks 1–4 · Dec 23–Jan 19"): Build and Train in whole weeks from the first training day, Sharpen ending on the final workout. No session totals. Edit answers shows sport, first game, days, equipment and about you. Each row opens its question, and Done comes straight back.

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
