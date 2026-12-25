# Runtime exercise figure

The app draws the **Chalk-Cel** character on a WebGPU canvas. The same character,
navy sleeveless kit and cross-trainers appear in Execute, Exercise detail and the developer viewer.
All three use the bundled motion files offline.

## Pipeline

- `lib/exerciseFigure/clips.ts` maps 201 exercise slugs to 184 motion
  files. The original box
  jump remains in the developer viewer for clip repair. Both box jumps use the warm-up recording with a clear landing
  and step down because the original recording intersects the box.
- `chalk/player.ts` decodes one motion and samples its 55 recorded joints. The camera stays fixed
  throughout each rep. In the lift sheet on Workout details the athlete can turn the figure with a
  sideways drag (`components/exercise-figure/figureTurn.tsx`), as the developer viewer does.
  Execute's figure stays fixed: a sideways swipe there goes to the next lift.
- `chalk/pose.ts` derives joint rotations and stabilizes limb twist over the loop.
  The lateral step adjusts the lead foot path and solves the knee to clear the step.
  The raised row fits the platform to the heels.
- `chalk/sculpt.ts` and `chalk/apparatus.ts` define the athlete and equipment.
  Run `bun scripts/exercise-figure/bake-chalk.ts` after changing the body or kettlebell.
  Their packed buffers ship in `assets/exercise-figure/chalkMeshes.ts` so the first workout
  skips mesh generation. Other equipment is built per clip.
- `chalk/muscles.ts` maps exercise slugs to primary and supporting regions. These are editorial
  movement profiles, not measured activation. Ambiguous drills and unsupported regions stay unlit.
- `chalk/palette.ts` fills primary regions with the chalkboard accent, on both boards and for every sport, and
  stripes supporting regions a step lighter. The skin follows the tone the athlete picked in App settings (`skinTone.ts`, Warm by default) and is the same on both boards. Dark contours separate the athlete from the
  paper on Whiteboard. A palette change updates a uniform and redraws a held frame.
- `chalk/renderer.ts` and `chalk/shader.ts` run two passes. The first deforms the triangle mesh
  and shades four samples per pixel. The second combines depth, material and coverage to draw the
  contours and floor line. Supporting stripes use the undeformed surface so they follow the body.
- `components/exercise-figure/ExerciseFigure.tsx` manages canvas sizing, animation, GPU errors,
  focus and background pauses. `ExerciseDemoFigure.tsx` loads the drawing code on demand.
- `app/dev/exercise-figure.tsx` provides motion, sport, board and orbit controls plus a frame-time readout.

## In the workout

