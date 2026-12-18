#!/bin/bash
# usage: run-matrix.sh <capped|uncapped> <port> [rounds]
# 3 builds x 3 designs x 2 variants x N rounds; build order rotated per round. Each cell: fresh tab, Take In, 2.5 s settle, 10 s window.
MODE=$1; PORT=$2; ROUNDS=${3:-3}; R=<work>; S=$R/scripts/bench-everyday; O=$R/out/bench-everyday/run; H=$R/out/bench-everyday/exports; D=$R/out/bench-everyday/data
mkdir -p $O $D/$MODE
if [ $MODE = uncapped ]; then export EXTRA="--disable-gpu-vsync --disable-frame-rate-limit"; else export EXTRA=""; fi
node $S/gpu-edge.mjs $PORT headless > /dev/null; sleep 8; node $S/gpucheck.mjs $PORT > $D/$MODE/gpucheck.json
orders=("base shader forkdev" "shader forkdev base" "forkdev base shader")
names=(d1-lowerthird-ticker d2-particles d3-text-geometry)
for round in $(seq 1 $ROUNDS); do
  for n in "${names[@]}"; do
    for v in A B; do
      for b in ${orders[$(( (round-1) % 3 ))]}; do
        node $S/measure.mjs $PORT $MODE-${n%%-*}-$v-$b-r$round $H/$b/$n-$v.html 10 $D/$MODE/${n%%-*}-$v-$b-r$round.json
      done
    done
  done
done
PID=$(cat $O/edge-$PORT.pid); taskkill //PID $PID //T //F > /dev/null 2>&1
echo MATRIX-DONE $MODE
