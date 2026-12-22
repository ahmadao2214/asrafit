# Assistant data access

How an outside AI assistant gets to an athlete's training through the MCP connector, for the privacy policy, the App Store reviewer and support (#307, feeding #306). The design decisions are in `docs/adr/0001-chat-hands-stay-inside-the-program.md`.

## Sign-in and workout permission

Anyone with an AsraFit account, including athletes aged 14–17, can sign in through Clerk to connect an assistant. The provider can receive the athlete’s account ID, and for ChatGPT their email address, even when workout sharing is off. The usual age and guardian rules still apply. Athletes can keep using their workouts in AsraFit regardless of assistant access.

The connector requires an HTTPS origin in `CLERK_JWT_ISSUER_DOMAIN` and an open identity cutover (`IDENTITY_CUTOVER_PAUSED=0` and `IDENTITY_CUTOVER_ACCESS=open`). Otherwise discovery returns 404, MCP requests return 503 without an authorization challenge and App settings offers no new grants. There is no separate switch for assistant sign-in.

## Who can share workouts

The server counts an athlete as an adult only when all of these hold. Otherwise access is refused:

- They have a program, and the intake it links to is their own.
- The program and that intake both have the age group 18–35 or 36+. A missing age, a retired one (such as "18+"), or one that says adult while the other doesn’t, is refused.
- The last time they accepted the terms, it wasn't as a 14–17 athlete.

These checks use the athlete’s self-reported age group. We don’t independently verify age.

The check runs when the athlete allows access, and again in the same transaction as every read, preview and write, so a saved yes alone is never enough. An athlete who isn't eligible doesn't see the assistant section in App settings. If they still have a saved yes, they see only the switch, to turn it off. Turning off is open to every athlete.

A yes doesn't come back by itself. Accepting the terms as 14–17, a new intake with 14–17, or deleting the program takes it back, so an athlete who counts as an adult later is asked again. Every yes from before this rule stopped counting with disclosure version `2026-12-16.3`. A hand edit of an age in the database doesn't take back a yes: it blocks access only while the records don't say adult.

An adult whose records are missing an age is refused too. Support can tell them why; the assistant can't.

## The flow

1. Assistant workout sharing is off for everyone, including athletes who connected an assistant before this existed.
2. In Profile → App settings, an adult athlete turns on **Assistant access**. A sheet says what is read, what can change, who receives it and how to stop. **Allow access** saves the yes. **Not now**, or dismissing the sheet, saves nothing. The rest of the app works the same either way.
3. Only then does the app show the connector address and setup steps.
4. The athlete adds the connector in their assistant and signs in through Clerk.
5. Each tool call checks the Clerk token, then the saved permission and the athlete's current age records, before it returns or changes anything.
6. A reorder or swap also needs the athlete's yes to that change. The server refuses a commit without `accepted: true` and a current version, but it relies on the assistant to report that yes honestly.

A signed-in assistant can list the tools without permission. That list contains no athlete data. Without both adult eligibility and permission, every workout tool gives the same access-off message, so the assistant cannot tell why access is off.

## What is shared

| Data                                                                                                                                                                                                                                                   | When                                                                                                                    | Goes to                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| Phase, week, day, unlocked phases, skill level, sport category number                                                                                                                                                                                  | Access is on, the athlete is currently eligible as an adult, and the assistant calls `read_program`                     | The company behind the assistant             |
| Workout names, exercise names and order, internal ids, whether a workout is started or finished                                                                                                                                                        | Access is on, the athlete is currently eligible as an adult, and it reads a day or previews a change                    | The company behind the assistant             |
| Account identifier (scope `openid`; Clerk also grants `offline_access` automatically for refresh tokens). ChatGPT also gets the email address and whether it is verified (scope `email`). In production no assistant may request name or profile photo | Anyone with an AsraFit account signs in through Clerk to connect, even if workout sharing is off or they are aged 14–17 | The company behind the assistant, from Clerk |

Not shared by the tools: sets, reps, weights, RPE, 1RM maxes, age group, intake answers, feedback and other athletes' data.

## Turning it off

- Turning off **Assistant access** stops every read, preview and write on the next call, for every assistant, even one whose sign-in is still valid. A change the athlete accepted but the assistant hadn't saved is refused.
- It does not end the assistant's Clerk sign-in or revoke refresh tokens granted via `offline_access`, and it can't recall what the assistant already received. Those follow that company's policy.
- Turning access back on lets in any assistant that is still signed in. Permission covers the account, not one assistant. To drop one, the athlete removes the connector in that assistant's settings.

## What we keep

`users.assistantAccess` holds the last answer only: the disclosure version, when it was allowed and, if turned off, when. There is no history, and we don't store which assistant connected or what it asked. The field stays until the account is deleted and goes with the `users` row.

## When the connector changes

If a tool shares or changes something new, update `ASSISTANT_DISCLOSURE` and bump `ASSISTANT_ACCESS_VERSION` in `lib/assistantAccess.ts`. Every earlier yes stops counting until the athlete agrees to the new text. A test fails if the tool list changes without this.

## Before release

1. Publish and check `/privacy/2026-12-21` and `/terms/2026-12-21` before the backend or app update. On an open deployment with an HTTPS issuer, deploying the backend makes MCP discovery and the adult opt-in available immediately. A previous grant still counts if it meets the current rules.
2. Configure the clients first on a test instance. In [Clerk OAuth applications](https://dashboard.clerk.com/~/oauth-applications), keep a consent page available. Under **Settings → Client onboarding**, publish [Client ID Metadata Document support](https://clerk.com/docs/guides/configure/auth-strategies/oauth/client-id-metadata-documents). For compatible clients, use **Applications → Add application → Pre-register CIMD client** with the client's published metadata URL and `openid`. Add `email` for ChatGPT only: its default setup asks for `email`, and Clerk refuses the whole sign-in with `invalid_scope` without it. Turn on **Include Audience** too, or the backend refuses every token. The settings page has its own **Save** bar, so reload to check the change stuck. Check the client name, redirect URL and metadata status. This works with unknown clients blocked and dynamic registration off.
3. Verify the consent screen and actual claims. Clerk [always grants offline access](https://clerk.com/docs/guides/configure/auth-strategies/oauth/how-clerk-implements-oauth) for refresh tokens. Check that unapproved profile scopes are refused and the access token audience includes the exact MCP resource URL. Opaque tokens require the deployment’s server-side `CLERK_SECRET_KEY`.
4. Use disposable accounts to test each assistant, including ChatGPT and Claude. Confirm an adult can decline, allow, revoke and re-enable access. For an athlete aged 14–17 or an adult with access off, confirm sign-in and tool listing work, all seven tools refuse access and the app still shows the athlete’s workout. Verify each token format the client uses.
