# Step 6 sport payoffs: what ships, what is left

The First Run finish (Step 6) plays one athlete through Build, Train and Sharpen. In Sharpen, every sport but Racquetball performs a move of its own. Racquetball, and any sport we add later, plays its training category's chain. Tracked in [#498](https://github.com/ahmadao2214/asrafit/issues/498).

**27 of the 28 sports have their own move.** Basketball shipped in #448. Wave 1 added twelve, and Wave 2 fourteen. Each Track event has its own finish. The approved plan and its pass marks are in [`signature-moves/SPEC.md`](signature-moves/SPEC.md).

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

## Wave 2, sports with a stick, bat, club or racquet: ships its own move

| Sport | Move | Motion file | Gear and place | Line in Sharpen |
| --- | --- | --- | --- | --- |
| Golf | Driver off the tee | `golf_drive` | Driver, ball, tee | Split the fairway. |
| Cricket | Cover drive | `cricket_drive` | Bat, ball, wicket, crease | Drive it through the covers. |
| Field Hockey | Hit on goal | `field_hockey_hit` | Short hooked stick, ball, half-size goal with boards | Rattle the backboard. |
| Ice Hockey | Slap shot | `slap_shot` | Skates, long stick, puck, red net on its goal line, boards | Rip the slap shot. |
| Lacrosse | Overhand shot | `lacrosse_shot` | Lacrosse stick, ball, goal and crease | Fire it top corner. |

- **Golf is a recorded swing** from the website reel. The recorded golfer is slimmer than our athletes, whose right arm sank into the chest. So the shoulders sit lower, and at address and through the ball the club is held 4.5 cm further out and 6 cm lower. The timing and the turn are the recording's. The others are posed here. No reel shows a cover drive, and the stick sports' reels are hand-keyed for another camera.
- **The lacrosse ball rides in the pocket.** While it does, the player puts it where the stick is, so the two grow, shrink and blend as one. The shot is the frame it leaves.
- **Skates are part of the ice.** Their vertices belong to the venue, so they fade in and out with it, and are weighted to the feet, so they go where the shoes go. The clip glides 5.5 cm up, on the blades, and stops just after the shot. As the athlete comes back to the base they sink those 5.5 cm, and the blades close up under the shoes while the rink fades.
- **Every stick is put away in the finish.** The base raises the hands to the chin, which would hold a stick across the face, so it shrinks into the hand while the body still holds the finish, and the arms come up after that (`PUT_AWAY` in the player, `arms` in the builder). The ball or puck stays where it was shot. After a tap these sticks also go sooner than other gear, before the arms can pull them through the body.
- **The ice comes in before the feet are down.** Other places appear once the camera has nearly arrived. The skates have to be there when the opening jump lands, and sooner still after a tap on Sharpen.
- **`strokes()` poses a two-handed stroke** from a few keys: hips, feet, where the grip is and where the stick points. `take_hold()` then fits both hands to one rigid grip, so neither can slide.

### Arms

The owner sent back four of these for their arms. The front elbow stood up beside the shoulder with the forearm folded under it, which reads as a short, broken arm on a phone.

- **Room comes from the hands, not the elbow.** Lower the top hand or move it out until the elbow opens, then aim the elbow (`pole_l`). Ice Hockey holds a flatter stick with the hands closer together, so the top hand is at the waist. Cricket opens the chest and sends the hands further through the ball.
- **The check watches both arms** in the opening, from the moment the stance is reached to the landing. The middle of the elbow and forearm may not go inside the chest. An elbow at or above the shoulder may not stay folded under 80 degrees, with the hand below it, for more than 0.1 s.
- **It needs the time, not only the angle.** Volleyball's approved spike passes through 59 degrees for 0.07 s as the arm whips over. The first Ice Hockey shot held its fold for 0.13 to 0.15 s and Cricket for 0.25 s.
- **It does not measure the wrist.** An arm with no room can pass on its elbow and still look broken: Cricket's front wrist was bent 128 degrees, and a real one stops near 80. Keep the front wrist of a two-handed grip under about 65, and let the arms push through before the stick comes up.
- **It misses an elbow just under the shoulder**, as Field Hockey's first hit had. Look at large frames too.

### Leading in with high knees

Field Hockey and Lacrosse open with a lunge and high knees (`opener: 'field'`). The jump squat they had before made the athlete land knock-kneed and slide into the stance.

