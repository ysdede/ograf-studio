#!/bin/bash
# rebuilds designs on the base stack: A built from scratch, B = saved A + addB. d3 (text path) needs a fresh stack for each project switch.
cd <work>/scripts/bench-everyday
W=<work>/out/bench-everyday/stacks/base/workspace
./restart-stack.sh base 4501 5301 9450
node build.mjs 4501 design1 $W A && node build.mjs 4501 design1 $W B
node build.mjs 4501 design2 $W B
./restart-stack.sh base 4501 5301 9450
node build.mjs 4501 design3 $W A
./restart-stack.sh base 4501 5301 9450
node build.mjs 4501 design3 $W B
cp $W/d*-[AB].ogs <work>/out/bench-everyday/designs/
echo BUILD-ALL-DONE
