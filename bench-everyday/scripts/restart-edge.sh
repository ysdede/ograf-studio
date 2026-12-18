#!/bin/bash
# usage: restart-edge.sh   restarts only the authoring Edge on 9450 (own profile) at the base editor
cd <work>/scripts/bench-everyday
PID=$(cat ../../out/bench-everyday/tmp/edge-9450.pid 2>/dev/null); [ -n "$PID" ] && taskkill //PID $PID //T //F > /dev/null 2>&1
sleep 3; rm -rf ../../out/bench-everyday/tmp/browser-tmp-9450
node edge.mjs base 9450 http://localhost:${1:-5301}/ ; sleep 20
