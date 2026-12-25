#!/bin/bash
# run.sh <checkout> <name>: 240 plans, in two halves at once
S=$(dirname "$0"); cp $S/planSnapshot.test.ts "$1/convex/__tests__/planSnapshot.test.ts"; cd "$1"
for n in 1 2; do SHARD=$n/2 OUT=$S/$2-$n.txt PLANS=${PLANS:-240} bun test ./convex/__tests__/planSnapshot.test.ts 2>&1 | tail -4 & done; wait
sort $S/$2-1.txt $S/$2-2.txt > $S/$2.txt; rm -f convex/__tests__/planSnapshot.test.ts
