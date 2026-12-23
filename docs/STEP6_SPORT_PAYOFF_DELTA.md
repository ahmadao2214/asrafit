# Step 6 sport payoffs: what ships, what is left

The First Run finish (Step 6) plays one athlete through Build, Train and Sharpen. In Sharpen, a sport with its own move performs it. Every other sport plays its training category's chain. Tracked in [#498](https://github.com/ahmadao2214/asrafit/issues/498).

**28 sports: 13 have their own move, 15 do not yet.** Basketball shipped in #448. Wave 1 adds the other twelve. Both Track events play the same finish, so #498's count of 16 for Wave 2 becomes 15.

## Wave 1: ships its own move

| Sport | Move | Motion file | Gear and place | Line in Sharpen |
| --- | --- | --- | --- | --- |
| Basketball (#448) | Dunk | `basketball_dunk` | Ball, hoop | Take it to the rim. |
| Soccer | Upper 90 | `soccer_strike` | Ball, goal | Put it upper 90. |
| Volleyball | Approach spike | `volleyball_spike` | Ball, net | Rise above the net. |
| Pickleball | Third-shot drop | `pickleball_drop` | Paddle, ball, net | Drop it in the kitchen. |
| Football | Touchdown catch | `gridiron_catch` | Ball, goal line, pylons | Go up and get it. |
| Weightlifting | Clean & split jerk | `clean_and_jerk` | Loaded bar | Lock it overhead. |
| General Fitness | Explosive box jump | `box_jump` (existing demo) | Box | Explode onto the box. |
| Track (Sprints/Jumps) | Final straight finish | `track_finish` | Lanes, finish gantry | Finish through the line. |
| Track (Distance) | Final straight finish | `track_finish` | Lanes, finish gantry | Finish through the line. |
| Tennis | Forehand winner | `tennis_forehand` | Racquet, ball, net | Rip the winner. |
| Baseball | Home run swing | `baseball_swing` | Bat, ball, plate | Send it over the fence. |
| Softball | Home run swing | `softball_swing` | Bat, ball, plate | Send it over the fence. |
| Badminton | Jump smash | `badminton_smash` | Racquet, shuttle, net | Smash it down. |

## Wave 2: still on the category chain

The planned first move is the first one #498 lists for each sport. The line in Sharpen names the sport's first event, or says "Bring it to game speed." when the plan can't end in time.

| Sport | Plays today | Planned first move | New gear needed |
| --- | --- | --- | --- |
| Field Hockey | Endurance | Reverse-stick shot | Stick, ball |
| Lacrosse | Endurance | Cradle and overhand shot | Stick, ball |
| Rugby | Endurance | Diving try | Ball |
| Ultimate Frisbee | Endurance | Layout catch | Disc |
| Cross Country | Endurance | Trail stride | None |
| Gymnastics | Power | Tuck flip | None |
| Cheerleading | Power | Standing tuck | None |
| Diving | Power | Hurdle takeoff | Board |
| Racquetball | Rotation | Pinch kill shot | Racquet, ball |
| Golf | Rotation | Driver swing | Club, ball |
| Cricket | Rotation | Cover drive | Bat, ball |
| Wrestling | Strength | Sprawl | None |
| Ice Hockey | Strength | Slapshot | Stick, puck |
| Swimming | Strength | Freestyle stroke | To decide: there is no water |
| Martial Arts | Strength | Roundhouse kick | Heavy bag |

## Known limits in Wave 1

- **Posed here, not taken from the website reels:** Football (its reel ends face down in a dive) and Weightlifting (its reel has no clean).
- **General Fitness has no new motion.** It plays the box jump the Power chain already had, under its own line.
- **Courts are shorter than real ones** so the net fits beside the athlete on a phone.
- **Fast phase taps:** taps less than a second apart can pass three saturated-red flashes a second, in Basketball and the category chains too. The opening, each phase alone and taps a second apart stay within three.

## Adding a sport

1. Add the reel to `scripts/exercise-figure/build-sport-payoffs.py` and run it with `PAYOFF_SOURCE` set. It writes `assets/exercise-figure/<clip>.wfm` and `.wfm.ts`.
2. Add a lazy getter to `PAYOFF_MOTION_BASE64` in `assets/exercise-figure/index.ts`. Never import the file at the top: each is 7 to 19 KB and only one sport's should load.
3. Add its gear to `chalk/apparatus.ts`, its paint to `gearPaint` in `chalk/shader.ts`, and its chain to `chalk/payoffSequence.ts`.
4. Add its line to `SHARPEN_LINES` in `lib/firstRunPayoff.ts`, and its row to `CASES` in `lib/__tests__/payoffSequence.test.ts`. That test holds every chain to three flashes a second, on both boards and all five skin tones.
