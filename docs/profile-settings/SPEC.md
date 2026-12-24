# Profile, App settings and feedback

Status: approved by Azhar on 2026-12-23. Includes "What's new" (#265).

Screens to tap through: https://claude.ai/artifact/5DP6wFxazHQWc5Mupi8BZU

## The idea

Profile is only about the athlete: who they are, their maxes, and the choices that shape their training. Everything about the app or the account is in App settings. A flag lets an athlete send feedback from the screen they're on.

Any new row has to pass that test before it goes on Profile.

## Profile

From top to bottom:

1. Name, which opens the name sheet. Under it, skill level and sport.
2. The three maxes, or "Add your maxes".
3. **Training info:** Category, Position, Training days, Training equipment, Experience, Gender.
4. **App settings**, one row with no heading.

- Training equipment opens the same sheet it opens today.
- Category still explains itself when tapped, with "More in Training Science". If Experience can't be edited yet, it does the same.
- Position is built by #499. Until then the row isn't there.
- Removed: the phase and week line, Last assessment, Learn, Feedback & support, Email, Replay app tour and Sign out.

## App settings

| Group | Rows, in order |
|---|---|
| Display | Appearance, Figure skin tone |
| Data & privacy | Share usage analytics, MCP |
| Help & feedback | Send feedback, What's new, Training Science, Help & Support, Replay app tour |
| Legal | Privacy Policy, Terms of Service, Health & Fitness Disclaimer |
| Account | Email, Delete account |

Sign out is a text action under the last group.

- Share usage analytics keeps its one line, "App activity and workout stats." It tells people what they agree to share, so it stays.
- The screen replay switch, when it is available, stays under Share usage analytics.
- MCP opens in place and works as it does today. Only the row's name changes. The switch inside is still "Assistant access", because the privacy policy uses that name.
- Delete account keeps its explanation and its confirm step.
- Back from Training Science returns to the screen that opened it, either App settings or Profile.

## Send feedback

One sheet, titled "Send feedback", with three choices at the top: **Bug** (bug icon), **Idea** (light bulb), **Rating** (star). It opens on Bug. Switching keeps what was typed. Closing the sheet clears it, as today.

| Choice | What's in it |
|---|---|
| Bug | Short summary, What happened?, How much did it get in the way?, one small line, Send bug report |
| Idea | Area, Idea title, How would this help your training?, Send idea |
| Rating | Five stars, a note box with only its placeholder, Send rating |

**The small line on Bug** names what is sent, then says what to leave out:

- From the workout page: "Sent with your account, app version and Lower Body A. Leave out health and personal details."
- During an exercise: the workout, the exercise and the set are named.
- Anywhere else: "Sent with your account, app version and the screen you're on. Leave out health and personal details."

**Removed from the sheets:** the "Included with your report" block, the line under the title, the hint under Blocking, Annoying and Minor, "Shared privately with the AsraFit team…", and the question above the rating note.

**The "About Today · Change" picker is removed too.** It asks which screen a report from Profile is about. The flag now sends the screen by itself, and a report from App settings can say it in words.

**Two cases open a shorter sheet:**

- Signed out, only a bug report can be sent, as today. The sheet shows the bug form without the three choices, and its line also says to leave out sign-in codes.
- The rating request that appears by itself after the second workout shows only the rating. It uses the same shorter copy.

## Where the flag is

| Screen | Place |
|---|---|
| Workout page, active exercise, finished workout | Where the bug icon is now |
| Warm-up | Far right of the top row, after Skip |
| Program | Far right of the Week line |
| History, with workouts or empty | Far right of the title line, or top right when it's empty |

- Not on Today or Profile, in sheets, or on loading screens.
- It is quiet: same size and muted color as today's bug icon, with a 44-point touch area. Screen readers hear "Send feedback".
- Error screens show "Report a bug" as plain text, as approved in #495. It opens this sheet on Bug. Any bug icon left on another screen, such as Page not found, becomes the same text.

## What's new (#265)

A screen opened from App settings: Back, the title, then changes grouped by date, newest first. Each has a title and one line.

- The list is part of the app's code, so it works offline and never names something the athlete doesn't have.
- Dates only, no version numbers.
- An entry is written by whoever ships the change, in the same pull request, and only when an athlete would notice it. The pull request guide says so.
- It starts with changes that shipped in December 2026. Azhar approves the wording in the pull request.

**The dot** is on the What's new row and nowhere else. It shows when the newest entry is one this device hasn't opened, and clears when the list opens. A new athlete starts with no dot. So does everyone on the update that adds this screen. If the device can't save it, the dot may come back; nothing else breaks. Screen readers hear "What's new, new changes".

## App tour

Still four stops. The last one outlines the App settings row on Profile and says "Find Training Science and send feedback here."

Replay app tour now starts from App settings, so the tour has to be able to start from a screen that isn't a tab. The row is off when a tour can't run, as today.

## Wording outside these screens

- What an assistant is told when access is off: "open Profile, then App settings, then MCP, and turn on Assistant access."
- Privacy policy: "Profile → App settings → Privacy" becomes "Data & privacy" at its next revision, not in this work. Each revision is dated and athletes agreed to it, so it isn't edited in place, and a new one would ask them to agree again over a label.
- `docs/BUG_REPORT_ATTACHMENTS.md`: "bug icon" becomes "flag".
- #265: "Profile" becomes "App settings".

## Building it

Three pull requests, one after the other. Each waits for Azhar's yes to merge, because a merge reaches testers within minutes.

| | What | Done when |
|---|---|---|
| 1 | The Send feedback sheet and the flag | Bug, Idea and Rating can each be sent from the flag, and a report from an exercise carries the workout, exercise and set. Profile's three rows open the new sheet until step 2 removes them. |
| 2 | Profile, App settings, the tour and the wording | Both screens match the lists above. An athlete can sign out, delete the account and replay the tour from App settings. |
| 3 | What's new | The list opens offline, and the dot shows, clears and stays cleared after a restart. |

**Base:** the three steps are stacked pull requests on top of #448 (new intake), #491 (loader) and #495 (error screens), so none of them waits for those to merge.

**Backend:** no data changes. Steps 2 and 3 each change a little backend text (the assistant message, and a name for the new screen in bug reports). Each needs a production deploy, which waits for Azhar's yes. Step 3's deploy goes out before the app change.

**Every pull request has:** unit tests, updated journeys and feature-map entries, `bun run test:ci`, typecheck, lint and format passing, a design review of the rendered screens on both boards and at large text, an independent review, and a recording to watch on a phone. Android runs on CI, because simulators have crashed the Mac.

**Journeys that change:** profile, app-settings, settings-legal, settings-telemetry, feedback, app-tour, sign-in, workout-log-finish, and the native feedback and sign-in flows. What's new gets a new one.

**One small fix in step 2:** on the web, the lift names under the maxes don't line up with the numbers.

## Not part of this

- The position picker and new categories (#499), the intake (#448), and screenshots in bug reports (#268).
- Any new way into feedback or What's new beyond the ones listed here.
