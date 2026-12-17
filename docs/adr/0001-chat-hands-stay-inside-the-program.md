# Chat hands stay inside the program

An athlete's chat may reorder a prescribed day, swap two prescribed days, and take an easier or harder version a movement already has. The first build writes the reorder and the swap. It does not write easier or harder, because the app chooses that from the workout's intensity and does not store an athlete's choice on the day. The program intake computed stays the assignment. The chat does not pull a movement from the library bank, and it does not change skill, phase, or the intensity ceiling.

Athletes aged 14–17 cannot connect during the pilot. The connector stays closed for everyone until the authorization provider can refuse minors before sharing identity. See `docs/ASSISTANT_DATA_ACCESS.md` for the required checks.

The chat shows the day as it will look and writes only after the athlete accepts. If the day changed after the chat read it, that acceptance does not apply and the chat reads the day again. Reorder, swap, and the easier or harder version can be reversed by doing them again, so this slice has no separate undo ledger.

The first connection is one remote MCP server, proved in Claude on the phone. It reads the athlete's program and the prescribed days in unlocked phases, and it writes only the three accepted day changes. A locked phase stays unread and unchanged. The chat states a phase, a day, an exercise, a set, or a rep only when a tool returned it on that turn. Logging a set stays in the app. Intake is the next slice: the chat submits answers the athlete stated, and the app recomputes the program. The library-add slice stays after intake.

Once authorization is verified, adults can allow access in App settings and then connect their assistant. Until an owned intake and program establish adult eligibility and the athlete grants permission, every tool reports that access is off. The reply gives no details about age or enrollment.

## Permission before any read (#307)

Signing in to the connection proves who the athlete is. It is not permission to share their training. The athlete allows assistant access in App Settings after reading what is shared, what can change, who receives it and how to stop. Each read, preview and write checks that permission in its own transaction, so it stops working as soon as the athlete turns it off. Accepting a change stays a separate yes for each change. `docs/ASSISTANT_DATA_ACCESS.md` has the flow, the data and the steps outside this repo.

## Later slice, agreed and not started

The chat may add a movement that already exists in the library onto a day. The day keeps its phase and skill. The added movement is marked so a prescribed movement and an athlete-added movement stay distinct. Phase, skill, and the intensity ceiling stay with the program until a trainer product exists. The same acceptance rule applies.

## Sign-in for the connection

Clerk, which already signs the athlete into the app, is the authorization server for the connection. Once enabled, the `/mcp` resource server works as follows. It publishes metadata at `/.well-known/oauth-protected-resource/mcp` naming Clerk, and a request without a valid token gets a 401 whose `WWW-Authenticate` header points there.

The endpoint verifies the token itself (`convex/clerkOAuth.ts`) rather than through `auth.config.ts`, which stays the app's sign-in only. It accepts a Clerk OAuth access token in JWT form (header `typ` `at+jwt`), checks the signature against Clerk's JWKS before reading any claim, then requires the exact issuer, an unexpired token, and the exact audience `MCP_RESOURCE_URL`. A Clerk session token, including the app's own `convex` token, is refused. An opaque token (`oat_…`) is checked through Clerk's verify API, which reports the subject, revocation, expiry and audience, and the same exact-audience rule applies. That needs `CLERK_SECRET_KEY` on the deployment; without it, opaque tokens are refused. The hands are internal functions that take the verified Clerk user id, so no client can call them directly, and today is read through the same `todayWorkoutFor` the app's Today screen uses.
