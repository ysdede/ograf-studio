#!/bin/bash
# usage: restart-stack.sh <name> <mcp> <vite> <edgeport>  restart one stack (and its authoring Edge) from scratch
N=$1; cd <work>/scripts/bench-everyday
node stack.mjs stop $N > /dev/null 2>&1; sleep 3
PID=$(cat ../../out/bench-everyday/tmp/edge-$4.pid 2>/dev/null); [ -n "$PID" ] && taskkill //PID $PID //T //F > /dev/null 2>&1
rm -rf ../../out/bench-everyday/tmp/browser-tmp-$4
node stack.mjs start $N $2 $3 > /dev/null; sleep 25
node edge.mjs $N $4 http://localhost:$3/ > /dev/null; sleep 22
node ../pr-tests/q.mjs $2 ograf_get_capabilities '{"sections":["editor"]}' 300 | grep -E "connected|responsive"
