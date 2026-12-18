#!/bin/bash
# extra rounds 4-6 for the ambiguous variant A cell (d3, capped): base, shader, forkdev, order rotated
R=<work>; S=$R/scripts/bench-everyday; O=$R/out/bench-everyday/run; H=$R/out/bench-everyday/exports; D=$R/out/bench-everyday/data; PORT=9464
mkdir -p $D/capped-extra; export EXTRA=""
node $S/gpu-edge.mjs $PORT headless > /dev/null; sleep 8
orders=("base shader forkdev" "shader forkdev base" "forkdev base shader")
for round in 4 5 6; do for b in ${orders[$(( (round-1) % 3 ))]}; do
  node $S/measure.mjs $PORT extra-d3-A-$b-r$round $H/$b/d3-text-geometry-A.html 10 $D/capped-extra/d3-A-$b-r$round.json
done; done
PID=$(cat $O/edge-$PORT.pid); taskkill //PID $PID //T //F > /dev/null 2>&1
echo EXTRA-DONE
