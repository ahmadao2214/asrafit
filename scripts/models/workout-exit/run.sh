#!/usr/bin/env bash
# Check the model with TLC: as built it must hold, and with either old bug put
# back it must fail. Needs Java and tla2tools.jar v1.7.4 (TLA_JAR):
# https://github.com/tlaplus/tlaplus/releases/tag/v1.7.4
set -euo pipefail

cd "$(dirname "$0")"
[[ -f "${TLA_JAR:-}" ]] || { echo 'Set TLA_JAR to tla2tools.jar.' >&2; exit 1; }
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

# check <name> <StepBackWhileLeaving> <DropSaveOnLeave> <what TLC must say>
check() {
  printf 'SPECIFICATION Spec\nCONSTANTS\n  Sets = 3\n  StepBackWhileLeaving = %s\n  DropSaveOnLeave = %s\nINVARIANTS TypeOK NoSetLost\n' \
    "$2" "$3" >"$scratch/$1.cfg"
  [[ $1 != as-built ]] || printf 'INVARIANT StageAgrees\nPROPERTY LeavingEnds\n' >>"$scratch/$1.cfg"
  java -XX:+UseParallelGC -cp "$TLA_JAR" tlc2.TLC -workers 2 -metadir "$scratch/$1" \
    -config "$scratch/$1.cfg" WorkoutExit.tla >"$scratch/$1.log" 2>&1 || :
  if ! grep -q "$4" "$scratch/$1.log"; then
    cat "$scratch/$1.log" >&2
    echo "FAIL $1: expected \"$4\"" >&2
    exit 1
  fi
  echo "ok   $1: $4 ($(grep -oE '[0-9,]+ distinct states' "$scratch/$1.log" | tail -1))"
  [[ $1 == as-built ]] || grep -E '^State [0-9]+: <' "$scratch/$1.log" | sed -E 's/^State ([0-9]+): <([A-Za-z]+).*/       \1. \2/'
}

check as-built FALSE FALSE 'No error has been found'
check keep-going-during-the-pause TRUE FALSE 'Invariant NoSetLost is violated'
check save-cancelled-with-the-screen FALSE TRUE 'Invariant NoSetLost is violated'
