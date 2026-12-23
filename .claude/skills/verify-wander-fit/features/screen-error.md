# Screen errors

A screen that fails to load says so in its own place, with a way to try again and a way out, instead of replacing the whole app (#396). The usual cause is a query that fails on the server: Convex throws it while the screen renders.

## Sub-features

- `screen-error`: any screen under `app/(athlete)` that throws shows "{Screen} didn’t load" (`components/ScreenErrorBoundary.tsx`), given to every one of them by `screenErrorBoundary` in `app/(athlete)/_layout.tsx`. The tab bar stays and the other tabs work.
- `screen-error-kit`: over the words, the athlete's sport kit is drawn broken (`components/failed/`). A kettlebell stands in while the sport is unknown, such as after a direct link.
- `screen-error-retry`: "Try again" reads "Trying again" while the kit is mended, about 1.6 s, then runs the failed query again. Under Reduce Motion it runs at once. Leaving the tab and coming back runs it too.
- `screen-error-leave`: screens without a tab bar (a workout, Training Science, App settings) offer "Go to Today" or "Go to Profile". Android's Back does the same there.
- `screen-error-report-bug`: "Report a bug", as text under the buttons.
- `app-opens-on-an-error`: when the program can't be read as the app opens, the tabs open and Today says so.
- `quiet-parts`: when the app tour can't load, there is no tour and no message, and the screens keep what was open. When a session replay build can't read the age group, nothing is recorded. When the tab bar can't read the sport, it shows in the default colors.
- `ways-out`: Program with no plan offers "Get Started" (`program-get-started`). A workout that was discarded or doesn't exist, or a session whose workout is gone, offers "Go to Today". Signed out, Program and a workout offer "Sign in".

Each error goes to Sentry once, also when several screens throw the same failed request.

## How to get to it (user POV)

It needs the server to fail. The one link that does it on purpose is a workout with a malformed id: `/workout/execute/not-a-workout`.

## Driving it with Maestro

Preconditions: `node scripts/verify/run.mjs doctor` passed, `EXPO_PUBLIC_CONVEX_URL_E2E` is set, and the E2E deployment has current functions.

- `node scripts/verify/run.mjs all screen-error` signs in, opens that link, goes to Today and opens History.

A flow can't prove "Try again": this link fails every time, and the error is back right after the mend. It can't make a tab's own query fail either. Do both by hand on the web export: rewrite a query's `QueryUpdated` into `QueryFailed` on the Convex WebSocket (Playwright's `routeWebSocket`).

## Gotchas

- Convex runs a failed query again only once nothing on screen, or mounted under it, still asks for it. Anything that catches such an error has to stop asking. The route the app opens on (`app/index.tsx`) stays mounted under the tabs after a direct link, so it has a boundary of its own. For something the athlete can do without, use `useOptionalQuery` (`hooks/useOptionalQuery.ts`): it doesn't throw, and it lets go by itself.
- If the signed-in account itself can't be read, no screen can show, and the whole-app error screen is still what the athlete gets.
- Unit coverage: `components/failed/__tests__/` for the picture and the mend, and `app/__tests__/athlete-screen-error.test.tsx`, on the real router. Open Today first to test Android's Back: a direct link leaves the entry route underneath, and the navigator goes back to it before the screen is asked.
