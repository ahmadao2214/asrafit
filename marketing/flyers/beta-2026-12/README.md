# AsraFit beta flyer · December 2026

Drafts for [#371](https://github.com/ahmadao2214/asrafit/issues/371). Choose the copy and offer before printing or posting. Both versions use **Sign up for beta.** and **Strength training for your sport.**

| Format | With the free offer | Without the offer |
| --- | --- | --- |
| US Letter, one page | [Print PDF](flyer.pdf) | [Print PDF](flyer-no-free.pdf) |
| 2040 × 2640 preview | [Flyer](flyer.png) | [Flyer](flyer-no-free.png) |
| 1080 × 1080 for Reddit or Discord | [Social square](social-square.png) | [Social square](social-square-no-free.png) |

Print at **actual size** on 8.5 × 11 in paper. The QR is 1.7 in wide including a four-module quiet zone. Scan a printed copy with a phone and check that **Get beta access** opens the signup form before distributing copies.

All QR codes lead to [asrafit.app/?ref=gym-flyer](https://asrafit.app/?ref=gym-flyer). Social scans count under the same referral. Include a tappable [Reddit](https://asrafit.app/?ref=reddit) or [Discord](https://asrafit.app/?ref=discord) link in the post so people reading on their phones can sign up directly and link visits count separately.

## Copy choices

The exports use **body 3** and **age 1**. The third introduction explains why the squat and spike appear together. The first age line welcomes adults in plain language. The social square skips the introduction.

| Print introduction | Copy |
| --- | --- |
| 1 · Season | Got a season opener? Add the date and pick your training days. AsraFit puts your workouts on the calendar. |
| 2 · Workout | Tap an exercise for a form demo and coaching cues. Log your sets and look back at what you lifted last time. |
| 3 · Sport | Start with basic lifts and work toward the moves you use in your sport, like the jump behind a volleyball spike. |

| Age line | Copy |
| --- | --- |
| 1 · Welcome | Ages 14 and up. Adults welcome. |
| 2 · Groups | Ages 14+, adults too. **14–17** · **18–35** · **36+** |
| 3 · Adults first | Adults and teens 14+ |

All three add “Under 18? Get permission from a parent or guardian.” The app’s month and year check allows signup starting the month after the athlete’s 14th birthday.

The offer reads **Free for up to six weeks. No card required.** The [pilot terms, section 6](https://asrafit.app/terms/2026-12-18#pricing) give testers two weeks free and the choice to continue for four more. The [landing page](https://asrafit.app/) describes the same choice under “What happens after two weeks?” The alternate footer reads **Get beta access.**

## Sources and rendering

The landing page FAQ covers the calendar, season date, progression, training history, 28 training options including General Fitness, equipment settings and platforms. The pilot guide’s “Log your sets” section describes form demos and coaching cues. The [privacy policy](https://asrafit.app/privacy/2026-12-18#eligibility) lists the three age groups.

The Volleyball sequence uses the landing page’s light-theme exercise clips. Frames are zero-based. Goblet squat uses frame 0, jump squat 84 and box jump 56. The final panel shows ball contact in frame 96 of [the spike clip](../../../landing/assets/exercises/eac5236c182dd662.mp4), cropped to 710 × 526 at (150, 14). The transparent cutouts are scaled to 2×. The video loops back to a standing pose.

Open `flyer.html?body=2&age=3&free=0` or `social.html?age=2` locally to compare choices. Omit `free=0` to include the offer. Edit the options in `copy.js`.

With Google Chrome and the repo’s Playwright dependency installed, run from the repo root.

```sh
bun marketing/flyers/beta-2026-12/build.mjs [proof-dir]
```

This regenerates the QR, PDFs and PNGs. An optional proof directory receives three print introductions and all three age treatments in both formats. The renderer checks fonts, images, age chip bounds and the footer margin.
