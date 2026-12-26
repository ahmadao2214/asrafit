# Home weights

A home athlete says which dumbbells and kettlebells they own, from Profile. Their workouts then suggest one of those (`docs/RELATED_LIFT_WEIGHTS.md`, "Weights the athlete owns").

## Sub-features

- `home-weights-rows`: in Profile's Training equipment sheet, Home with Dumbbells or Kettlebells picked shows a row for each (`profile-weights-dumbbell`, `profile-weights-kettlebell`). Its value is "Add weights", or what they own in pounds ("5–25 lb"). Gym and Bodyweight have neither. While the saved weights aren't known the rows say "Loading…" and can't be opened.
- `home-weights-rack`: a row opens its rack (`profile-weights-rack`), a page of the same sheet. Every weight is a checkbox (`profile-weights-rack-25`). A tap takes or returns it, a slide sideways takes a run, up and down scrolls the sheet. Dumbbells start as a pair and kettlebells as one; **Pair | One** (`profile-weights-rack-count-2`, `-1`) changes the ones just touched. Owning the heaviest on the third shelf adds a fourth.
- `home-weights-other`: **Other weight** takes 1 to 200 lb in halves. It counts in the unit shown when it is added, by **Add**, the keyboard's Done, or leaving the page. **Done** with a wrong one stays and shows the rule over the field (`profile-weights-rack-rule`); **Back** does too, once. An empty field closes when they do anything else. A tap or a slide on a full rack (40) says so in the line over the shelves.
- `home-weights-adjustable`: **Adjustable** (dumbbells only) opens a page with one line and two ends (`profile-weights-adjustable-range-from`, `-to`). **Done** keeps it, **Back** doesn't, **Remove** takes it off.
- `home-weights-kilograms`: the lb | kg switch (`profile-weights-unit-kg`) is on kettlebells only. Weights are saved in pounds either way.
- `home-weights-save`: Done and Back return to Training equipment with nothing saved yet. **Save changes** sends only the kinds that changed, then the equipment if that changed. A failed save keeps everything for another try, and says so when the weights did go through. It can be closed while it saves.

## How to get to it (user POV)

Profile, tap **Training equipment**, **Home**, tick **Dumbbells** or **Kettlebells**, then tap its row.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed; the e2e URL is set.

- `node scripts/verify/run.mjs all home-weights` creates an `onboarded` persona, runs `.maestro/web/home-weights.yaml`, and deletes the persona.
- The journey slides a real finger over the first shelf for 5 to 25, picks 16 and 24 kg kettlebells, saves, opens the sheet again, takes the 5s off and saves that.
- **Proof.** `02-dumbbells.png` shows the slide's result, `03-kettlebells.png` the kilograms, `04-reopened.png` and `05-changed.png` what was saved.

## Gotchas

- The slide's start and end are parts of the runner's 1024 × 625 window. If the sheet's height changes, the finger can miss the shelf.
- On web the slide listens to the browser's own pointer events (`components/equipment/useSlide.web.ts`), since Tamagui's sheet would otherwise move along. Native uses React Native's own touch events and counts from the weight under the finger, so a sheet that is still rising doesn't matter. Both are covered by `components/equipment/__tests__/useSlide.test.tsx`.
- What the rack does with a tap, a slide, a typed weight and leaving is one function, `rackNext` in `lib/rackState.ts`. Escape, a tap outside, Android Back and a swipe down are covered by `components/settings/__tests__/TrainingEquipmentSheetPages.test.tsx`.
- A failed, slow or offline save, a save that fails after the sheet was closed, and the adjustable page are covered by `components/settings/__tests__/TrainingEquipmentSheet.test.tsx` and `app/__tests__/profile-equipment.test.tsx`.
