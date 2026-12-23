# Rower, Ski Erg and Air Bike demos (#497): build spec

Status: **approved by Azhar on 2026-12-22.** Written that day against `origin/main` at `f1f69142`, and revised after two council rounds.

## What changes for athletes

Every Gym power day prescribes one or two of these machines, and none shows a figure today. Each will show the same moving athlete as every other exercise, on a simple version of the machine, with the working muscles lit. Nothing else on the workout screens changes.

## Decisions

Azhar agreed to all eight on 2026-12-22.

| # | Question | Decision |
| --- | --- | --- |
| 1 | What comes first? | These three demos. Exercise metadata gets its own issue. Phone-video capture is dropped. |
| 2 | Is scripted motion allowed? | Yes, for these three only. No recorded motion was found for any of them. |
| 3 | How detailed are the machines? | Simple and unbranded, like the bench and lat pulldown. |
| 4 | How do they ship? | One at a time, as each passes: rower, ski erg, air bike. |
| 5 | Who approves? | Azhar's yes on the video ships it. Greg gets the same video and the checklist below. His corrections are follow-ups, unless something is unsafe, which holds the release. |
| 6 | Which muscles light up? | See **Muscles**. |
| 7 | How fast does each demo move? | See **Pace**. |
| 8 | Do we wait for #448? | No. See **Working beside #448**. |

## Technique checklist for Greg

### Rower

