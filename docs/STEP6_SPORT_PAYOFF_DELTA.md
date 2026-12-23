# Step 6 sport payoffs: what ships, what is left

The First Run finish (Step 6) plays one athlete through Build, Train and Sharpen. In Sharpen, a sport with its own move performs it. Every other sport plays its training category's chain. Tracked in [#498](https://github.com/ahmadao2214/asrafit/issues/498).

**28 sports: 22 have their own move, 6 do not yet.** Basketball shipped in #448. Wave 1 adds the other twelve. Each Track event has its own finish. The approved plan and its pass marks are in [`signature-moves/SPEC.md`](signature-moves/SPEC.md).

## Wave 1: ships its own move

| Sport | Move | Motion file | Gear and place | Line in Sharpen |
| --- | --- | --- | --- | --- |
| Basketball (#448) | Dunk | `basketball_dunk` | Ball, hoop | Take it to the rim. |
| Soccer | Upper 90 | `soccer_strike` | Ball, goal | Put it in the upper 90. |
| Volleyball | Approach spike | `volleyball_spike` | Ball, net | Rise above the net. |
| Pickleball | Third-shot drop | `pickleball_drop` | Paddle, ball, net | Drop it in the kitchen. |
| Football | Touchdown catch | `gridiron_catch` | Ball, end zone corner, one pylon | Haul in the touchdown. |
| Weightlifting | Clean & split jerk | `clean_and_jerk` | Loaded bar | Lock it overhead. |
| General Fitness | Explosive box jump | `box_jump` (existing demo) | Box | Explode onto the box. |
| Track (Sprints/Jumps) | Block start | `block_start` | Starting blocks, lane | Explode out of the blocks. |
| Track (Distance) | Final straight finish | `track_finish` | Lane, checkered finish line | Finish through the line. |
| Tennis | Forehand winner | `tennis_forehand` | Racquet, ball, net | Hit the winner. |
| Baseball | Home run swing | `baseball_swing` | Bat, ball, plate | Send it over the fence. |
| Softball | Home run swing | `softball_swing` | Bat, ball, plate | Send it over the fence. |
| Badminton | Jump smash | `badminton_smash` | Racquet, shuttle, net | Smash it down. |

## Wave 2, sports where the body does the move: ships its own move

All posed in the build script, from the reels' ideas and footage of the skill.

| Sport | Move | Motion file | Gear and place | Line in Sharpen |
| --- | --- | --- | --- | --- |
| Cross Country | Uphill drive | `trail_climb` | A climbing dirt trail | Drive up the hill. |
| Martial Arts | Roundhouse kick: the standing foot pivots, the hip turns over, and the shin sweeps level across the picture | `roundhouse` | Training mat | Turn your hip over. |
| Wrestling | Double-leg shot: a staggered stance with the arms open, chest low, both arms close round the legs, and up off the back foot | `double_leg` | Mat with its ring | Shoot, then drive up. |
| Gymnastics | Back tuck, landed | `back_tuck` | Tumbling mat | Swing, jump and tuck. |
| Cheerleading | Toe-touch jump, landed | `toe_touch` | Pom-poms | Jump and hit your toe touch. |
| Diving | Forward dive in pike: off both feet, hands to the toes at the top, and in hands first. Leaves under the water. | `platform_dive` | A low platform with an ember lip, water, and a splash | Jump high, then fold. |
| Swimming | Track start: hands on the block's edge, both legs drive, flat over the water, and in through one hole. Leaves under the water. | `block_dive` | A starting block, the pool's edge, water, a lane rope, and a splash | Push long off the block. |
| Rugby | Diving try in the corner: the ball in two hands all the way, down on the chest, and the ball grounded over the line. Fades out as the slide slows. | `try_dive` | A white and navy ball, the try line, the touchline and the corner flag, far enough back that the slide stays clear of the post | Dive and ground it. |
| Ultimate Frisbee | Layout catch: the disc flies in from behind, over the near shoulder, and sinks ahead. The runner dives flat out and takes the rim just off the grass. Fades out as the slide slows. | `layout_grab` | A white disc with one ring and a mark that shows its spin, the end zone's line, the sideline and a cone | Lay out and grab it. |

## Wave 2, sports with a stick, bat, club or racquet: still on the category chain

The planned first move is the first one #498 lists for each sport. The line in Sharpen names the sport's first event, or says "Bring it to game speed." when the plan can't end in time.

| Sport | Plays today | Planned first move | New gear needed |
| --- | --- | --- | --- |
| Field Hockey | Endurance | Reverse-stick shot | Stick, ball |
| Lacrosse | Endurance | Cradle and overhand shot | Stick, ball |
| Racquetball | Rotation | Pinch kill shot | Racquet, ball |
| Golf | Rotation | Driver swing | Club, ball |
| Cricket | Rotation | Cover drive | Bat, ball |
| Ice Hockey | Strength | Slapshot | Stick, puck |

## Known limits in Wave 1

- **Posed here, not taken from the website reels:** Football (its reel ends face down in a dive), Weightlifting (its reel has no clean) and Track (Sprints/Jumps), which has no reel of a block start. The two runs use the strides of the app's own `sprint` motion; the catch, the set position and the drive out of the blocks are posed.
- **Football and both Track finishes run out of the picture.** The athlete never stops to pose. The board is empty for up to 0.4 s, depending on the sport and the screen's shape, then the base motion fades in at the landing.
- **Diving and Swimming go under the water.** It is a solid block, so whoever goes in is gone. The swimmer and the diver wear the figure's own kit and shoes.
- **Rugby and Ultimate Frisbee fade out lying down,** while they still slide. They are in the picture to the end.
- **A tap in the middle of a flip or a dive fades the athlete out in the air** and starts the next motion afresh (`UPENDED` in `payoffSequence.ts`). Blending someone upside down into someone standing throws the head a metre in one frame. `payoffSequenceTaps.test.ts` sweeps taps over every body move.
- **General Fitness has no new motion.** It plays the box jump the Power chain already had, under its own line. The Power chain's box now starts ahead of the toes and is 43 cm deep. The demo's box is 82 cm deep, and the athlete stood inside it.
- **Courts are shorter than real ones** so the net fits beside the athlete on a phone.
- **The shuttle is drawn 1.4 times its real size.** At true size it is a few pixels wide on a phone.
- **Incoming balls are ours, not the reels'.** The Tennis and Pickleball reels send the ball through the net. `returned()` in the build script drops it over the tape with one bounce.
- **Fast phase taps:** taps less than a second apart can pass three saturated-red flashes a second, in Basketball and the category chains too. The opening, each phase alone and taps a second apart stay within three.

## Adding a sport

1. Add the reel to `scripts/exercise-figure/build-sport-payoffs.py` and run it with `PAYOFF_SOURCE` set. It writes `assets/exercise-figure/<clip>.wfm` and `.wfm.ts`.
2. Add a lazy getter to `PAYOFF_MOTION_BASE64` in `assets/exercise-figure/index.ts`. Never import the file at the top: each is 7 to 19 KB and only one sport's should load.
3. Keep what stands around the athlete low, or to one side: a gantry reads as a hurdle and two pylons read as goalposts. Add its gear to `chalk/apparatus.ts`, its paint to `gearPaint` in `chalk/shader.ts`, and its chain to `chalk/payoffSequence.ts`.
4. Add its line to `SHARPEN_LINES` in `lib/firstRunPayoff.ts`, and its row to `CASES` in `lib/__tests__/support/payoff.ts`. `payoffSequenceGlow.test.ts` holds every chain to three flashes a second, on both boards and all five skin tones.
5. Name its opener in `CHAINS`: the two opening moves and the stance at the end belong to the training category. A move that ends in a run sets `leaves`: its camera stops, the athlete runs on, and the sport goes in `LEAVERS` in `lib/__tests__/support/payoff.ts`.
6. Run `bun scripts/exercise-figure/payoff-check.ts <sport>`. It measures foot slide, on the slope too, contact, grip and size on what the player draws. Every sport has to pass. Basketball is printed as a `NOTE`: it shipped before the marks and slides 2.1 cm. `payoffSequenceMarks.test.ts` runs the same measurements in CI.
