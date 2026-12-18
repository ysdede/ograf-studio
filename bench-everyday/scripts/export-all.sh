#!/bin/bash
# usage: export-all.sh <build> <mcp> <vite> <edgePort>   exports all six designs with that build's own editor + MCP (d3 on a fresh stack: text-path projects crash a reused editor)
B=$1; cd <work>/scripts/bench-everyday
D=<work>/out/bench-everyday/designs
./restart-stack.sh $B $2 $3 $4
node export.mjs $2 $B $D/d1-lowerthird-ticker-A.ogs $D/d1-lowerthird-ticker-B.ogs $D/d2-particles-A.ogs $D/d2-particles-B.ogs
./restart-stack.sh $B $2 $3 $4
node export.mjs $2 $B $D/d3-text-geometry-A.ogs $D/d3-text-geometry-B.ogs
node stack.mjs stop $B; PID=$(cat ../../out/bench-everyday/tmp/edge-$4.pid); taskkill //PID $PID //T //F > /dev/null 2>&1
echo EXPORT-DONE $B