- The lunge's back leg drives straight up into the first knee. The third knee steps back into the sport's stance while the left foot stays down and turns on its ball (`pivot`). The sport's own motion has to start with its **left foot down in front**: the opening moves are placed by that foot.
- The legs and trunk are the app's `high_knees`. The demo holds both arms straight out, which looks like sleepwalking here, so the arms come from `a_skip`, matched to the knees (`arms` in `DIRECTIONS`). The demo itself is unchanged.
- The glow pulses once a knee, 1.8 times a second.
- **Cross Country and Rugby run out of it** (`opener: 'run'`). The knees keep their own beat, and the first stride pushes off the planted left foot, which holds its place until it lifts. The sport's own motion has to have its left foot down as the run takes over.

## Wave 2, sports where the body does the move: ships its own move

All posed in the build script, from the reels' ideas and footage of the skill.

| Sport | Move | Motion file | Gear and place | Line in Sharpen |
| --- | --- | --- | --- | --- |
| Cross Country | Finishing stride over a grass course. Runs out of the picture. | `course_run` | Flat grass with a few tufts, two flags on stakes, and a far tree line | Kick past the last flag. |
| Martial Arts | Roundhouse kick: the standing foot pivots, the hip turns over, and the shin sweeps level across the picture and breaks a board | `roundhouse` | Training mat, and a board in a slim floor stand that snaps in two | Break the board. |
| Wrestling | Double-leg shot: a staggered stance with the arms open, chest low, both arms close round the dummy's thighs, and the drive takes it off its feet and onto its back | `double_leg` | Mat with its ring, and a standing grappling dummy | Shoot, then drive up. |
| Gymnastics | Back tuck, landed | `back_tuck` | Tumbling mat | Swing, jump and tuck. |
| Cheerleading | Toe-touch jump, landed | `toe_touch` | Pom-poms | Jump and hit your toe touch. |
| Diving | Forward dive in pike: off both feet, hands to the toes at the top, and in hands first. Leaves under the water. | `platform_dive` | A low platform with an ember lip, water, and a splash with ripple rings | Jump high, then fold. |
| Swimming | Track start: hands on the block's edge, both legs drive, flat over the water, and in through one hole. Leaves under the water. | `block_dive` | A starting block, the pool's edge, water, a lane rope, and a smaller splash | Push long off the block. |
| Rugby | Diving try in the corner: the ball in two hands all the way, down on the chest, and the ball grounded over the line. Fades out as the slide slows. | `try_dive` | A white and navy ball, the try line, the touchline and the corner flag, far enough back that the slide stays clear of the post | Dive and ground it. |
| Ultimate Frisbee | Layout catch: the disc flies in from behind, over the near shoulder, and sinks ahead. The runner dives flat out and takes the rim just off the grass. Fades out as the slide slows. | `layout_grab` | A white disc with one ring and a mark that shows its spin, the end zone's line, the sideline and a cone | Lay out and grab it. |

- **Some places move.** `MOVING` in `payoffSequence.ts` gives a place up to two moving parts: the board's halves, the splash and its rings, and the dummy. Their vertices fade with the place. The motion file carries the dummy, so the arms and what they hold can't part.
- **The dummy is tipped by the shoulder and let go in the air.** It falls under gravity and lies still. Its arms stick out so that the athlete's head fits beside its ribs.
- **The board is met by the foot, not timed by eye.** `payoff-check.ts` measures the gap between the leg and the board when it breaks.
- **One long line in the dives.** `streamlined()` tucks the pelvis and brings the ribs down. On the way out of the pike the arms open wide (`wide`), or they would pass through the chest.

## Racquetball: built and held back

The kill shot passed the measurements but failed the naming test twice: 2 of 3 reviewers named the sport each time, and the third said tennis, then squash. A miss after two tries keeps today's ending ([`signature-moves/SPEC.md`](signature-moves/SPEC.md)), so Racquetball plays the Rotation chain. The line in Sharpen names its first event, or says "Bring it to game speed." when the plan can't end in time. The commit "Hold the racquetball kill back" takes the move out in one piece. Reverting it brings the move back, but later sports changed the same files, so the revert has conflicts to resolve.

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
5. Name its opener in `CHAINS`: the two opening moves and the stance at the end belong to the training category. A sport played on the feet uses `opener: 'field'` instead of a jump (see "Leading in with high knees") and goes in `FIELD` in `lib/__tests__/support/payoff.ts`. One that starts at a run uses `opener: 'run'` and goes in `RUNS`. A move that ends in a run sets `leaves`: its camera stops, the athlete runs on, and the sport goes in `LEAVERS` in `lib/__tests__/support/payoff.ts`.
6. Run `bun scripts/exercise-figure/payoff-check.ts <sport>`. It measures foot slide, contact, grip, arms and size on what the player draws. Size is the motion file plus the code and constants that only this sport's gear and place use. Every sport has to pass. Basketball is printed as a `NOTE`: it shipped before the marks and slides 2.1 cm. `payoffSequenceMarks.test.ts` runs the same measurements in CI.
