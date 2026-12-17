# Beta signup

A visitor chooses a role, enters an email and picks a pricing preference to open AsraFit on the web, iPhone or Android.

## Sub-features

- The signup dialog opens from “Get beta access.”
- The confirmation shows the filled AF app icon above “Open AsraFit” and offers “Open in browser,” “Join on iPhone” and “Download for Android.”
- Desktop shows one QR code beside the direct links. Scanning it opens `/#access` on the phone with the matching install option first.
- Returning visitors can use “Already signed up? Open the beta” or a saved `#access` link.

## How to get to it (user POV)

- Choose “Get beta access” on the homepage. Select “Athlete, 18+,” enter an email, choose “Free beta only” and press Continue.

## Driving it with Maestro

Preconditions: Serve the static landing directory locally on port 4174.

Run `maestro test -e LANDING_URL=http://localhost:4174 .maestro/landing/beta-signup.yaml`. The flow checks the preview notice before typing and stops at the three install choices.

## Gotchas

- The flow uses `?preview=1&ref=gym-flyer`. No email leaves the browser. The dialog scrolls separately from the page.
- `landing/app.test.mjs` checks referral precedence, retries, duplicate submissions and preview isolation with mocked requests. Convex persistence and rate limits are covered by `convex/__tests__/waitlist.test.ts`.
