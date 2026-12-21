# Profile

A signed-in athlete opens Profile and sees who they are, their three core-lift maxes, Training Science, App settings, and Feedback options.

## Sub-features

- `profile-redesign-screen`: an `onboarded` persona signs in, taps Profile, and sees the redesign Profile (`components/screens/record/ProfileScreen.tsx`): the name as the title (`profile-title`), the Training info group (its label is uppercase on screen), and the three core lifts by name in one card: Back squat, Bench press, Trap bar deadlift. With no max set, the card is one "Add your maxes" row (`profile-add-maxes`) naming all three; once any max is set, three tiles, and an unset tile reads "+ Add max".
- `profile-training-info` (#384): Category, Training days, Experience and Last assessment are buttons. A tap opens a short explanation under the row (one at a time; a second tap closes it): the athlete's value in a line, then why it matters in the same words Training Science uses (`CATEGORY_WHY`, `EXPERIENCE_WHY`). "More in Training Science" opens Training Science on the matching explanation (`?section=category`, `experience` for the Training experience part of Your profile factors, or `factors` for Last assessment); Training days has no section of its own, so its link opens the top. Each arrival remounts Training Science (the tab navigator keeps it mounted), so a second link opens its own section, and the page scrolls to the linked explanation itself (measured inside the sections, so Experience lands past Age) with no swipe. Back stays above the linked content so the athlete can return immediately. The journey follows the Category and Experience links, checks each explanation is on screen before any swipe on Training Science, goes Back, and closes the row. Email and Gender keep their own behaviour.
- `profile-max-sheet` opens from any core lift, or from Add your maxes with every unset lift in one visit (any can stay blank). Each lift is one set: weight in pounds and 1–10 whole reps. A saved lift opens on its max as a 1-rep set, so a known number is edited directly (Save max). A valid weight with blank reps says "Enter reps (1 for a known max)." so athletes know why Save is disabled. Typing a weight leaves blank reps blank. More reps show "Estimated max N lb" only once the set is valid, with how it changes working weights, and only "Use N lb as my max" (or Save N maxes) writes it.
- `profile-gender` (#293): one optional row under Email reads `Not set` until the athlete adds a value. It opens `GenderSheet` with nothing preselected, three choices (Male, Female, Prefer not to say) and Save. Prefer not to say clears the value; nothing records a decline. A failed save keeps the answer for a retry. The sheet's reason says the answer picks the athlete in the exercise demos and won't change the training plan: Female draws the female athlete in the live form demo on Execute and Exercise detail, and Male, Prefer not to say and no answer draw the standard athlete (`athleteForGender`). The journey checks that reason, sets Female, then clears it. It can't see the figure follow: headless browsers have no WebGPU, so check that on a simulator (see [Workout: start, log, edit, finish](./workout-log-finish.md)).
- `profile-name` (#386): the name and its pencil form one button, 44pt high, labelled `Name, <name>. Edit` (`profile-title-action`). It opens `NameSheet` on the saved name with Save and Cancel. The read-only email address appears below the name (`name-sheet-email`). Save is off until the trimmed name differs and isn't empty (a blank field says "Enter your name to save it."); the length limit is 50 characters after trimming. A longer paste stays intact so the athlete can shorten it. Save calls `users.setName` (own record, name only, trimmed, 1–50 checked again on the server) and Profile shows the new name from the live user query. While Save is pending, Close returns to Profile. Reopening shows the submitted name and prevents duplicate saves. A failed save keeps the draft for a retry. Another account signing in closes the sheet and drops the draft, and a save still in flight for the last account can't close or mark the new account's sheet. `users.name` is the source of truth: sign-in creates it once and never rewrites it. The journey cancels once, then saves a padded name and checks the trimmed title.
- `profile-training-science`: Training Science opens from the Learn group (`training-science-title`) with the three phases as words. Understanding your numbers opens in place (`understanding-numbers-title`), not as its own route, and Back returns to Training Science.
- `profile-settings-and-feedback`: App settings routes to `/(athlete)/settings`, and the Feedback rows open `RatingFeedbackSheet`, `BugReportSheet`, and `FeatureRequestSheet` in place.

## How to get to it (user POV)

Sign in as an onboarded athlete and tap the `Profile` tab in the bottom bar.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, `EXPO_PUBLIC_CONVEX_URL_E2E` is set, and the E2E deployment is current.

- `node scripts/verify/run.mjs all profile` creates an `onboarded` persona, runs `.maestro/web/profile.yaml`, and deletes the persona.
- The web entry launches and runs `.maestro/journeys/profile.yaml`, which signs in through `.maestro/subflows/_sign-in.yaml`.
- With no max set, the journey opens Add your maxes, enters 100 lb for 5 reps on Back squat, checks for 117 lb, enters 95 lb with no reps on Bench press, checks for "Enter reps (1 for a known max)." (#374), and closes without saving. Single-lift estimates, editing and dismissal are covered by the Profile regression tests.

## Gotchas

- Profile and Training Science scroll inside a React Native ScrollView. The journey swipes that view to reach rows below the 625px viewport (`.maestro/flow-layout.md`).
- An unset lift opens blank. One rep keeps the exact weight (it is the max). The Epley estimate for more reps rounds to the nearest pound.
- Sign out from Profile stays covered by [Sign in](./sign-in.md), App settings by [App settings](./app-settings.md), and feedback sheets by [Feedback](./feedback.md).
