#!/usr/bin/env bash
# Device steps for an EAS cloud session: load the app in Expo Go and walk the First Run, from the
# promise screen to the Program tab, saving the plan to a new +clerk_test account (code 424242).
# Run by cloud-check.sh --first-run inside ONE `eas simulator:exec`.
# Usage: first-run.sh <agent-device-binary> <exp-host> <shots-dir>
# Reads FIRST_RUN_EMAIL / FIRST_RUN_PASSWORD from the environment. Never prints the password.
set -uo pipefail
A="$1"; HOST="$2"; SHOTS="$3"
# SIM_APP_ID lets a local dry run drive a dev client instead of Expo Go.
APP_ID="${SIM_APP_ID:-host.exp.Exponent}"
t0=$(date +%s)
ts() { echo "  [+$(( $(date +%s) - t0 ))s] $*"; }
ad() { "$A" "$@" --platform ios >/dev/null 2>&1; }
shot() { "$A" screenshot "$SHOTS/$1.png" --platform ios >/dev/null 2>&1 && ts "screenshot $SHOTS/$1.png"; }
fail() { ts "FAIL: $*"; shot fail; exit 1; }
tap() { ad press "$1" || fail "tap $1"; ad wait "${2:-1200}"; }
# The year wheel is one adjustable control, so its rows can't be tapped by id: swipe until it
# rests on an adult year.
turn_to_adult_year() {
  local attrs year x y
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    attrs=$("$A" get attrs 'id=birth-year-input' --json --platform ios 2>/dev/null)
    year=$(grep -oE '"value": *"[0-9]{4}"' <<<"$attrs" | grep -oE '[0-9]{4}' | head -1)
    [ -n "$year" ] && [ "$year" -le 2005 ] && return 0
    read -r x y < <(node -e '
      const find = (o) => o && typeof o === "object" ? (o.rect ?? Object.values(o).map(find).find(Boolean)) : undefined
      const r = find(JSON.parse(process.argv[1]))
      if (r) console.log(Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2))' "$attrs")
    [ -n "${y:-}" ] || fail "birth year wheel"
    ad swipe "$x" $((y + 60)) "$x" $((y - 60)); ad wait 1200
  done
  fail "birth year"
}

# Attach without relaunching: open relaunches only with --relaunch. The state path must be under /Users/expo (the remote VM), not your Mac.
"$A" open "$APP_ID" --no-snapshot --platform ios 2>&1 | grep -o 'Session state: /Users/[a-z]*'

# A freshly installed Expo Go drops the launch URL; type it into "Enter URL manually" (see sign-in-to-today.sh).
if ad wait 'id=first-run-start' 8000; then
  ts "launch URL loaded the app"
elif ad wait text "Enter URL manually" 5000; then
  ad press 201 311; ad press 201 358; ad type "exp://$HOST"; ad press 201 411
  ad wait 'id=first-run-start' 120000 || fail "First Run never appeared"
  ts "app loaded via Enter URL manually"
else
  # The launch URL did arrive and Expo Go is still loading the bundle ("Loading project...").
  ad wait 'id=first-run-start' 120000 || fail "neither the app nor Expo Go home is showing"
  ts "launch URL loaded the app (slow bundle)"
fi

# Expo Go's dev-menu onboarding sheet, then the dev menu: tap Continue, then the menu's X.
# If the sheet didn't show, the first tap lands on the promise screen; both cases come back to it.
ad wait 2000; ad press 201 799; ad wait 1500; ad press 376 290; ad wait 1500
# If those taps landed on "I have an account", the sign-in screen is up; "Build your play" goes back.
if ad wait 'id=sign-in-email-input' 1500; then
  ad press 'id=sign-in-build-plan' || fail "back to the First Run"
fi
# On the promise that first tap lands on "Choose your sport" instead; go back.
if ad wait 'id=first-run-back' 1500; then
  ad press 'id=first-run-back' || fail "back to the promise"
fi
ad wait 'id=first-run-start' 10000 || fail "promise screen"
ad wait 1000
shot 01-promise
tap 'id=first-run-start'

ad wait 'id=sport-row-basketball' 15000 || fail "sport picker"
tap 'id=sport-row-basketball' 2000
shot 02-sport
tap 'id=first-run-primary-cta'
# No set season keeps the plan the same whatever the date.
ad wait 'id=season-choice-none' 5000 || fail "season"
tap 'id=season-choice-none'
shot 03-season
tap 'id=first-run-primary-cta'
ad wait 'id=day-toggle-1' 5000 || fail "days"   # Mon/Wed/Fri come preselected
shot 04-days
tap 'id=first-run-primary-cta'
ad wait 'id=first-run-equipment-gym' 5000 || fail "equipment"
tap 'id=first-run-equipment-gym'
shot 04b-equipment
tap 'id=first-run-primary-cta'
ad wait 'id=years-choice-new' 5000 || fail "about"
tap 'id=years-choice-new' 500
tap 'id=strength-years-choice-new'
ad scroll down; ad wait 1000   # the wheels sit under the two years rows
tap 'id=birth-month-1'  # January on the wheel. Month and year stay on device.
turn_to_adult_year
shot 05-about
tap 'id=first-run-primary-cta'
ad wait 'id=first-run-reveal-save-plan' 20000 || fail "the finish never appeared"
ad wait 5000                      # the athlete lands back in the base
shot 06-reveal
tap 'id=first-run-reveal-save-plan' 2000
tap 'id=save-plan-accept' 500
ad fill 'id=save-plan-email-input' "$FIRST_RUN_EMAIL" || fail "email"
tap 'id=save-plan-submit' 4000    # Send code
if ad wait 'id=save-plan-password' 1500; then
  # A Clerk instance that still requires a password: name, password, Create account.
  ad fill 'id=save-plan-name' "Riley" || fail "name"
  # A throwaway password, pasted so iOS doesn't flash each character.
  ad clipboard write "$FIRST_RUN_PASSWORD"
  ad press 'id=save-plan-password'; ad wait 1000
  # iOS may offer a strong password for a new-password field; decline it.
  ad press 'role=button label="Close"'; ad wait 800
  ad press 'id=save-plan-password'
  ad wait 'role=cell label="Paste"' 2000 || { ad longpress 'id=save-plan-password'; ad wait 'role=cell label="Paste"' 3000; } \
    || { ad clipboard write cleared; fail "Paste menu never appeared"; }
  ad press 'role=cell label="Paste"' || { ad clipboard write cleared; fail "paste"; }
  ad clipboard write cleared
  shot 08-account
  tap 'id=save-plan-create' 6000
else
  # Email code: a first name, then the code.
  ad wait 'id=save-plan-name' 10000 || fail "name step"
  ad fill 'id=save-plan-name' "Riley" || fail "name"
  shot 08-name
  tap 'id=save-plan-name-continue' 6000
fi
ad press 'role=button label="Not Now"'; ad wait 800
ad wait 'id=save-plan-code' 30000 || fail "code step"
ad press 'id=save-plan-code'; ad wait 800
ad type 424242 --delay-ms 300 || fail "code"
# The save lands on the Program tab with Day 1 up next. The app tour opens over it by itself.
ad wait 'id=tour-skip' 40000 || fail "the app tour never opened on the Program tab"
ad wait 800
shot 09-tour
tap 'id=tour-skip' 1500
ad wait 'id=program-notice' 10000 || fail "Program tab never appeared"
shot 09-program
ts "reached the Program tab"
