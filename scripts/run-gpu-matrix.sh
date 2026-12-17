#!/bin/bash
# usage: run-gpu-matrix.sh <capped|uncapped> <port>   3 rounds x (orig, params) x (base, cdac, b384), build order rotated per round
MODE=$1; PORT=$2; R=<work>/; S=$R/scripts/pr-tests; O=$R/out/pr-tests/shader-gpu; H=$O/html
mkdir -p $O/$MODE
if [ $MODE = uncapped ]; then export EXTRA="--disable-gpu-vsync --disable-frame-rate-limit"; else export EXTRA=""; fi
node $S/gpu-edge.mjs $PORT headless > /dev/null; sleep 7; node $S/gpucheck.mjs $PORT > $O/$MODE/gpucheck.json
orders=("base cdac b384" "cdac b384 base" "b384 base cdac")
for round in 1 2 3; do
  for v in orig params; do
    for b in ${orders[$((round-1))]}; do
      node $S/measure-gpu.mjs $PORT $MODE-$v-$b-r$round $H/$v-$b.html 10 $O/$MODE/$v-$b-r$round.json
    done
  done
done
echo MATRIX-DONE $MODE
