#!/usr/bin/env bash
# Device steps for an EAS cloud session: load the app in Expo Go, open sign-in from the First Run,
# sign in, reach Today.
# Run by cloud-check.sh inside ONE `eas simulator:exec`, so the session env loads once.
# Usage: sign-in-to-today.sh <agent-device-binary> <exp-host> <shots-dir> [journey-steps.sh]
# Reads TEST_USER_EMAIL from the environment and never prints it. Sign-in is Clerk's email code:
# the address must be a +clerk_test one on the Clerk development instance, whose code is always
# 424242 (Clerk test mode), so no email is sent and no password is needed.
set -uo pipefail
A="$1"; HOST="$2"; SHOTS="$3"; JOURNEY="${4:-}"
t0=$(date +%s)
ts() { echo "  [+$(( $(date +%s) - t0 ))s] $*"; }
ad() { "$A" "$@" --platform ios >/dev/null 2>&1; }
shot() { "$A" screenshot "$SHOTS/$1.png" --platform ios >/dev/null 2>&1 && ts "screenshot $SHOTS/$1.png"; }
fail() { ts "FAIL: $*"; shot fail; exit 1; }

# Attach without relaunching: open relaunches only with --relaunch. The state path must be under /Users/expo (the remote VM), not your Mac.
"$A" open host.exp.Exponent --no-snapshot --platform ios 2>&1 | grep -o 'Session state: /Users/[a-z]*'

# A freshly installed Expo Go drops the launch URL. Type it into "Enter URL manually" instead.
# That cell is merged in the accessibility tree, so these are coordinates (iPhone 17, 402x874 points).
# Signed out, the app opens on the First Run.
if ad wait 'id=first-run-sign-in' 8000; then
  ts "launch URL loaded the app"
else
  ad wait text "Enter URL manually" 5000 || fail "neither the app nor Expo Go home is showing"
  ad press 201 311; ad press 201 358; ad type "exp://$HOST"; ad press 201 411
  ad wait 'id=first-run-sign-in' 120000 || fail "First Run never appeared"
  ts "app loaded via Enter URL manually"
fi

# First launch shows Expo Go's dev-menu onboarding sheet, then the dev menu; neither is in the
# accessibility tree. Tap Continue, then the menu's X. If the sheet didn't show, the first tap
# lands on "I have an account", which is where this is going anyway.
ad wait 2000; ad press 201 799; ad wait 1500; ad press 376 290; ad wait 1500
ad wait 'id=sign-in-email-input' 1500 || ad press 'id=first-run-sign-in' || fail "I have an account"
ad wait 'id=sign-in-email-input' 10000 || fail "sign-in screen never appeared"
shot 01-sign-in

ad fill 'id=sign-in-email-input' "$TEST_USER_EMAIL" || fail "email field"
shot 02-filled
ad press 'id=sign-in-send-code' || fail "send code"
ad wait 'id=sign-in-code-input-digit-0' 30000 || fail "code step never appeared"
# The first cell takes all six digits and spreads them across the row.
ad press 'id=sign-in-code-input-digit-0'; ad wait 800
ad type 424242 --delay-ms 300 || fail "code"
shot 02b-code
ad press 'id=sign-in-verify-code' || fail "verify code"
ad wait 'role=button label="Not Now"' 3000 && ad press 'role=button label="Not Now"'
ad wait 'id=today-workout-card' 60000 || fail "Today never appeared"
ad wait 2000
shot 03-today
ts "reached Today"

if [[ -n "$JOURNEY" ]]; then
  ts "running $JOURNEY"
  A="$A" SHOTS="$SHOTS" bash "$JOURNEY" || fail "journey script failed"
  ts "journey done"
fi
