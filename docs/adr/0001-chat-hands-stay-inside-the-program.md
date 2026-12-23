# Chat hands stay inside the program

An athlete's chat may change what the app lets the athlete change on their plan: the order of a day's exercises, which day a workout is on, two workouts' places, the workout picked for today, the training days and the equipment (widened by Azhar, 2026-12-22; before that only the reorder and the swap). Each change uses the same function as the app, so the chat gets no rule of its own. It does not write easier or harder, because the app chooses that from the workout's intensity and does not store an athlete's choice on the day. The program intake computed stays the assignment. The chat does not pull a movement from the library bank, and it does not change skill, phase, or the intensity ceiling.

Workout sharing is open to every athlete, at any age, once they turn it on (Azhar, 2026-12-22; adults only before that). Clerk handles OAuth sign-in for anyone with an AsraFit account (including ages 14–17), so an assistant provider can receive identity at sign-in even when workout sharing is off. Existing app age and guardian rules for an AsraFit account stand. AsraFit requires the athlete's opt-in for every assistant workout read, preview and edit. See `docs/ASSISTANT_DATA_ACCESS.md` for the flow, data boundary and pre-release steps.

The chat shows the day as it will look and writes only after the athlete accepts. If the day changed after the chat read it, that acceptance does not apply and the chat reads the day again. A change can be undone by making the opposite one where the app allows it (a missed workout moved to today can't go back into the past), so there is no separate undo ledger.

The first connection is one remote MCP server. It reads the athlete's program, the prescribed days in unlocked phases with their sets, reps and weights, the athlete's maxes and what they logged, and it saves only confirmed changes. Sets, reps and maxes are read, never written: the app works out the doses, and a misheard max would raise the weights it prescribes. A locked phase stays unread and unchanged. The chat states a phase, a day, an exercise, a set, or a rep only when a tool returned it on that turn. Logging a set stays in the app, because the phone holds unsaved sets during a workout and a second writer could make the athlete's own save fail. Intake is the next slice: the chat submits answers the athlete stated, and the app recomputes the program. The library-add slice stays after intake.

On a deployment with an HTTPS issuer and open identity cutover, athletes can allow access in App settings and connect their assistant. Until they do, every tool reports that access is off. The reply gives no details about enrollment.

## What a yes covers

A yes covers exactly what the preview showed: the tool, all its arguments and the state it was worked out from. If any of them changed, the save is refused as `stale` and nothing is written. A save never reports success when nothing was saved.

An exercise order set before a workout starts is stored with the plan (`plannedOrders`), and the server never applies it by itself. The app shows it and sends it when the athlete starts. Dragging in the app wins over it, and starting the workout or doing the check-in clears it.

Swap can put another workout in a missed slot. Move can't.

## Permission before any read (#307)

Signing in to the connection proves who the athlete is. It is not permission to share their training. The athlete allows assistant access in App Settings after reading what is shared, what can change, who receives it and how to stop. Each read, preview and write checks that permission in its own transaction, so it stops working as soon as the athlete turns it off. Accepting a change stays a separate yes for each change. `docs/ASSISTANT_DATA_ACCESS.md` has the flow, the data and the steps outside this repo.

Still open: whether athletes aged 14 to 17 can share training logs with an AI company on their own yes. The legal review in #369 should cover it.

## Later slice, agreed and not started

The chat may add a movement that already exists in the library onto a day. The day keeps its phase and skill. The added movement is marked so a prescribed movement and an athlete-added movement stay distinct. Phase, skill, and the intensity ceiling stay with the program until a trainer product exists. The same acceptance rule applies.

## Sign-in for the connection

Clerk, which already signs the athlete into the app, is the authorization server for the connection (and grants `offline_access` automatically alongside `openid`). When the deployment has an HTTPS `CLERK_JWT_ISSUER_DOMAIN` and open identity cutover, the `/mcp` resource server publishes metadata at `/.well-known/oauth-protected-resource/mcp` naming Clerk, and a request without a valid token gets a 401 whose `WWW-Authenticate` header points there. Clerk OAuth client setup, consent, resource audience checks, and disposable-account validation are tracked separately in `docs/ASSISTANT_DATA_ACCESS.md`.

The endpoint verifies the token itself (`convex/clerkOAuth.ts`) rather than through `auth.config.ts`, which stays the app's sign-in only. It accepts a Clerk OAuth access token in JWT form (header `typ` `at+jwt`), checks the signature against Clerk's JWKS before reading any claim, then requires the exact issuer, an unexpired token, and the exact audience `MCP_RESOURCE_URL`. A Clerk session token, including the app's own `convex` token, is refused. An opaque token (`oat_…`) is checked through Clerk's verify API, which reports the subject, revocation, expiry and audience, and the same exact-audience rule applies. That needs `CLERK_SECRET_KEY` on the deployment; without it, opaque tokens are refused. The hands are internal functions that take the verified Clerk user id, so no client can call them directly, and today is read through the same `todayWorkoutFor` the app's Today screen uses.
