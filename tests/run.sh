#!/bin/sh
# Runs every check against the assembled page, four at a time. Usage: sh tests/run.sh
cd "$(dirname "$0")/.." || exit 1
P=index.html
node tests/game.js $P A arcade.html > /tmp/ga.A 2>&1 &
node tests/game.js $P B 45 > /tmp/ga.B 2>&1 &
node tests/game.js $P C > /tmp/ga.C 2>&1 &
node tests/phys.js $P > /tmp/ga.P 2>&1 &
wait
fail=0
for f in A B C P; do tail -n 1 /tmp/ga.$f; grep -q "checks passed" /tmp/ga.$f || { fail=1; cat /tmp/ga.$f; }; done
exit $fail
