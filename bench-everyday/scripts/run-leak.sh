#!/bin/bash
# usage: run-leak.sh <port>   one extra round: Take In, settle, then Take Out / Take In cycles (3 x In, 2 x Out) for every build x design x variant (default vsync flags)
PORT=$1; R=<work>; S=$R/scripts/bench-everyday; O=$R/out/bench-everyday/run; H=$R/out/bench-everyday/exports; D=$R/out/bench-everyday/data
mkdir -p $D/leak; node $S/gpu-edge.mjs $PORT headless > /dev/null; sleep 8
for n in d1-lowerthird-ticker d2-particles d3-text-geometry; do for v in A B; do for b in base shader forkdev; do
  node $S/measure.mjs $PORT leak-${n%%-*}-$v-$b $H/$b/$n-$v.html 0 $D/leak/${n%%-*}-$v-$b.json leak
done; done; done
PID=$(cat $O/edge-$PORT.pid); taskkill //PID $PID //T //F > /dev/null 2>&1
echo LEAK-DONE