Execute (`app/(athlete)/workout/execute/[id].tsx`, under the lift's name) and Exercise detail
(the form demo card) show the figure, in release and development builds, when all of these
hold (`useLiveDemo` in `figureSwitch.ts`):

- the figure switch is on. It is on by default. A development build lets a developer turn it
  off with **In workouts** on the dev screen until the next reload; a release build has no off
  switch;
- the exercise has a usable teaching motion (`lib/exerciseFigure/clips.ts` maps exercise slugs to motions);
- WebGPU is there and the GPU reports no error.

Otherwise Execute shows no stage and Exercise detail no card, so the screen reads as it does
without the demo: an unknown exercise, Expo Go, a browser without WebGPU, or a GPU error never
leave an empty frame or a "cannot draw" message.

With Reduce Motion on, the figure holds one frame. Touches pass through it, so the swipe between
exercises still works.

Historical checks on the earlier renderer, on an iOS simulator on 2026-11-30, in a real workout (goblet squat, reverse lunge and
plank with figures; hip thrust and a stretch without):

| Check | Result |
|---|---|
| Scrolling the card with the figure on screen | The figure kept drawing at the same rate (about 50 fps on a busy Mac) |
| Opening and closing the figure card 60 times | Memory grew 0.7 MB a cycle; with the switch off the same cycles grew 0.6 MB, so no leak shows above the development build's own growth |
| App to the background and back | The workout came back with the figure drawing |
| No WebGPU | Unit tests only: the card shows the icon |

A simulator draws with the Mac's GPU. Frame rate on a real device is still to measure.

## The female athlete

An athlete who chose Female in Profile sees a woman in the figure. Everyone else, including
"Prefer not to say" and no answer, sees the standard athlete. The gender row is the only control
(`lib/exerciseFigure/athlete.ts`). The athlete value reveals gender, so it never goes to
analytics, Sentry or the assistant connector.

- `chalk/female.ts` slims the standard body and brings the shoulders in. It solves the elbows
  again, so hands, feet, grips and equipment stay where the motion file puts them.
- `chalk/ponytail.ts` simulates the ponytail live at a fixed 60 steps a second. The
  prototype step, before equipment collisions, took 0.8 ms (median) on a Mac with the JIT off, a
  stand-in for Hermes.
- `bun scripts/exercise-figure/ponytail-gate.ts` plays every clip for six laps and checks the
  tail for whip, floor, equipment and stability. A clip that can't pass goes in
  `PONYTAIL_HELD_BACK_REASONS` and gets the standard athlete. The list is empty today.
- Still to measure on an iPhone: the tail step should stay under 2 ms at p99. If it doesn't, use
  fewer solver passes first, then move the step to a WebGPU compute pass.

## Earlier renderer

The prior Wedge player, signed-distance renderer and rig remain for reference tests and tooling.
Their six-pass timings and silhouette comparisons do not measure the current character.

## Assets

| File | Size | What |
|---|---|---|
| `goblet.wfm`, `lunge.wfm`, `rdl.wfm`, `plank.wfm`, `wgs.wfm` | 1225, 1200, 1568, 570, 1847 B | The first five of 185 motion files. Format: `motion-format.md`. |
| `kettlebell.sdf.ts` | 40,920 B (55 KB as base64) | The kettlebell's distance grid, 7 mm voxels. Shipped once per prop. |

Synthesized clips (`build-warmups-core-custom.py` and its siblings) are checked as code before anyone looks at a render: `python3 scripts/exercise-figure/pose-gates.py knee_plank snap_down` measures the coaching points (joint angles, contacts, alignment) on every frame and exits non-zero on a miss. Make a motion file with `node scripts/exercise-figure/encode-motion.mjs`, and a prop grid with
`node scripts/exercise-figure/encode-prop.mjs`.

### Lat Pulldown and Drop Landing

Both lat pulldown grips use a `cable_bar` (prop 7) and `lat_machine` (environment 10).
The machine dimensions are seat height, pad height, pulley height and the pad’s horizontal
distance forward of the pulley, in metres. The lower ring of the cable moves with the clamp.
Its upper ring stays on the pulley. The wide grip sits on the angled ends and the close
grip sits on the straight section.

To regenerate, set `TEMPLATE` to the extracted bench press dump directory from
`batch-encode.mjs` and `OUT` to a scratch directory. The adapted motions need Python with
NumPy. The landing generator only needs Python and Bun.

```sh
python3 scripts/exercise-figure/adapt-fbx.py "$TEMPLATE" scripts/exercise-figure/manifest-adapt.json "$OUT" adapt_lat_pulldown,adapt_close_grip_lat_pulldown
for clip in adapt_lat_pulldown adapt_close_grip_lat_pulldown; do
  bun scripts/exercise-figure/encode-motion.mjs "$OUT/$clip" assets/exercise-figure --split-hands
done
python3 scripts/exercise-figure/pose-gates.py drop_landing
python3 scripts/exercise-figure/build-lower-plyo-custom.py --only drop_landing --out "$OUT"
cp "$OUT"/assets/drop_landing.wfm* assets/exercise-figure/
bun test lib/__tests__/exerciseFigureTeaching.test.ts lib/__tests__/exerciseFigureClips.test.ts
```

The teaching tests sample the bundled motions, including the two-second hold after
stepping off the 30 cm box. The clip tests list intended aliases and check the motion
the athlete sees for each seeded exercise.

### Trap Bar Deadlift

The body is the recorded floor deadlift, `conventional_deadlift.wfm`, frame for frame. Only the arms
and the bar are placed by `build-trap-bar.ts`: closed fists from the recorded suitcase deadlift, palms
in, on the two side handles of one rigid hexagonal bar. Run it again after `conventional_deadlift`
changes. The bar's sizes are `TRAPBAR_HEX` in `rig/constants.ts`; the Trap Bar Carry uses the same bar.
The camera looks down 24° because a level view draws the hexagon as one straight bar.

```sh
bun scripts/exercise-figure/build-trap-bar.ts
bun test lib/__tests__/exerciseFigureTrapBar.test.ts
```

### Rower, Ski Erg and Air Bike

All three are scripted, not recorded: `build-machines.py` solves the motion from the technique
checklist in `machine-demos-spec.md`, and the moving parts follow the body.

The rower uses a
`rower_handle` (prop 9), a `rower_seat` (prop 10) and a `rower` (environment 12). The machine
dimensions are seat height, how far forward and how high the ball of the foot sits, and its distance
from the center line, in metres. The front end of the chain moves with the handle and the other
stays on the tower.

The ski erg uses a `ski_handle` (prop 11) in each hand and a `ski_erg` (environment 13). The machine
dimensions are pulley height, how far forward and how far from the center line each pulley sits, and
the platform's height, in metres. Each cord runs from its handle to its own pulley.

The air bike uses an `air_bike_arm` (prop 12) for each arm and an `air_bike` (environment 14). The
machine dimensions are seat height, axle height, crank length and how far each pedal sits from the
center line, in metres. The cranks and pedals aren't in the motion file. They are bone 58, and
`chalk/crank.ts` turns them to match the two shoes on every frame.

`lib/__tests__/exerciseFigureMachines.test.ts` checks the technique, grips and
clearances on the shipped file, for both athletes. `manifest-machines.json` records its sources.

```sh
python3 scripts/exercise-figure/build-machines.py --out "$OUT"
cp "$OUT"/assets/{rower,ski_erg,air_bike}.wfm* assets/exercise-figure/
bun run test -- exerciseFigureMachines
```

### Sled and tank

`generate-gaps.py` scripts the four. The pushes hold the two poles of a `sled` (environment 15) on
runners, or a `tank` (environment 16) on wheels. The pulls turn it round and hold the two handles of a
strap clipped to its front. The dimensions are how far each strap handle is from the center line, its
height, how far in front of the sled's middle it is, and the top of the poles, in metres. The first
three are 0 for a push. `lib/__tests__/exerciseFigureSled.test.ts` checks the stride, the grips, the
ankles and the clearances.

### Cable, band and free-weight exercises

`build-cables.ts` places the gear, and the limbs that hold it, in sixteen clips: the three woodchops,
the face pull, the band row, the two cable rows, the straight-arm pulldown, the weighted and assisted
pull-ups, both Nordic curls, the band bird dog, the shoulder pass-through, the Kroc row and the overhead
plate carry. It reads the
bodies from `cable-sources/`, or from a clip that ships unchanged, so running it again always gives the
shipped files.

- `standing_chop` is the pack's `AS_Dumbbell_039_Woodchopper.FBX`, extracted with
  `batch-encode.mjs`. The high-to-low chops play it backwards.
- The other `adapt_*` clips are the ones `adapt-fbx.py` made, as they were before they had gear.
- Both pull-ups are the `pull_up` recording. The weighted one hangs 10 cm higher and closes the legs a
  degree or two on the dumbbell's handle. The assisted one holds the left leg in one pose, knee bent in
  the band: that leg is placed, not recorded. The clip that was there before stood on the floor.
- Both Nordic curls are the same recording, untouched. A padded bar (`ANKLE_BAR`) lies across the
  ankles: on its own feet in the plain one, and on the rack that holds the band in the other.
- The band bird dog is the half of its recording where the left leg goes out, because the band stays
  under the left hand. That half turned round at speed, so `rest` slows it into its first pose and holds
  it there for 8 frames. Only the timing changes.
- The Kroc row is the recorded row with a dumbbell in the fist. The recording held something shorter, so
  the hand passes 8.5 cm further out, clear of the knee.
- The overhead plate carry is a recorded walk with a ball overhead. The hands and arms are placed: palms
  on the rim, thumbs behind.
- `woodchop` is a kettlebell chop. No exercise shows it now, but First Run's finishes do.

The gear is a `rope` (prop 13), `d_handle` (14), `row_handle` (15), `pull_bar` (16) or `band` (17) on a
`cable_station` (environment 17) or a `band_post` (environment 18). The station's dimensions are the
pulley's height, the seat's top (0 for no seat) and how far the seat is from the pulley, in metres. The
post's is the height of the band. A rope or band with one prop has both fists stacked on it. With two,
each hand has an end. A `taut_band` (18) is a loop band held between two fists, the rest of the loop
hanging from each: its matrix is level. A `knee_band` (19) and a `chest_band` (20) hang from a
`highbar`: the prop's matrix is the loop's place on the athlete, and the two sides run from there to
the bar however they move. A `foot_band` (21) is one band on both props: the loop round the shoe, and
the end under the hand. A `weight_plate` (22) is one loose plate. An `ankle_bar` (environment 19) stands
on the floor: its dimensions are half the width of the beam at the back and how far the pad is in front
of it. No band shows how strong it is. The ring where the ends of a rope or band meet
isn't in the motion file: it is bone 58, and `chalk/crank.ts` works it out from the hands on every
frame, as it does for the air bike's cranks.

Three more are whole recordings from the pack, in `clips.manifest.json`: the push press is the press at
the end of `AS_Barbell_013_Hang_Clean_and_Press`, toes to bar is `AS_PullUpBar_029_Full_Leg_Raises`, and
the hanging leg raise is `AS_PullUpBar_016_Half_Leg_Raises`.

```sh
bun scripts/exercise-figure/build-cables.ts
bun test ./lib/__tests__/exerciseFigureCables.test.ts
```

## Reference tests

`bun run test -- exerciseFigureRig exerciseFigureMotion` checks the older rig to 1e-5, joints to
1 mm and motion files to 3 KB.

## Not done yet

- Frame time on a physical iPhone. The gate: both Chalk-Cel passes within 4.0 ms of GPU time on the
  200 pt Execute stage, a 16.7 ms median frame interval with under 1% dropped (8.5 ms and 2% at
  120 Hz). The developer viewer reports per-pass timestamps on supported hardware, along
  with median frame time and dropped frames. Workout screens have no timing controls or readouts.
- Have a coach review the muscle assignments and check rear views before release.
- Repair the original box jump motion and verify foot contact before restoring it in place of the warm-up recording.
- A still frame for lists. One live canvas per list row is too many. (Reduce Motion holds one frame of the live figure.)
- Android: the config plugin raises `minSdkVersion` to 26. It draws on an emulator; frame time on a phone is not measured.
