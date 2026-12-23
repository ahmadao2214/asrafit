# Founder page

A private, read-only page for the two founders at `https://app.asrafit.app/founders`: go/no-go, who used the app and trained, what they used, and the work in progress. Tapping a count lists the people behind it.

## Who can open it

`convex/founderPage.ts` checks every request, in this order:

1. A live Clerk session token issued to `https://app.asrafit.app`.
2. The account is in `FOUNDER_USER_IDS`. An empty list lets nobody in.
3. An emailed code or a sign-in within the last 12 hours.

A session opened as someone else from Clerk's dashboard is refused. The page closes after 15 minutes without use, and has a Sign out button.

The page's own files hold no data, so anyone can load the empty page. It stores nothing in the browser.

## The three tabs

| Tab | What's on it |
| --- | --- |
| Go/no-go | The decision and checklist from Notion, then the live issues and pull requests from GitHub |
| Overview | Incidents, bug reports, help requests, who used the app and trained |
| Usage | What people used, workouts finished, the waitlist |

On Go/no-go, Notion and GitHub load separately: if one doesn't answer, the other still shows.

### The decision

The first top-level heading (heading 1 or 2) in the Notion checklist that says go or hold is the decision, so put the newest one first. The page shows that heading in its own words.

- **Go.** Write `Go` alone, `Go for …`, or `Go` followed by `·`, `:` or a dash with a space on each side, such as `Go for beta · decided Dec 22`. Under it the page says how many launch steps are left, counting the open boxes in that part. With no boxes there, it says the decision is recorded in Notion. Headings that only name the question don't count: "Go/no-go", "Go-live", "Go criteria", or anything with a question mark or "no-go" in it.
- **Hold.** Start the heading with "Hold", "On hold", "Pause", "Paused", "No-go", "Not go" or "Stop", such as `Hold · decided Dec 23`. Invites are paused until the decision changes, even if every box below is ticked. Any heading starting with one of these words counts, so don't name a list "Stop conditions" above the decision.
- **No decision.** The page holds unless the checklist has exactly one heading starting with "Before inviting", with boxes under it, and every box from the top of the page to the end of that part is ticked.
- Smaller headings inside a part count as part of it.

### Issues and pull requests

- Waiting on a founder: open issues labelled `greg`, `needs review` or `ready-for-review`.
- In progress: open pull requests with a change in the last 14 days.
- Finished in the last 7 days: merged pull requests.
- Open issues: search by title or number, and filter by area and priority. Refresh keeps the search and filters; signing in as someone else clears them.

## Where it comes from

| Part | Source |
| --- | --- |
| Go/no-go boxes | The Notion checklist. Boxes are ticked in Notion only. |
| Names, setup, finished workouts, bug reports, help requests, waitlist | Convex |
| Screens and workout taps | PostHog, by account ID. Convex adds the name. |
| App errors | Sentry, unresolved in the last 24 hours |
| Issues and pull requests | GitHub, titles and labels only |

- It loads when opened and on Refresh. It doesn't poll.
- The waitlist shows the emails people signed up with, because they left no name. Account emails, report text and health answers are never sent to the page. Bug reports show who, when, how bad and which platform, with a link to Convex for the text.
- Names are never sent to PostHog.
- A service that isn't connected or doesn't answer shows as unknown, never as zero.
- PostHog has nothing from athletes who turned usage analytics off. Their finished workouts still count.
- Counts leave out the founders' own accounts: every account or waitlist sign-up on a founder's inbox, including plus-addresses, `FOUNDER_TEST_USER_IDS`, and sign-ups from a `.test` address. A switch brings them back, marked "Ours".
- A help request stays open until someone runs `npx convex run --prod contact:close '{"id":"…"}'`. Convex deletes closed ones after 90 days.
- Critical incidents aren't detected automatically, and the page says so.

## Setup

Convex production environment variables:

| Variable | Value |
| --- | --- |
| `FOUNDER_USER_IDS` | The founders' Convex `users` IDs, comma-separated |
| `FOUNDER_TEST_USER_IDS` | Optional. Test accounts on other inboxes |
| `POSTHOG_QUERY_KEY` | A PostHog personal API key with only Query: Read, on this project |
| `SENTRY_READ_TOKEN` | A Sentry token with only `event:read` |
| `NOTION_READ_TOKEN` | A Notion internal connection with only Read content, shared with the checklist page |
| `GITHUB_READ_TOKEN` | A GitHub fine-grained token for this repository only, with read access to Issues and Pull requests |
| `FOUNDER_LAUNCH_PAGE_ID` | The checklist page's ID |

Merging puts the page's files live with the web app. The data needs a production Convex deploy, which stays manual.

To close the page, remove `FOUNDER_USER_IDS`. To cut one service, remove its key.

## Checks

```bash
node scripts/ci/run-bun-tests.mjs founder    # access rules, sources and page calculations
node scripts/founders/check.mjs              # the page in Chromium, with invented people
node scripts/founders/check.mjs --out <dir>  # the same, keeping screenshots and a video
```