From [Concept2's rowing technique](https://www.concept2.com/training/rowing-technique).

1. **Catch:** arms straight, body leaning forward from the hips, shoulders in front of the hips, shins no further than vertical. The heels may lift.
2. **Drive:** legs push first while the body keeps its forward lean, then the back swings, then the arms pull.
3. **Finish:** legs extended, body leaning back slightly, handle just below the ribs.
4. **Recovery:** the same in reverse. Arms go first, then the body, then the knees bend.

### Ski Erg

From Concept2's [blog](https://www.concept2.com/blog/skierg-technique) and [training page](https://www.concept2.com/training/skierg-technique), and our own exercise instructions.

1. **Top:** standing tall, hands slightly above the eyes or head, arms bent.
2. **Pull:** the trunk crunches forward and the knees bend while the handles come down.
3. **Bottom:** hands finish beside the hips or thighs, knees slightly bent.
4. **Return:** stand up as the hands rise.

### Air Bike

From our own exercise instructions. This one has the weakest source, so Greg's review matters most here.

1. The knee stays slightly bent at the bottom of the pedal stroke.
2. The arms push and pull in time with the pedals, with left and right opposite each other. Each handle is fully back when the pedal on its own side is 45° below straight forward, and fully forward half a turn later. This comes from Gym3D's model, so please confirm it.
3. The hips stay level on the seat and don't rock.
4. The body leans slightly forward and stays still, without twisting, and each elbow keeps a slight bend with its handle furthest away. From a [coach's form guide](https://www.quickanddirtytips.com/articles/7-tips-for-great-form-on-the-assault-bike-2), read on 2026-12-23. It doesn't say which arm goes with which leg.
5. That guide wants a straighter leg than ours at the bottom of the stroke: about 20° of knee bend, where ours bends about 33°. Please say which is better.

## How the motion is made

**The body leads and the machine follows.** We set the legs, trunk and arms from the checklist, then place the seat and handle where the body puts them.

Side-view tests on 2026-12-22, using our figure's limb lengths, showed why. The seat and foot offsets were estimates, so these are starting points.

| Rower | Gym3D's own stroke | Our stroke |
| --- | --- | --- |
| Shins at the catch | 26° past vertical | vertical |
| Ankle bend at the catch | not measured | 30°, with the heel lifted 15° |
| Elbows at the catch | 94°, with a 30° forward lean | 160° or more, with a 25° lean |
| Knees at the finish | 147° | 168° |
| Seat travel | 0.56 m | 0.43 m |

- **Heels:** a flat foot on the 45° footplate would bend the ankle 45°, so only the ball of the foot stays on the plate. The plate ends at the ball of the foot, because our shoe doesn't bend there and its toe would cut 15 mm into a longer plate.
- **Handle:** hands sit about 21 cm either side of center, with the handle about 66 cm high at the catch, the knees slightly in and the elbows slightly out. Lower or narrower, the female figure's arms cut into her knees. With these numbers both figures clear them, by 20 mm at the closest.
- **Air bike seat:** about 0.95–0.97 m high, with the body leaning forward about 20°. At Gym3D's default of 1.007 m, our figure can't reach the bottom pedal. Sitting nearly upright, it can't reach the forward handle.
- **Air bike seat, as built:** 0.99 m high and 19 cm behind the axle, with the toes 10–30° down. With the sole nearly level, as assumed above, the ankle would have to bend 60° at the top of the stroke. With the toes down it bends 28° at most, and the higher seat keeps the knee at 147° at the bottom.

A new script, `scripts/exercise-figure/build-machines.py`, generates the motion with the limb solver already in `generate-gaps.py`. It reuses that script's search for an encoding that fits 3 KB. The rower is encoded early, before its details are finished, because a second moving prop adds data and our largest clip is already 3,051 of 3,072 bytes.

## How each machine is drawn

The motion format carries two moving props and one fixed object. **It doesn't change.** New shapes go in `chalk/apparatus.ts`, with fixed sizes in `rig/constants.ts`, as the lat pulldown does.

| Machine | Fixed | Moving prop 1 | Moving prop 2 | Joined at draw time |
| --- | --- | --- | --- | --- |
| Rower | rail, footplates, fan housing | handle | seat | chain, from handle to housing |
| Ski Erg | tower, base, fan housing | left handle | right handle | one cord per handle |
| Air Bike | frame, seat, fan cage | left arm | right arm | cranks and pedals, see below |

- **Rower sizes** start from Gym3D's model (MIT).
- **Ski Erg sizes** start from Concept2's published product dimensions, checked before that PR starts. Gym3D has no ski erg. Checked on 2026-12-22: the floor stand is 60 × 127 × 216 cm.
- **Air Bike sizes and arm swing** start from Gym3D's model (MIT), except the seat height above.
- **Cranks and pedals** are one rigid piece that turns around the fixed axle. The player works out its angle from the two shoes on each frame and passes the renderer one extra position. That goes at the end of the shader's scene data, just before `viewport`, so nothing already there moves. `orbit.ts` must also move it on each frame. The pedals are round bars, so they look right at any angle. Stretching a crank between a shoe and the axle was rejected: it goes flat twice per turn and is inside out for half of it.
- **Chain and cords** are thin tubes stretched between a moving part and the fixed machine, as on the lat pulldown. Each tube's ends are tilted to its average direction, and each handle points along its chain or cord to within 30°, so the tube doesn't go flat. The ski erg's handles can't: in a real pull the cord swings through about 90° against the hand. Its test checks the drawn cord instead, which must never be thinner than half its width.

Left out on purpose: bolts, individual chain links, fan blades, logos and text. Monitors were on this list too, but without one a fresh reader took the ski erg for a cable machine, so it has a blank screen and a pale vented band around the fan.

### Framing

The rower is about 2.4 m long. In a square frame the athlete would be tiny on Execute, so the rower uses the 2:1 frame that the plank already uses, about 3 m wide, seen mostly from the side. The camera must fit the whole machine at every point in the stroke. The rower gets its own entry in the camera table in `chalk/player.ts`, with a ground line longer than the machine. The ski erg and air bike frames are chosen in their own PRs.

### Files the drawing touches

`types.ts`, `rig/constants.ts`, `motion/decode.ts`, `chalk/apparatus.ts`, `chalk/player.ts`, `chalk/orbit.ts`, `chalk/ponytail.ts`, `figurePlayer.ts`, `assets/exercise-figure/index.ts` and `scripts/exercise-figure/motion-codec.mjs`. The air bike also touches `chalk/shader.ts` and `chalk/renderer.ts`. New shapes use the existing equipment materials (6–9).

## Muscles

These follow the same rule as `chalk/muscles.ts`: light what the movement trains, and stripe only what clearly helps. They are coaching judgments, not measured activation.

| Machine | Lit | Striped |
| --- | --- | --- |
| Rower | quads, glutes, upper back | hamstrings, lats, lower back |
| Ski Erg | lats, core | triceps, glutes, hamstrings |
| Air Bike | quads, glutes | hamstrings, chest, upper back |

The highlight is steady, as on every exercise today. The effort pulse belongs to #500.

## Pace

Demos teach the shape of the movement, so they run at a calm pace, not at interval speed. These are proposals to judge on the video.

| Machine | One loop | Equal to |
| --- | --- | --- |
| Rower | 2.8 s | 21 strokes a minute, with the drive about a third of it, so legs, back and arms read as separate steps |
| Ski Erg | 2.4 s | 25 pulls a minute |
| Air Bike | 1.5 s | 40 turns a minute |

The still shown with Reduce Motion on is the pose a fresh reviewer recognizes most reliably.

## Checks

### On the shipped file, in Jest, so CI blocks on them

Add `lib/__tests__/exerciseFigureMachines.test.ts`, which decodes each shipped clip and samples it at twice its frame rate. The lat pulldown test works the same way. Every check runs on the male and female figures.

**All three**

- Palms stay within 4 mm of the grips, measured from the hand and knuckle joints. The female figure's elbows sit differently, so the forearm's direction would misread her grip.
- Hips stay within 5 mm of a constant height above the seat (rower and air bike).
- No joint goes below the floor.
- Elbows and knees stay at 175° or less and always bend the natural way.
- Named parts never overlap, measured between surfaces: arms and legs (rower), arms and tower (ski erg), knees and handles, and legs and frame (air bike). The test uses simple capsules and boxes, with limb sizes taken from the drawn body, not full meshes.
- Chain, cords and cranks never draw thinner than half their set width.

**Rower**

- The ball of each foot stays within 4 mm of its footplate. The heel may lift, the ankle bends 32° at most (the shin's tilt from square to the sole), and the toe doesn't go through the plate.
- Catch: elbows at least 158°, trunk 20–30° forward, shins at most 3° past vertical.
- Finish: knees at least 160°, trunk 10–20° back, elbows at most 100°, handle between the navel and the lower ribs and within 5 cm of the body.
- The elbows bend past 150° and straighten again once in every stroke, so arms that never pull fail.
- Drive order: the trunk stays within 5° of its catch angle until the legs reach 40% of their extension. The legs reach 80%, and the trunk passes vertical, before the elbows bend past 150°.
- Recovery order: the elbows pass 150°, the trunk is at least 10° forward and the hands are past the knees, all before the knees bend below 140°.
- Arms clear the legs by at least 10 mm.

"Extension" means the share of the seat's full travel.

**Ski Erg**

- Feet stay planted within 4 mm.
- Top: hands between eye level and 10 cm above the crown, elbows 90–150°, trunk no more than 10° forward, knees at least 165°.
- Bottom: hands 5–15 cm below the hip joint and within 10 cm in front of or behind it. Elbows 115–170°, trunk 30–60° forward, knees 130–160°. Start with the hands 10 cm below the joint.
- The trunk starts the pull: it has bent at least 10° by the time the hands have dropped 20 cm, and 20° by the time the elbows start to open.
- The wrists stay within 25° of straight.
- The hips hinge first: the trunk has bent at least 10° before the knees bend 10°.
- The pull takes 28–40% of the loop. Concept2 asks for a return twice as long as the pull.
- The cords, handles and fingers stay outside the drawn body.

The trunk comes back up about 12° while the hands finish the pull, as in Concept2's video. Greg, please confirm.

**Air Bike**

- The ball of each foot stays within 4 mm of its pedal, on the crank circle, turning forward at a steady speed.
- Knees are 140–155° at the bottom of the stroke and at least 65° at the top.
- Left and right pedals are half a turn apart, and the pelvis moves less than 5 mm.
- The trunk leans 15–25° forward.
- Each arm turns around its fixed axle, with the grip within 4 mm of its arc. Each handle travels at least 25 cm.
- Each handle is fully back when its own pedal is within 15° of 45° below straight forward.
- The soles tip 0–35° toes-down, and the ankles bend at most 32°.
- The shoulders stay square to within 3°: form guides ask for a still torso.
- The wrists stay within 25° of straight. Each elbow closes to 100° or less and opens to 135° or more.
- The drawn legs and shoes stay out of the frame, fan, cranks and arms, and the hands out of the body and monitor. The seat isn't checked, because the thighs press into it.

One shared helper also breaks each motion on purpose and confirms that the matching check fails. The faults are: a moved hand, a slid foot, early elbows, arms that never pull, a back that opens early, a trunk that comes forward late, an upright arms-only ski pull, a ski pull that stops at the chest, one that stops in front of the hips, backward pedaling, and arms out of time with the pedals.

### Before Azhar sees a video

1. The encoder's own limits pass: under 1 mm joint error, a clean loop, at most 3 KB.
2. `ponytail-gate.ts` passes on the new clip, with the machine added to what the ponytail can hit.
3. A full turn of the figure keeps the whole machine in the frame.
4. A fresh reviewer who isn't told the exercise names both the movement and the machine, from an unlabeled phone-size video.
5. The figure is compared with technique references at matching points in the stroke.
6. A design pass covers both boards, the lightest and darkest skin tones, and both figures, at the size the workout screen uses.

**Stop rule:** after two failed fixes to the same problem, stop and report the cause.

## License record

- `scripts/exercise-figure/manifest-machines.json` records each clip's method, its size references and their licenses. A Jest test fails if a machine clip has no entry.
- A new `THIRD_PARTY_NOTICES.md` carries Gym3D's full MIT notice if any of its measurements or code are used.
- These clips contain no TricksUp motion. Their limb lengths and closed-fist finger pose do come from it: `build-machines.py` reads both from the first frame of `goblet.wfm`, as every scripted clip does.

Not covered here: the repo is public and holds clips made from the paid TricksUp pack. Our notes say its license bars standalone redistribution. That needs its own check and doesn't block these three.

## Working beside #448

#448 is open and edits the same prop files. It already uses prop number 8 and fixed-object number 11.

- Build from `main` and give the new shapes numbers #448 doesn't use: props from 9 and fixed objects from 12.
- `motion/decode.ts` looks kinds up by position, and #448 doesn't edit it. Reserve positions 8 and 11 there, and reject a clip that uses a reserved number instead of drawing nothing. Our motion files then never need re-encoding.
- Whichever merges second brings the other in and reruns the figure tests.

## Build order

Each step is one PR and needs Azhar's yes to merge. None needs a database change or a new native build.

1. **Rower.** The build script, the rower, its checks and the license record.
2. **Ski Erg.** Reuses the script and checks.
3. **Air Bike.** Starts with the cranks and pedals.

Each PR also:

- removes its machine from `FIGURE_MOTION_PENDING`, adds it to the clip, still-pose and muscle tables, and updates the tests that list pending machines or count clips (177) and mapped exercises (198);
- updates `docs/exercise-figure/README.md`. No Maestro flow changes, because the journey doesn't;
- passes `bun run test:ci`, `bun run typecheck`, lint and formatting;
- gets an independent review before Azhar sees it, at most three rounds;
- carries a recording of the demo in a real Gym power day, playable on Azhar's phone.

The Air Bike PR empties the pending list.

## Out of scope

- Muscle, movement-pattern and search fields in the database
- Phone-video capture
- A general quality gate for the other 177 clips
- The effort pulse (#500) and sport moves (#498)
- Changes to the conditioning prescription

## Done when

- [ ] All three machines show a figure on Execute and in exercise details.
- [ ] `FIGURE_MOTION_PENDING` is empty.
- [ ] The contact and technique checks run in CI, and each is shown to catch a broken motion.
- [ ] A fresh reviewer names all three without a label.
- [ ] Azhar has approved each video, and Greg has each video and checklist.
- [ ] Each clip's sources and licenses are recorded.
