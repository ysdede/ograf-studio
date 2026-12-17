#!/bin/bash
# alternating A/B runs: 3 rounds x (orig, params) x (base, branch), 10 s each
R=<work>/; W=$R/out/pr-tests; O=$W/shader-measure
for round in 1 2 3; do
  for v in orig params; do
    for b in base branch; do
      if [ $v = orig ]; then f=fixture-realtime-shaders-$b; else f=fixture-realtime-shaders-params-$b; fi
      d=$([ $b = base ] && echo base || echo shader)
      node $R/scripts/pr-tests/measure.mjs "$v-$b-r$round" $W/$d/workspace/$f.html 10 $O/$v-$b-r$round.json > /dev/null 2>&1
      echo done $v $b $round
    done
  done
done
