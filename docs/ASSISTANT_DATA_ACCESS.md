# Assistant data access

How an outside AI assistant gets to an athlete's training through the MCP connector, for the privacy policy, the App Store reviewer and support (#307, feeding #306). The design decisions are in `docs/adr/0001-chat-hands-stay-inside-the-program.md`.

## Before any connection

The pilot starts with connections closed for everyone. Keep assistant OAuth disabled at Clerk, including dynamic client registration and direct authorization. Hiding discovery alone cannot stop a client that knows the issuer. Azhar confirmed that nobody has connected an assistant, so there are no existing grants to revoke before the pilot. Leave ordinary app sign-in available.

Leave `MCP_ADULT_VERIFIED_ISSUER` unset. Without an exact match to the deployment’s HTTPS `CLERK_JWT_ISSUER_DOMAIN`, discovery returns 404, MCP requests return 503 without an authorization challenge, and App settings offers no new grants. An athlete can still withdraw permission.

This setting records an operator’s verification. It does not configure Clerk. Before setting it on a deployment, prove with disposable accounts that the provider refuses minors and unknown ages **before** it discloses identity or issues a code or token. Include direct authorization, existing clients, refreshed credentials and requests for broader scopes. Verify adult consent and inspect the actual claims returned for `openid`. If Clerk cannot enforce this, leave the connector closed. Repeat for each issuer and clear the setting before changing provider rules.

## Who can use it once enabled

Adults only during the pilot. Azhar decided to keep it off for ages 14–17.

The server counts an athlete as an adult only when all of these hold. Otherwise access is refused:

- They have a program, and the intake it links to is their own.
- The program and that intake both have the age group 18–35 or 36+. A missing age, a retired one (such as "18+"), or one that says adult while the other doesn’t, is refused.
- The last time they accepted the terms, it wasn't as a 14–17 athlete.

This rests on the age group the athlete chose. We don't verify age.

The check runs when the athlete allows access, and again in the same transaction as every read, preview and write, so a saved yes alone is never enough. An athlete who isn't eligible doesn't see the assistant section in App settings. If they still have a saved yes, they see only the switch, to turn it off. Turning off is open to every athlete.

A yes doesn't come back by itself. Accepting the terms as 14–17, a new intake with 14–17, or deleting the program takes it back, so an athlete who counts as an adult later is asked again. Every yes from before this rule stopped counting with disclosure version `2026-12-16.3`. A hand edit of an age in the database doesn't take back a yes: it blocks access only while the records don't say adult.

An adult whose records are missing an age is refused too. Support can tell them why; the assistant can't.

## The flow after provider verification

1. Assistant access is off for everyone, including athletes who connected an assistant before this existed.
2. In Profile → App settings, an adult athlete turns on **Assistant access**. A sheet says what is read, what can change, who receives it and how to stop. **Allow access** saves the yes. **Not now**, or dismissing the sheet, saves nothing. The rest of the app works the same either way.
3. Only then does the app show the connector address and setup steps.
4. The athlete adds the connector in their assistant and signs in through Clerk.
5. Each tool call checks the Clerk token, then the saved permission and the athlete's age records, before it returns or changes anything.
6. A reorder or swap also needs the athlete's yes to that change. The server refuses a commit without `accepted: true` and a current version, but it relies on the assistant to report that yes honestly.

A signed-in assistant without permission can connect and list the tool names. Those responses contain nothing about the athlete. Every tool returns the same error: access is off, and an athlete who is 18 or older can turn it on in App settings. It doesn't say why access is off, so it can't reveal that an athlete is under 18.

## What is shared

| Data | When | Goes to |
|------|------|---------|
| Phase, week, day, unlocked phases, skill level, sport category number | Access is on and the assistant calls `read_program` | The company behind the assistant |
| Workout names, exercise names and order, internal ids, whether a workout is started or finished | Access is on and it reads a day or previews a change | The company behind the assistant |
| Account identifier (requested scope `openid`). Check for additional claims and earlier grants for name, email or profile photo | The athlete signs in to connect | The company behind the assistant, from Clerk |

Not shared by the tools: sets, reps, weights, RPE, 1RM maxes, age group, intake answers, feedback and other athletes' data.

## Turning it off

- Turning off **Assistant access** stops every read, preview and write on the next call, for every assistant, even one whose sign-in is still valid. A change the athlete accepted but the assistant hadn't saved is refused.
- It does not end the assistant's Clerk sign-in, and it can't recall what the assistant already received. Those follow that company's policy.
- Turning access back on lets in any assistant that is still signed in. Permission covers the account, not one assistant. To drop one, the athlete removes the connector in that assistant's settings.

## What we keep

`users.assistantAccess` holds the last answer only: the disclosure version, when it was allowed and, if turned off, when. There is no history, and we don't store which assistant connected or what it asked. The field stays until the account is deleted and goes with the `users` row.

## When the connector changes

If a tool shares or changes something new, update `ASSISTANT_DISCLOSURE` and bump `ASSISTANT_ACCESS_VERSION` in `lib/assistantAccess.ts`. Every earlier yes stops counting until the athlete agrees to the new text. A test fails if the tool list changes without this.

## Still to do outside this repo

1. **Release.** The Convex functions must be live before, or together with, the app update. With only the new app, App settings shows no assistant section, because the old server can't answer the age check, and that server still answers an assistant. With only the new server, existing connections stop until the athlete has the new app. The schema change is one optional field, so there is no migration.
2. Verify the Clerk consent screen identifies the assistant and requested scopes. App settings cannot control the identity Clerk shares.
3. Confirm each client accepts `openid` alone and that Clerk refuses additional scopes.
4. **Live check with disposable accounts.** Allow, decline, turn off and turn on again from Claude and ChatGPT, on JWT and opaque tokens.
5. **Privacy policy and App Review notes (#306).** Use the table and the "Turning it off" section above.
6. **Athletes aged 14–17.** Access stays off for them during the pilot. Opening it later is Azhar's decision, and needs a new disclosure version.
