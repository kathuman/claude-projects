#!/bin/sh
# Builds the sketch for this computer and runs its three groups of tests side by side. Needs g++.
cd "$(dirname "$0")" || exit 1
out=$(mktemp -d) && trap 'rm -rf "$out"' EXIT
g++ -std=gnu++17 -O2 -Wall -Wextra -Imock -o "$out/clock_test" -x c++ clock_test.cpp || exit 1
status=0
"$out/clock_test" test & a=$!
"$out/clock_test" faults & b=$!
"$out/clock_test" clock & c=$!
for p in $a $b $c; do wait $p || status=1; done
exit $status
