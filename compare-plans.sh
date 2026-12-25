#!/bin/bash
# compare-plans.sh <old checkout> <new checkout>
S=$(cd "$(dirname "$0")" && pwd)
echo "before:  $(git -C "$1" rev-parse --short=9 HEAD) (main)"
echo "after:   $(git -C "$2" rev-parse --short=9 HEAD) (this PR)"
"$S/run.sh" "$1" old >/dev/null & "$S/run.sh" "$2" new >/dev/null & wait
plans=$(awk '{print $2}' "$S/old.txt" | sort -u | wc -l | tr -d ' ')
echo "$plans plans without a date, 2 to 8 weeks a phase,"
echo "each trained, moved, re-planned and checked in"
echo
printf '%-34s %7s %9s\n' "asked for" answers different
row() { printf '%-34s %7s %9s\n' "$1" "$(grep -cE " step [0-9]+ $2" "$S/old.txt")" "$(diff "$S/old.txt" "$S/new.txt" | grep -E "^<.* step [0-9]+ $2" | grep -c .)"; }
row "calendar and every date" "calendar "
row "Today" "today "
row "weeks and phases" "(week|phase)-"
row "sets on the workout screen" "dose-"
row "check-in and progress" "(check-in|progress|state) "
row "changing training days" "days "
row "History" "history "
row "the assistant" "chat-"
row "what is saved" "(stored|do-)"
echo
echo "all answers: $(wc -l < "$S/old.txt" | tr -d ' ') before, $(wc -l < "$S/new.txt" | tr -d ' ') after"
cmp -s "$S/old.txt" "$S/new.txt" && echo "identical" || echo "DIFFERENT"
