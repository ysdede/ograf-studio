#!/bin/bash
# usage: export-d3.sh <build> <mcp> <vite> <edgePort>   re-export only design 3 on a fresh stack
B=$1; cd <work>/scripts/bench-everyday
D=<work>/out/bench-everyday/designs
./restart-stack.sh $B $2 $3 $4
node export.mjs $2 $B $D/d3-text-geometry-A.ogs $D/d3-text-geometry-B.ogs
node stack.mjs stop $B; PID=$(cat ../../out/bench-everyday/tmp/edge-$4.pid); taskkill //PID $PID //T //F > /dev/null 2>&1
echo EXPORT-DONE $B
