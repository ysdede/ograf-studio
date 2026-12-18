#!/bin/bash
cd <work>/scripts/bench-everyday
./run-matrix.sh capped 9461 3
./run-matrix.sh uncapped 9462 3
./run-leak.sh 9463
echo ALL-DONE
